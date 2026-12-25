import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type {
  FocusRequest,
  LookPreset,
  OrganItem,
  QuizStatus,
  ScopeMode,
  StudyMode,
  SystemPayload,
} from '../types/anatomy';
import { buildEffectiveFilesMap, resolveClickedOrgan } from '../utils/meshMapping';

interface Viewport3DProps {
  loadedSystems: SystemPayload[];
  bonesPayload: SystemPayload | null;
  showBones: boolean;
  activeSystemId: string;
  scope: ScopeMode;
  regionFilter: string;
  mode: StudyMode;
  selectedItem: OrganItem | null;
  currentTargetId: string | null;
  quizStatuses: Record<string, QuizStatus>;
  xray: boolean;
  peelInside: boolean;
  focusRequest: FocusRequest | null;
  onSelectOrgan: (item: OrganItem) => void;
}

const BASE = import.meta.env.BASE_URL;
const CONCURRENCY = 12;

// Module-level geometry cache so toggling systems back on is instant
const geometryCache = new Map<string, THREE.BufferGeometry[]>();
const objLoader = new OBJLoader();

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function makeVariantColor(hex: string, seedId: string): THREE.Color {
  const base = new THREE.Color(hex);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  const h = hashString(seedId);
  const hueShift = ((h % 19) - 9) * 0.008;
  const lightShift = (((h >> 5) % 13) - 6) * 0.018;
  const out = new THREE.Color();
  out.setHSL(
    (hsl.h + hueShift + 1) % 1,
    Math.min(0.85, Math.max(0.18, hsl.s)),
    Math.min(0.76, Math.max(0.32, hsl.l + lightShift)),
  );
  return out;
}

const LOOK_VECTORS: Record<LookPreset, THREE.Vector3> = {
  front: new THREE.Vector3(0, 0.06, 1).normalize(),
  back: new THREE.Vector3(0, 0.06, -1).normalize(),
  left: new THREE.Vector3(1, 0.06, 0).normalize(), // anatomical left = +X in world
  right: new THREE.Vector3(-1, 0.06, 0).normalize(), // anatomical right = -X in world
};

async function loadObjGeometries(fileName: string): Promise<THREE.BufferGeometry[]> {
  const cached = geometryCache.get(fileName);
  if (cached) return cached;

  const res = await fetch(`${BASE}models/${fileName}`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${fileName}`);
  }
  const text = await res.text();
  const group = objLoader.parse(text);
  const geos: THREE.BufferGeometry[] = [];
  group.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      const geo = child.geometry.clone();
      if (!geo.attributes.normal) {
        geo.computeVertexNormals();
      }
      geos.push(geo);
    }
  });
  geometryCache.set(fileName, geos);
  return geos;
}

export default function Viewport3D({
  loadedSystems,
  bonesPayload,
  showBones,
  activeSystemId,
  scope,
  regionFilter,
  mode,
  selectedItem,
  currentTargetId,
  quizStatuses,
  xray,
  peelInside,
  focusRequest,
  onSelectOrgan,
}: Viewport3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const anatomyRootRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshGroupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const camGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  const [meshVersion, setMeshVersion] = useState(0);
  const [loadProgress, setLoadProgress] = useState<{ done: number; total: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{ label: string; x: number; y: number } | null>(null);

  // Build candidate item lists & disjoint file ownership
  const { activePoolItems, allLoadedItems, fileOwnerMap, requiredFiles, boneOnlyFiles } = useMemo(() => {
    const activeSys = loadedSystems.find((s) => s.id === activeSystemId);
    const activePool = activeSys
      ? activeSys.items.filter((it) => (scope === 'core' ? it.isCore : true))
      : [];

    const allItems: OrganItem[] = [];
    const req = new Set<string>();
    const nonBone = new Set<string>();

    // Prefer more specific ownership inside each loaded system
    for (const sys of loadedSystems) {
      for (const it of sys.items) allItems.push(it);
      for (const fn of sys.uniqueElementFiles) {
        req.add(fn);
        nonBone.add(fn);
      }
    }

    const boneOnly = new Set<string>();
    if (showBones && bonesPayload) {
      for (const fn of bonesPayload.uniqueElementFiles) {
        req.add(fn);
        if (!nonBone.has(fn)) boneOnly.add(fn);
      }
    }

    // Disjoint file -> owning organ map (active system pool has priority)
    const owner = new Map<string, { item: OrganItem; systemColor: string }>();
    for (const sys of loadedSystems) {
      const pool = sys.items.filter((it) => (scope === 'core' ? it.isCore : true));
      const eff = buildEffectiveFilesMap(pool);
      for (const it of pool) {
        const files = eff.get(it.id) ?? [];
        for (const fn of files) {
          if (!owner.has(fn) || sys.id === activeSystemId) {
            owner.set(fn, { item: it, systemColor: sys.color });
          }
        }
      }
      // Also attach remaining unowned files of the system to their most specific leaf/all item
      for (const fn of sys.uniqueElementFiles) {
        if (!owner.has(fn)) {
          const resolved = resolveClickedOrgan(fn, sys.items);
          if (resolved) {
            owner.set(fn, { item: resolved, systemColor: sys.color });
          }
        }
      }
    }

    return {
      activePoolItems: activePool,
      allLoadedItems: allItems,
      fileOwnerMap: owner,
      requiredFiles: Array.from(req),
      boneOnlyFiles: boneOnly,
    };
  }, [loadedSystems, bonesPayload, showBones, activeSystemId, scope]);

  // Keep refs fresh for pointer handlers without re-initializing WebGL
  const interactionRef = useRef({
    activePoolItems,
    allLoadedItems,
    mode,
    currentTargetId,
    onSelectOrgan,
  });
  interactionRef.current = {
    activePoolItems,
    allLoadedItems,
    mode,
    currentTargetId,
    onSelectOrgan,
  };

  // 1) Initialize Three.js scene once
  useEffect(() => {
    const host = containerRef.current;
    if (!host) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch (err) {
      setWebglError(`Không khởi tạo được WebGL: ${String(err)}`);
      return;
    }

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    const camera = new THREE.PerspectiveCamera(
      40,
      Math.max(1, host.clientWidth) / Math.max(1, host.clientHeight),
      0.05,
      100,
    );
    camera.position.set(0, 0.3, 12.5);
    cameraRef.current = camera;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.6;
    controls.maxDistance = 30;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    // Cancel smooth camera flight whenever user manually orbits/zooms
    const stopFlight = () => {
      camGoalRef.current = null;
    };
    controls.addEventListener('start', stopFlight);

    // Lighting
    scene.add(new THREE.AmbientLight(0xffffff, 0.75));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.15);
    keyLight.position.set(6, 10, 8);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x7dd3fc, 0.45);
    rimLight.position.set(-6, 4, -8);
    scene.add(rimLight);
    const fillLight = new THREE.DirectionalLight(0xfde68a, 0.25);
    fillLight.position.set(-4, -6, 6);
    scene.add(fillLight);

    // Shared right-handed transform for BodyParts3D (mm -> Three.js Y-up, det = +1)
    const anatomyRoot = new THREE.Group();
    anatomyRoot.rotation.x = -Math.PI / 2;
    anatomyRoot.scale.setScalar(0.01);
    anatomyRoot.position.set(0, -11.0, -1.0);
    scene.add(anatomyRoot);
    anatomyRootRef.current = anatomyRoot;

    // Subtle reference floor ring
    const ringGeo = new THREE.RingGeometry(2.3, 2.34, 64);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x334155,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.45,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = -4.2;
    scene.add(ring);

    // Pointer picking & hover tooltip (no name leak in active Practice/Test!)
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downX = 0;
    let downY = 0;

    const pickHit = (clientX: number, clientY: number): string | null => {
      const rect = renderer.domElement.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      pointer.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);

      const opaqueTargets: THREE.Object3D[] = [];
      const translucentTargets: THREE.Object3D[] = [];
      for (const group of meshGroupsRef.current.values()) {
        if (!group.visible) continue;
        group.traverse((child) => {
          if (child instanceof THREE.Mesh && !child.userData.isBone) {
            const mat = child.material as THREE.MeshStandardMaterial;
            if (mat.opacity <= 0.05) return;
            if (!mat.transparent || mat.opacity > 0.7) opaqueTargets.push(child);
            else translucentTargets.push(child);
          }
        });
      }

      const opaqueHits = raycaster.intersectObjects(opaqueTargets, false);
      if (opaqueHits.length > 0) {
        return (opaqueHits[0].object.userData.fileName as string) ?? null;
      }
      const transHits = raycaster.intersectObjects(translucentTargets, false);
      if (transHits.length > 0) {
        return (transHits[0].object.userData.fileName as string) ?? null;
      }
      return null;
    };

    const resolveOrgan = (fileName: string): OrganItem | null => {
      const { activePoolItems: pool, allLoadedItems: all } = interactionRef.current;
      return resolveClickedOrgan(fileName, pool) ?? resolveClickedOrgan(fileName, all);
    };

    const onPointerDown = (e: PointerEvent) => {
      downX = e.clientX;
      downY = e.clientY;
    };

    const onPointerUp = (e: PointerEvent) => {
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
      const fileName = pickHit(e.clientX, e.clientY);
      if (!fileName) return;
      const item = resolveOrgan(fileName);
      if (item) {
        interactionRef.current.onSelectOrgan(item);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const { mode: curMode, currentTargetId: curTarget } = interactionRef.current;
      // Anti-cheat: never show hover labels during active Practice/Test quiz
      if (curMode !== 'study' && curTarget !== null) {
        setHoverInfo(null);
        renderer.domElement.style.cursor = 'grab';
        return;
      }
      const fileName = pickHit(e.clientX, e.clientY);
      if (!fileName) {
        setHoverInfo(null);
        renderer.domElement.style.cursor = 'grab';
        return;
      }
      const item = resolveOrgan(fileName);
      if (!item) {
        setHoverInfo(null);
        renderer.domElement.style.cursor = 'grab';
        return;
      }
      const rect = host.getBoundingClientRect();
      renderer.domElement.style.cursor = 'pointer';
      setHoverInfo({
        label: item.nameVi ? `${item.nameVi} · ${item.nameEn}` : item.nameEn,
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      });
    };

    const onPointerLeave = () => setHoverInfo(null);

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerleave', onPointerLeave);

    const resizeObserver = new ResizeObserver(() => {
      const w = Math.max(1, host.clientWidth);
      const h = Math.max(1, host.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    });
    resizeObserver.observe(host);

    let rafId = 0;
    const animate = () => {
      rafId = requestAnimationFrame(animate);
      const goal = camGoalRef.current;
      if (goal) {
        camera.position.lerp(goal.pos, 0.12);
        controls.target.lerp(goal.target, 0.12);
        if (
          camera.position.distanceTo(goal.pos) < 0.03 &&
          controls.target.distanceTo(goal.target) < 0.03
        ) {
          camera.position.copy(goal.pos);
          controls.target.copy(goal.target);
          camGoalRef.current = null;
        }
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    const groupsMap = meshGroupsRef.current;
    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      controls.removeEventListener('start', stopFlight);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      controls.dispose();
      for (const grp of groupsMap.values()) {
        grp.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
            child.material.dispose();
          }
        });
      }
      groupsMap.clear();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 2) Lazy-load required OBJ files in batches & sync scene graph
  useEffect(() => {
    const root = anatomyRootRef.current;
    if (!root) return;

    let cancelled = false;
    const requiredSet = new Set(requiredFiles);

    // Hide / remove groups no longer required (keep geometries cached)
    for (const [fn, grp] of Array.from(meshGroupsRef.current.entries())) {
      if (!requiredSet.has(fn)) {
        root.remove(grp);
        grp.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
            child.material.dispose();
          }
        });
        meshGroupsRef.current.delete(fn);
      }
    }

    const toInstantiate = requiredFiles.filter((fn) => !meshGroupsRef.current.has(fn));
    if (toInstantiate.length === 0) {
      setMeshVersion((v) => v + 1);
      return;
    }

    const toFetchCount = toInstantiate.filter((fn) => !geometryCache.has(fn)).length;
    if (toFetchCount > 0) {
      setLoadProgress({ done: 0, total: toFetchCount });
    }
    setLoadError(null);

    let fetchedDone = 0;
    let firstError: string | null = null;
    let idx = 0;

    const addGroupForFile = (fileName: string, geos: THREE.BufferGeometry[]) => {
      if (cancelled || meshGroupsRef.current.has(fileName)) return;
      const grp = new THREE.Group();
      grp.name = fileName;
      for (const geo of geos) {
        const mat = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          roughness: 0.48,
          metalness: 0.06,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.userData.fileName = fileName;
        mesh.userData.isBone = false;
        grp.add(mesh);
      }
      root.add(grp);
      meshGroupsRef.current.set(fileName, grp);
    };

    const run = async () => {
      const workers = Array.from({ length: Math.min(CONCURRENCY, toInstantiate.length) }, async () => {
        while (!cancelled) {
          const myIdx = idx++;
          if (myIdx >= toInstantiate.length) return;
          const fileName = toInstantiate[myIdx];
          const wasCached = geometryCache.has(fileName);
          try {
            const geos = await loadObjGeometries(fileName);
            if (!cancelled) addGroupForFile(fileName, geos);
          } catch (err) {
            if (!firstError) firstError = String(err);
          } finally {
            if (!wasCached && !cancelled) {
              fetchedDone++;
              setLoadProgress({ done: fetchedDone, total: toFetchCount });
            }
          }
        }
      });

      await Promise.all(workers);
      if (!cancelled) {
        setLoadProgress(null);
        if (firstError) setLoadError(`Một số file .obj không nạp được: ${firstError}`);
        setMeshVersion((v) => v + 1);
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [requiredFiles]);

  // 3) Update visibility & colors based on study/test state, xray, peel, bones, region
  useEffect(() => {
    const activeTargetFiles = new Set<string>();
    const activeSelectedFiles = new Set<string>();

    if (mode !== 'study' && currentTargetId) {
      const targetItem =
        activePoolItems.find((x) => x.id === currentTargetId) ??
        allLoadedItems.find((x) => x.id === currentTargetId);
      if (targetItem) {
        const eff = buildEffectiveFilesMap(activePoolItems);
        const files = eff.get(targetItem.id) ?? targetItem.elementFiles;
        for (const fn of files) activeTargetFiles.add(fn);
      }
    }

    if (selectedItem && (mode === 'study' || currentTargetId === null)) {
      const eff = buildEffectiveFilesMap(activePoolItems);
      const files =
        selectedItem.system === activeSystemId && eff.has(selectedItem.id)
          ? (eff.get(selectedItem.id) ?? selectedItem.elementFiles)
          : selectedItem.elementFiles;
      for (const fn of files) activeSelectedFiles.add(fn);
    }

    // Track per-file highest quiz status inside active pool
    const fileQuizStatus = new Map<string, QuizStatus>();
    const effActive = buildEffectiveFilesMap(activePoolItems);
    for (const it of activePoolItems) {
      const st = quizStatuses[it.id];
      if (!st) continue;
      for (const fn of effActive.get(it.id) ?? it.elementFiles) {
        fileQuizStatus.set(fn, st);
      }
    }

    // Quiz auto-focus: dim surrounding meshes while a target organ is actively queried
    const isQuizActive = mode !== 'study' && currentTargetId !== null;

    for (const [fileName, grp] of meshGroupsRef.current.entries()) {
      const isBoneOnly = boneOnlyFiles.has(fileName);
      const ownerInfo = fileOwnerMap.get(fileName);
      const ownerItem = ownerInfo?.item;

      const isTarget = activeTargetFiles.has(fileName);
      const isSelected = activeSelectedFiles.has(fileName);
      const qStatus = fileQuizStatus.get(fileName);

      // Peel inside hides superficial meshes of active system (never hide target/selected)
      const isPeeled =
        peelInside &&
        !isBoneOnly &&
        !isTarget &&
        !isSelected &&
        ownerItem?.system === activeSystemId &&
        ownerItem.layer === 'superficial';

      grp.visible = !isPeeled;
      if (!grp.visible) continue;

      let colorHex = 0x94a3b8;
      let emissiveHex = 0x000000;
      let opacity = 1;
      let transparent = false;
      let depthWrite = true;
      let renderOrder = 0;
      let customColor: THREE.Color | null = null;

      if (isBoneOnly) {
        colorHex = 0xd6d3d1;
        opacity = isQuizActive ? 0.14 : 0.2;
        transparent = true;
        depthWrite = false;
      } else if (isTarget) {
        colorHex = 0xef4444;
        emissiveHex = 0x5c1111;
        opacity = 1;
        transparent = false;
        depthWrite = true;
        renderOrder = 2;
      } else if (qStatus === 'correct') {
        colorHex = 0x22c55e;
        emissiveHex = 0x052e16;
        if (isQuizActive) {
          opacity = 0.28;
          transparent = true;
          depthWrite = false;
        }
      } else if (qStatus === 'wrong') {
        colorHex = 0xf97316;
        emissiveHex = 0x431407;
        if (isQuizActive) {
          opacity = 0.28;
          transparent = true;
          depthWrite = false;
        }
      } else if (isSelected) {
        colorHex = 0x38bdf8;
        emissiveHex = 0x0c4a6e;
      } else {
        if (ownerInfo) {
          customColor = makeVariantColor(ownerInfo.systemColor, ownerInfo.item.id);
        }
        const outsideRegion =
          regionFilter !== 'all' &&
          ownerItem?.system === activeSystemId &&
          ownerItem.region !== regionFilter;
        const dimmedByXray = xray && !isTarget && !isSelected && !qStatus;
        if (isQuizActive || dimmedByXray || outsideRegion) {
          opacity = isQuizActive ? 0.18 : 0.14;
          transparent = true;
          depthWrite = false;
        }
      }

      grp.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData.isBone = isBoneOnly;
          child.renderOrder = renderOrder;
          const mat = child.material as THREE.MeshStandardMaterial;
          if (customColor) {
            mat.color.copy(customColor);
          } else {
            mat.color.setHex(colorHex);
          }
          mat.emissive.setHex(emissiveHex);
          mat.opacity = opacity;
          mat.transparent = transparent;
          mat.depthWrite = depthWrite;
          mat.needsUpdate = true;
        }
      });
    }
  }, [
    meshVersion,
    loadedSystems,
    boneOnlyFiles,
    fileOwnerMap,
    activeSystemId,
    activePoolItems,
    allLoadedItems,
    regionFilter,
    mode,
    selectedItem,
    currentTargetId,
    quizStatuses,
    xray,
    peelInside,
  ]);

  // 4) Smooth camera focus / Look from / Reset
  useEffect(() => {
    if (!focusRequest) return;
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls) return;

    const targetBox = new THREE.Box3();
    const fileSet = focusRequest.files ? new Set(focusRequest.files) : null;

    const expandMatching = (onlyNonBone: boolean) => {
      for (const [fn, grp] of meshGroupsRef.current.entries()) {
        if (!grp.visible) continue;
        if (onlyNonBone && boneOnlyFiles.has(fn)) continue;
        if (fileSet && !fileSet.has(fn)) continue;
        targetBox.expandByObject(grp);
      }
    };

    expandMatching(true);
    if (targetBox.isEmpty() && fileSet) {
      expandMatching(false);
    }
    if (targetBox.isEmpty()) {
      for (const [fn, grp] of meshGroupsRef.current.entries()) {
        if (grp.visible && !boneOnlyFiles.has(fn)) {
          targetBox.expandByObject(grp);
        }
      }
    }
    if (targetBox.isEmpty()) return;

    const center = targetBox.getCenter(new THREE.Vector3());
    const size = targetBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);

    let dir: THREE.Vector3;
    if (focusRequest.look) {
      dir = LOOK_VECTORS[focusRequest.look].clone();
    } else if (focusRequest.reset) {
      dir = LOOK_VECTORS.front.clone();
    } else {
      dir = camera.position.clone().sub(controls.target).normalize();
      if (dir.lengthSq() < 0.001) dir = LOOK_VECTORS.front.clone();
    }

    const distance = Math.max(1.4, maxDim * 1.65);
    camGoalRef.current = {
      target: center,
      pos: center.clone().addScaledVector(dir, distance),
    };
  }, [focusRequest, meshVersion, boneOnlyFiles]);

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[radial-gradient(circle_at_50%_40%,#17253d_0%,#090e17_76%)]"
    >
      {webglError && (
        <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-rose-300">
          {webglError}
        </div>
      )}

      {loadProgress && (
        <div className="pointer-events-none absolute left-4 top-4 z-20 rounded-full border border-sky-400/40 bg-slate-950/85 px-3 py-1.5 text-xs font-medium text-sky-200 backdrop-blur">
          Đang nạp mesh 3D: {loadProgress.done} / {loadProgress.total}...
        </div>
      )}

      {loadError && (
        <div className="absolute left-4 top-14 z-20 max-w-sm rounded-lg border border-rose-500/40 bg-rose-950/90 px-3 py-2 text-xs text-rose-200">
          {loadError}
        </div>
      )}

      {/* Legend */}
      <div className="pointer-events-none absolute right-3 top-3 z-10 hidden items-center gap-3 rounded-full border border-slate-700/80 bg-slate-950/75 px-3 py-1 text-[11px] text-slate-300 backdrop-blur sm:flex">
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2 w-2 rounded-full bg-red-500" />
          Đang hỏi
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
          Đúng
        </span>
        <span className="flex items-center gap-1.5">
          <i className="inline-block h-2 w-2 rounded-full bg-orange-500" />
          Sai / Skip
        </span>
      </div>

      {/* Hover tooltip (Study / Post-quiz inspect only) */}
      {hoverInfo && (
        <div
          className="pointer-events-none absolute z-30 max-w-[260px] rounded-md border border-slate-700 bg-slate-950/92 px-2.5 py-1 text-xs text-slate-100 shadow-lg"
          style={{
            left: Math.min(hoverInfo.x + 14, (containerRef.current?.clientWidth ?? 400) - 240),
            top: Math.max(12, hoverInfo.y - 32),
          }}
        >
          {hoverInfo.label}
        </div>
      )}
    </div>
  );
}
