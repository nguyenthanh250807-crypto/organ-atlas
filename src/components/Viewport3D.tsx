import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type {
  FocusRequest,
  LayerLevel,
  LookPreset,
  OrganItem,
  QuizStatus,
  ScopeMode,
  StudyMode,
  SystemPayload,
  TransformTool,
  ViewportCameraHandle,
} from '../types/anatomy';
import { getDistinctAnatomyColor, type DistinctColorGroup } from '../utils/anatomyColorMap';
import { buildEffectiveFilesMap, resolveClickedOrgan } from '../utils/meshMapping';

interface Viewport3DProps {
  loadedSystems: SystemPayload[];
  visibleSystemIds: string[];
  suppressedFiles?: string[];
  bundleAllowedFiles?: string[] | null;
  distinctColors: boolean;
  highlightedColorGroupId: string | null;
  onSelectColorGroup?: (groupId: string | null) => void;
  quickHideMode: boolean;
  onQuickHideOrgan?: (item: OrganItem) => void;
  onExitQuickHide?: () => void;
  bonesLevel: LayerLevel;
  diaphragmLevel: LayerLevel;
  abdominalWallLevel: LayerLevel;
  bodySilhouetteLevel?: LayerLevel;
  showPleura?: boolean;
  showTeeth?: boolean;
  deepSpotlight?: boolean;
  activeSystemId: string;
  scope: ScopeMode;
  regionFilter: string;
  mode: StudyMode;
  selectedItem: OrganItem | null;
  currentTargetId: string | null;
  quizStatuses: Record<string, QuizStatus>;
  xray: boolean;
  peelInside: boolean;
  isolatedItemId: string | null;
  hiddenItemIds: string[];
  highlightedPieceFile: string | null;
  showEnglish: boolean;
  modelOpacity: number;
  explodeFactor: number;
  explodeBySystem: boolean;
  autoRotate: boolean;
  focusRequest: FocusRequest | null;
  onSelectOrgan: (item: OrganItem) => void;
  onUserInteract?: () => void;
}

const BASE = import.meta.env.BASE_URL;
const SHARD_CONCURRENCY = 6;

// Module-level caches so toggling systems/layers back on is instant
const geometryCache = new Map<string, THREE.BufferGeometry[]>();
const shardLoadedSet = new Set<string>();
const shardPromiseCache = new Map<string, Promise<void>>();
const contextGlbCache = new Map<string, THREE.BufferGeometry[]>();

const gltfLoader = new GLTFLoader();
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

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
  left: new THREE.Vector3(1, 0.06, 0).normalize(),
  right: new THREE.Vector3(-1, 0.06, 0).normalize(),
  top: new THREE.Vector3(0, 1, 0.12).normalize(),
  bottom: new THREE.Vector3(0, -1, 0.12).normalize(),
  iso: new THREE.Vector3(0.62, 0.35, 0.72).normalize(),
};

// Distinct offsets (in BodyParts3D mm space: X=right/left, Y=ant/post, Z=inf/sup)
// used when "Tách toàn bộ mảnh" (explodeBySystem) is active
const SYSTEM_EXPLODE_OFFSETS: Record<string, THREE.Vector3> = {
  skeletal: new THREE.Vector3(0, 260, 0),
  muscular: new THREE.Vector3(-280, -120, 0),
  connective: new THREE.Vector3(240, 180, -40),
  cardiac: new THREE.Vector3(0, -240, 40),
  arterial: new THREE.Vector3(-220, -220, 60),
  venous: new THREE.Vector3(220, -220, 60),
  nervous: new THREE.Vector3(0, 320, 180),
  respiratory: new THREE.Vector3(0, -320, 160),
  alimentary: new THREE.Vector3(0, -300, -120),
  urinary: new THREE.Vector3(-200, 120, -160),
  endocrine: new THREE.Vector3(160, 80, 120),
  genital: new THREE.Vector3(0, -180, -320),
};

export function normalizeLoadedPieceName(rawName: string | undefined | null): string | null {
  const nm = (rawName ?? '').trim();
  if (!nm) return null;
  if (nm.toLowerCase().endsWith('.obj')) return `${nm.slice(0, -4)}.obj`;
  if (nm.toLowerCase().endsWith('obj') && nm.length > 3) {
    return `${nm.slice(0, -3)}.obj`;
  }
  if (/^FJ/i.test(nm)) return `${nm}.obj`;
  return null;
}

function resolvePieceNodeName(obj: THREE.Object3D): string | null {
  let cur: THREE.Object3D | null = obj;
  while (cur) {
    const raw =
      (typeof cur.userData?.name === 'string' && cur.userData.name) || cur.name;
    const resolved = normalizeLoadedPieceName(raw);
    if (resolved) return resolved;
    cur = cur.parent;
  }
  return null;
}

function cloneBakedFloatGeometry(child: THREE.Mesh): THREE.BufferGeometry {
  const geo = child.geometry.clone();
  const posAttr = geo.attributes.position;
  if (posAttr) {
    // Convert quantized/normalized Int16/Uint16 positions into Float32 BEFORE applying node matrixWorld
    // (Three.js BufferGeometry.applyMatrix4 writes back into Int16Array keeping normalized=true, collapsing meshes!)
    const count = posAttr.count;
    const out = new Float32Array(count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(child.matrixWorld);
      out[i * 3] = v.x;
      out[i * 3 + 1] = v.y;
      out[i * 3 + 2] = v.z;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(out, 3, false));
  }
  if (!geo.attributes.normal) {
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

async function loadShardIntoCache(shardFile: string): Promise<void> {
  if (shardLoadedSet.has(shardFile)) return;
  const inflight = shardPromiseCache.get(shardFile);
  if (inflight) return inflight;

  const p = (async () => {
    const gltf = await gltfLoader.loadAsync(`${BASE}models/systems/${shardFile}`);
    // CRITICAL: bake KHR_mesh_quantization node scale/translation transforms into Float32 geometry
    gltf.scene.updateMatrixWorld(true);
    const byPiece = new Map<string, THREE.BufferGeometry[]>();

    gltf.scene.traverse((child) => {
      if (child instanceof THREE.Mesh && child.geometry) {
        const pieceName = resolvePieceNodeName(child);
        if (!pieceName) return;
        const geo = cloneBakedFloatGeometry(child);
        const arr = byPiece.get(pieceName);
        if (arr) arr.push(geo);
        else byPiece.set(pieceName, [geo]);
      }
    });

    for (const [pieceName, geos] of byPiece.entries()) {
      geometryCache.set(pieceName, geos);
    }
    shardLoadedSet.add(shardFile);
  })();

  shardPromiseCache.set(shardFile, p);
  try {
    await p;
  } catch (err) {
    shardPromiseCache.delete(shardFile);
    throw err;
  }
}

async function loadGlbGeometries(fileName: string): Promise<THREE.BufferGeometry[]> {
  const cached = contextGlbCache.get(fileName);
  if (cached) return cached;

  const gltf = await gltfLoader.loadAsync(`${BASE}models/${fileName}`);
  // CRITICAL: bake KHR_mesh_quantization node scale/translation transforms into Float32 geometry
  gltf.scene.updateMatrixWorld(true);
  const geos: THREE.BufferGeometry[] = [];
  gltf.scene.traverse((child) => {
    if (child instanceof THREE.Mesh && child.geometry) {
      geos.push(cloneBakedFloatGeometry(child));
    }
  });
  contextGlbCache.set(fileName, geos);
  return geos;
}

const Viewport3D = forwardRef<ViewportCameraHandle, Viewport3DProps>(function Viewport3D(
  {
    loadedSystems,
    visibleSystemIds,
    suppressedFiles,
    bundleAllowedFiles,
    distinctColors,
    highlightedColorGroupId,
    onSelectColorGroup,
    quickHideMode,
    onQuickHideOrgan,
    onExitQuickHide,
    bonesLevel,
    diaphragmLevel,
    abdominalWallLevel,
    bodySilhouetteLevel = 1,
    showPleura = true,
    showTeeth = false,
    deepSpotlight = true,
    activeSystemId,
    scope,
    regionFilter,
    mode,
    selectedItem,
    currentTargetId,
    quizStatuses,
    xray,
    peelInside,
    isolatedItemId,
    hiddenItemIds,
    highlightedPieceFile,
    showEnglish,
    modelOpacity,
    explodeFactor,
    explodeBySystem,
    autoRotate,
    focusRequest,
    onSelectOrgan,
    onUserInteract,
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const anatomyRootRef = useRef<THREE.Group | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshGroupsRef = useRef<Map<string, THREE.Group>>(new Map());
  const meshCentroidsRef = useRef<Map<string, THREE.Vector3>>(new Map());
  const contextBonesGroupRef = useRef<THREE.Group | null>(null);
  const contextDiaphragmGroupRef = useRef<THREE.Group | null>(null);
  const abdominalWallGroupRef = useRef<THREE.Group | null>(null);
  const bodySilhouetteGroupRef = useRef<THREE.Group | null>(null);
  const supplementalGroupRef = useRef<THREE.Group | null>(null);
  const supplementalMetaRef = useRef<
    Map<
      string,
      {
        nodeName: string;
        system: string;
        nameVi: string;
        nameEn: string;
        color: string;
        opacity: number;
        description?: string;
        descriptionSource?: string;
      }
    >
  >(new Map());
  const teethContextGroupRef = useRef<THREE.Group | null>(null);
  const spotlightSpriteRef = useRef<THREE.Sprite | null>(null);
  const camGoalRef = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  const [meshVersion, setMeshVersion] = useState(0);
  const [contextVersion, setContextVersion] = useState(0);
  const [contextLoadingLabel, setContextLoadingLabel] = useState<string | null>(null);
  const [loadProgress, setLoadProgress] = useState<{ done: number; total: number } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [webglError, setWebglError] = useState<string | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    label: string;
    detail?: string;
    source?: string;
    x: number;
    y: number;
  } | null>(null);
  const [legendExpanded, setLegendExpanded] = useState<boolean>(true);

  // Auto-collapse color legend when InfoCard opens to avoid top-left overlap at 1440x900
  useEffect(() => {
    if (selectedItem) setLegendExpanded(false);
  }, [selectedItem?.id]);

  const visibleSet = useMemo(() => new Set(visibleSystemIds), [visibleSystemIds]);
  const suppressedSet = useMemo(() => new Set(suppressedFiles ?? []), [suppressedFiles]);
  const bundleSet = useMemo(
    () => (bundleAllowedFiles ? new Set(bundleAllowedFiles) : null),
    [bundleAllowedFiles],
  );

  const fitBoxIntoCamera = (targetBox: THREE.Box3, look?: LookPreset, zoomMult = 1.7) => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    if (!camera || !controls || targetBox.isEmpty()) return;

    const center = targetBox.getCenter(new THREE.Vector3());
    const size = targetBox.getSize(new THREE.Vector3());
    const maxDim = Math.max(size.x, size.y, size.z, 0.5);

    let dir: THREE.Vector3;
    if (look) {
      dir = LOOK_VECTORS[look].clone();
    } else {
      dir = camera.position.clone().sub(controls.target).normalize();
      if (dir.lengthSq() < 0.001) dir = LOOK_VECTORS.front.clone();
    }

    const distance = Math.max(1.5, maxDim * zoomMult);
    camGoalRef.current = {
      target: center,
      pos: center.clone().addScaledVector(dir, distance),
    };
  };

  useImperativeHandle(ref, () => ({
    zoomBy(factor: number) {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;
      camGoalRef.current = null;
      const offset = camera.position.clone().sub(controls.target);
      const nextLen = Math.min(34, Math.max(0.5, offset.length() * factor));
      offset.normalize().multiplyScalar(nextLen);
      camera.position.copy(controls.target).add(offset);
      controls.update();
    },
    fitCurrentView() {
      const box = new THREE.Box3();
      for (const grp of meshGroupsRef.current.values()) {
        if (grp.visible) box.expandByObject(grp);
      }
      if (box.isEmpty() && contextBonesGroupRef.current?.visible) {
        box.expandByObject(contextBonesGroupRef.current);
      }
      fitBoxIntoCamera(box, undefined, mode !== 'study' ? 2.0 : 1.55);
    },
    stepTransform(tool: TransformTool, dx: number, dy: number) {
      const camera = cameraRef.current;
      const controls = controlsRef.current;
      if (!camera || !controls) return;
      camGoalRef.current = null;
      onUserInteract?.();
      if (tool === 'rotate') {
        const offset = camera.position.clone().sub(controls.target);
        const spherical = new THREE.Spherical().setFromVector3(offset);
        spherical.theta -= dx * 0.22;
        spherical.phi = Math.max(0.12, Math.min(Math.PI - 0.12, spherical.phi - dy * 0.18));
        offset.setFromSpherical(spherical);
        camera.position.copy(controls.target).add(offset);
      } else {
        const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
        const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
        const dist = camera.position.distanceTo(controls.target);
        const panScale = Math.max(0.15, dist * 0.08);
        const delta = right.multiplyScalar(-dx * panScale).add(up.multiplyScalar(dy * panScale));
        camera.position.add(delta);
        controls.target.add(delta);
      }
      controls.update();
    },
  }));

  // Build candidate item lists, disjoint file ownership, color groups, and required GLB shards
  const {
    activePoolItems,
    allLoadedItems,
    fileOwnerMap,
    distinctGroupMap,
    legendGroups,
    requiredFiles,
    requiredShards,
  } = useMemo(() => {
    const visibleSystems = loadedSystems.filter((s) => visibleSet.has(s.id));
    const activeSys = loadedSystems.find((s) => s.id === activeSystemId);
    const activePool = activeSys
      ? activeSys.items.filter((it) => (scope === 'core' ? it.isCore : true))
      : [];

    const allItems: OrganItem[] = [];
    const reqFiles = new Set<string>();
    const reqShards = new Set<string>();

    for (const sys of visibleSystems) {
      for (const it of sys.items) allItems.push(it);
      const shardMap = sys.pieceShardMap ?? {};
      for (const fn of sys.uniqueElementFiles) {
        if (suppressedSet.has(fn)) continue;
        if (bundleSet !== null && !bundleSet.has(fn)) continue;
        reqFiles.add(fn);
        const sf = shardMap[fn];
        if (sf) reqShards.add(sf);
      }
    }

    // Disjoint file -> owning organ map (active system pool has priority)
    const owner = new Map<string, { item: OrganItem; systemColor: string }>();
    for (const sys of visibleSystems) {
      const pool = sys.items.filter((it) => (scope === 'core' ? it.isCore : true));
      const eff = buildEffectiveFilesMap(pool);
      for (const it of pool) {
        const files = eff.get(it.id) ?? [];
        for (const fn of files) {
          if (!reqFiles.has(fn)) continue;
          if (!owner.has(fn) || sys.id === activeSystemId) {
            owner.set(fn, { item: it, systemColor: sys.color });
          }
        }
      }
      for (const fn of sys.uniqueElementFiles) {
        if (!reqFiles.has(fn)) continue;
        if (!owner.has(fn)) {
          const resolved = resolveClickedOrgan(fn, sys.items);
          if (resolved) {
            owner.set(fn, { item: resolved, systemColor: sys.color });
          }
        }
      }
    }

    // Build high-contrast digestive/organ distinct color map using the MOST SPECIFIC item per piece
    const dMap = new Map<string, DistinctColorGroup>();
    const legendById = new Map<string, DistinctColorGroup>();
    const primaryOrder = [...visibleSystems].sort((a, b) =>
      a.id === activeSystemId ? -1 : b.id === activeSystemId ? 1 : 0,
    );
    for (const fn of reqFiles) {
      let specific: OrganItem | null = null;
      for (const sys of primaryOrder) {
        if (!sys.uniqueElementFiles.includes(fn)) continue;
        const cand = resolveClickedOrgan(fn, sys.items);
        if (cand) {
          if (!specific || cand.elementFiles.length < specific.elementFiles.length) {
            specific = cand;
          }
        }
      }
      // Prefer the most specific item (e.g. Couinaud segments I–VIII, taenia coli) so distinct colors
      // separate adjacent sub-structures clearly even in Core scope.
      const fallback = specific ?? owner.get(fn)?.item;
      const grp = fallback ? getDistinctAnatomyColor(fallback) : null;
      if (grp) {
        dMap.set(fn, grp);
        if (!legendById.has(grp.groupId)) {
          legendById.set(grp.groupId, grp);
        }
      }
    }

    const sortedLegend = Array.from(legendById.values()).sort((a, b) => a.order - b.order);

    return {
      activePoolItems: activePool,
      allLoadedItems: allItems,
      fileOwnerMap: owner,
      distinctGroupMap: dMap,
      legendGroups: sortedLegend,
      requiredFiles: Array.from(reqFiles),
      requiredShards: Array.from(reqShards).sort(),
    };
  }, [loadedSystems, visibleSet, suppressedSet, bundleSet, activeSystemId, scope]);

  // Keep refs fresh for pointer handlers without re-initializing WebGL
  const interactionRef = useRef({
    activePoolItems,
    allLoadedItems,
    mode,
    currentTargetId,
    showEnglish,
    quickHideMode,
    onQuickHideOrgan,
    onSelectOrgan,
    onUserInteract,
  });
  interactionRef.current = {
    activePoolItems,
    allLoadedItems,
    mode,
    currentTargetId,
    showEnglish,
    quickHideMode,
    onQuickHideOrgan,
    onSelectOrgan,
    onUserInteract,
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
      120,
    );
    camera.position.set(0, 0.3, 14.5);
    cameraRef.current = camera;

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(host.clientWidth, host.clientHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.06;
    host.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 0.5;
    controls.maxDistance = 36;
    controls.target.set(0, 0, 0);
    controlsRef.current = controls;

    const stopFlight = () => {
      camGoalRef.current = null;
      interactionRef.current.onUserInteract?.();
    };
    controls.addEventListener('start', stopFlight);

    // Studio-balanced anatomical lighting for clearer depth on curved organs
    scene.add(new THREE.HemisphereLight(0xf1f5f9, 0x1e293b, 0.72));
    scene.add(new THREE.AmbientLight(0xffffff, 0.32));
    const keyLight = new THREE.DirectionalLight(0xffffff, 1.35);
    keyLight.position.set(6, 10, 8);
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.52);
    rimLight.position.set(-6, 4, -8);
    scene.add(rimLight);
    const fillLight = new THREE.DirectionalLight(0xfde68a, 0.28);
    fillLight.position.set(-4, -6, 6);
    scene.add(fillLight);

    // Shared right-handed transform for BodyParts3D (mm -> Three.js Y-up, det = +1)
    const anatomyRoot = new THREE.Group();
    anatomyRoot.rotation.x = -Math.PI / 2;
    anatomyRoot.scale.setScalar(0.01);
    anatomyRoot.position.set(0, -10.5, -1.0);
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

    // Soft pale radial glow sprite for highlighting tiny deep ducts/organs
    const haloCanvas = document.createElement('canvas');
    haloCanvas.width = 128;
    haloCanvas.height = 128;
    const hctx = haloCanvas.getContext('2d');
    if (hctx) {
      const grad = hctx.createRadialGradient(64, 64, 4, 64, 64, 62);
      grad.addColorStop(0.0, 'rgba(255, 244, 214, 0.92)');
      grad.addColorStop(0.32, 'rgba(255, 222, 173, 0.48)');
      grad.addColorStop(0.68, 'rgba(254, 215, 170, 0.14)');
      grad.addColorStop(1.0, 'rgba(254, 215, 170, 0.0)');
      hctx.fillStyle = grad;
      hctx.fillRect(0, 0, 128, 128);
    }
    const haloTex = new THREE.CanvasTexture(haloCanvas);
    const haloMat = new THREE.SpriteMaterial({
      map: haloTex,
      transparent: true,
      opacity: 0.48,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const spotlightSprite = new THREE.Sprite(haloMat);
    spotlightSprite.visible = false;
    spotlightSprite.renderOrder = 8;
    spotlightSprite.raycast = () => {};
    scene.add(spotlightSprite);
    spotlightSpriteRef.current = spotlightSprite;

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
          if (child instanceof THREE.Mesh && !child.userData.isContextOnly) {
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
      if (!item) return;
      const {
        mode: curMode,
        currentTargetId: curTarget,
        quickHideMode: isQH,
        onQuickHideOrgan: onQH,
      } = interactionRef.current;
      if ((curMode === 'study' || curTarget === null) && (isQH || e.altKey) && onQH) {
        onQH(item);
        return;
      }
      interactionRef.current.onSelectOrgan(item);
    };

    const onPointerMove = (e: PointerEvent) => {
      const {
        mode: curMode,
        currentTargetId: curTarget,
        showEnglish: showEn,
        quickHideMode: isQH,
      } = interactionRef.current;
      if (curMode !== 'study' && curTarget !== null) {
        setHoverInfo(null);
        renderer.domElement.style.cursor = 'grab';
        return;
      }
      const fileName = pickHit(e.clientX, e.clientY);
      if (!fileName) {
        if (supplementalGroupRef.current?.visible) {
          const rectS = renderer.domElement.getBoundingClientRect();
          if (rectS.width > 0 && rectS.height > 0) {
            pointer.x = ((e.clientX - rectS.left) / rectS.width) * 2 - 1;
            pointer.y = -((e.clientY - rectS.top) / rectS.height) * 2 + 1;
            raycaster.setFromCamera(pointer, camera);
            const suppTargets: THREE.Object3D[] = [];
            supplementalGroupRef.current.traverse((child) => {
              if (child instanceof THREE.Mesh && child.visible && !child.userData.isContextOnly) {
                suppTargets.push(child);
              }
            });
            const hits = raycaster.intersectObjects(suppTargets, false);
            if (hits.length > 0) {
              const nodeName = hits[0].object.userData.suppNodeName as string | undefined;
              const lbl = hits[0].object.userData.suppLabel as string | undefined;
              const meta = nodeName ? supplementalMetaRef.current.get(nodeName) : undefined;
              if (lbl) {
                const hRect = host.getBoundingClientRect();
                renderer.domElement.style.cursor = 'help';
                setHoverInfo({
                  label: `${lbl} (Z-Anatomy)`,
                  detail: meta?.description,
                  source: meta?.descriptionSource,
                  x: e.clientX - hRect.left,
                  y: e.clientY - hRect.top,
                });
                return;
              }
            }
          }
        }
        setHoverInfo(null);
        renderer.domElement.style.cursor = isQH ? 'crosshair' : 'grab';
        return;
      }
      const item = resolveOrgan(fileName);
      if (!item) {
        setHoverInfo(null);
        renderer.domElement.style.cursor = isQH ? 'crosshair' : 'grab';
        return;
      }
      const rect = host.getBoundingClientRect();
      const hideActive = isQH || e.altKey;
      renderer.domElement.style.cursor = hideActive ? 'crosshair' : 'pointer';
      const baseLabel =
        showEn && item.nameVi
          ? `${item.nameVi} · ${item.nameEn}`
          : item.nameVi ?? item.nameEn;
      setHoverInfo({
        label: hideActive ? `[Ẩn nhanh] ${baseLabel}` : baseLabel,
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
      for (const ctxRef of [
        contextBonesGroupRef,
        contextDiaphragmGroupRef,
        abdominalWallGroupRef,
        bodySilhouetteGroupRef,
        supplementalGroupRef,
        teethContextGroupRef,
      ]) {
        if (ctxRef.current) {
          ctxRef.current.traverse((child) => {
            if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
              child.material.dispose();
            }
          });
          ctxRef.current = null;
        }
      }
      ringGeo.dispose();
      ringMat.dispose();
      haloTex.dispose();
      haloMat.dispose();
      spotlightSpriteRef.current = null;
      renderer.dispose();
      if (renderer.domElement.parentNode === host) {
        host.removeChild(renderer.domElement);
      }
    };
  }, []);

  // 2) Lazy-load required meshopt GLB shards & sync scene graph
  useEffect(() => {
    const root = anatomyRootRef.current;
    if (!root) return;

    let cancelled = false;
    const requiredSet = new Set(requiredFiles);

    // Remove groups no longer visible (keep decoded geometries cached)
    for (const [fn, grp] of Array.from(meshGroupsRef.current.entries())) {
      if (!requiredSet.has(fn)) {
        root.remove(grp);
        grp.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material instanceof THREE.Material) {
            child.material.dispose();
          }
        });
        meshGroupsRef.current.delete(fn);
        meshCentroidsRef.current.delete(fn);
      }
    }

    if (requiredFiles.length === 0) {
      setLoadProgress(null);
      setMeshVersion((v) => v + 1);
      return;
    }

    const addGroupForFile = (fileName: string, geos: THREE.BufferGeometry[]) => {
      if (cancelled || meshGroupsRef.current.has(fileName)) return;
      const grp = new THREE.Group();
      grp.name = fileName;
      const localBox = new THREE.Box3();
      for (const geo of geos) {
        if (!geo.boundingBox) geo.computeBoundingBox();
        if (geo.boundingBox) localBox.union(geo.boundingBox);
        const mat = new THREE.MeshStandardMaterial({
          color: 0xcbd5e1,
          roughness: 0.48,
          metalness: 0.06,
          side: THREE.DoubleSide,
        });
        const mesh = new THREE.Mesh(geo, mat);
        mesh.userData.fileName = fileName;
        mesh.userData.isContextOnly = false;
        grp.add(mesh);
      }
      root.add(grp);
      meshGroupsRef.current.set(fileName, grp);
      if (!localBox.isEmpty()) {
        meshCentroidsRef.current.set(fileName, localBox.getCenter(new THREE.Vector3()));
      }
    };

    const shardsToFetch = requiredShards.filter((sf) => !shardLoadedSet.has(sf));
    const mountAllCached = () => {
      for (const fn of requiredFiles) {
        if (meshGroupsRef.current.has(fn)) continue;
        const geos = geometryCache.get(fn);
        if (geos) addGroupForFile(fn, geos);
      }
      setMeshVersion((v) => v + 1);
    };

    if (shardsToFetch.length === 0) {
      setLoadProgress(null);
      mountAllCached();
      return;
    }

    setLoadProgress({ done: 0, total: shardsToFetch.length });
    setLoadError(null);
    let done = 0;
    let firstError: string | null = null;
    let idx = 0;

    const run = async () => {
      const workers = Array.from(
        { length: Math.min(SHARD_CONCURRENCY, shardsToFetch.length) },
        async () => {
          while (!cancelled) {
            const myIdx = idx++;
            if (myIdx >= shardsToFetch.length) return;
            const sf = shardsToFetch[myIdx];
            try {
              await loadShardIntoCache(sf);
            } catch (err) {
              if (!firstError) firstError = `${sf}: ${String(err)}`;
            } finally {
              if (!cancelled) {
                done++;
                setLoadProgress({ done, total: shardsToFetch.length });
              }
            }
          }
        },
      );

      await Promise.all(workers);
      if (!cancelled) {
        setLoadProgress(null);
        if (firstError) setLoadError(`Một số shard GLB không nạp được: ${firstError}`);
        mountAllCached();
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [requiredFiles, requiredShards]);

  // 2b) Lazy-load compact context GLB layers (skeleton, diaphragm, optional external oblique)
  useEffect(() => {
    const root = anatomyRootRef.current;
    if (!root) return;
    const needBones = bonesLevel > 0 && !visibleSet.has('skeletal');
    if (!needBones || contextBonesGroupRef.current) return;

    let cancelled = false;
    setContextLoadingLabel('Đang nạp khung xương 3D...');
    loadGlbGeometries('context_skeleton.glb')
      .then((geos) => {
        if (cancelled || contextBonesGroupRef.current) return;
        const grp = new THREE.Group();
        grp.name = 'context_skeleton.glb';
        for (const geo of geos) {
          const mat = new THREE.MeshStandardMaterial({
            color: 0xd6d3d1,
            roughness: 0.6,
            metalness: 0.05,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.isContextOnly = true;
          mesh.renderOrder = 0;
          grp.add(mesh);
        }
        root.add(grp);
        contextBonesGroupRef.current = grp;
        setContextVersion((v) => v + 1);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(`Không nạp được context_skeleton.glb: ${String(err)}`);
      })
      .finally(() => {
        if (!cancelled) setContextLoadingLabel(null);
      });

    return () => {
      cancelled = true;
    };
  }, [bonesLevel, visibleSet]);

  useEffect(() => {
    const root = anatomyRootRef.current;
    if (!root) return;
    const muscularVisible = visibleSet.has('muscular');
    if (diaphragmLevel === 0 || muscularVisible || contextDiaphragmGroupRef.current) return;

    let cancelled = false;
    setContextLoadingLabel('Đang nạp cơ hoành 3D...');
    loadGlbGeometries('context_diaphragm.glb')
      .then((geos) => {
        if (cancelled || contextDiaphragmGroupRef.current) return;
        const grp = new THREE.Group();
        grp.name = 'context_diaphragm.glb';
        for (const geo of geos) {
          const mat = new THREE.MeshStandardMaterial({
            color: 0xc95b4b,
            roughness: 0.58,
            metalness: 0.04,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.34,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.isContextOnly = true;
          mesh.renderOrder = 0;
          grp.add(mesh);
        }
        root.add(grp);
        contextDiaphragmGroupRef.current = grp;
        setContextVersion((v) => v + 1);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(`Không nạp được context_diaphragm.glb: ${String(err)}`);
      })
      .finally(() => {
        if (!cancelled) setContextLoadingLabel(null);
      });

    return () => {
      cancelled = true;
    };
  }, [diaphragmLevel, visibleSet]);

  useEffect(() => {
    const root = anatomyRootRef.current;
    if (!root) return;
    if (abdominalWallLevel === 0 || visibleSet.has('muscular') || abdominalWallGroupRef.current) return;

    let cancelled = false;
    setContextLoadingLabel('Đang nạp cơ thành bụng ngoài...');
    loadGlbGeometries('abdominal_wall.glb')
      .then((geos) => {
        if (cancelled || abdominalWallGroupRef.current) return;
        const grp = new THREE.Group();
        grp.name = 'abdominal_wall.glb';
        for (const geo of geos) {
          const mat = new THREE.MeshStandardMaterial({
            color: 0xc26d68,
            roughness: 0.65,
            metalness: 0.03,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.2,
            depthWrite: false,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.isContextOnly = true;
          mesh.renderOrder = -1;
          grp.add(mesh);
        }
        root.add(grp);
        abdominalWallGroupRef.current = grp;
        setContextVersion((v) => v + 1);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(`Không nạp được abdominal_wall.glb: ${String(err)}`);
      })
      .finally(() => {
        if (!cancelled) setContextLoadingLabel(null);
      });

    return () => {
      cancelled = true;
    };
  }, [abdominalWallLevel, visibleSet]);

  // 2b-bis) Lazy-load BodyParts3D outer body silhouette (FJ2810.obj, Fresnel rim glow, click-through)
  useEffect(() => {
    const root = anatomyRootRef.current;
    if (!root) return;
    if (bodySilhouetteLevel === 0 || bodySilhouetteGroupRef.current) return;

    let cancelled = false;
    setContextLoadingLabel('Đang nạp vỏ cơ thể mờ 3D...');
    loadGlbGeometries('body_silhouette.glb')
      .then((geos) => {
        if (cancelled || bodySilhouetteGroupRef.current) return;
        const grp = new THREE.Group();
        grp.name = 'body_silhouette.glb';
        for (const geo of geos) {
          if (!geo.attributes.normal) {
            geo.computeVertexNormals();
          }
          const mat = new THREE.ShaderMaterial({
            uniforms: {
              uColor: { value: new THREE.Color(0xdbe7f5) },
              uRimPower: { value: 2.6 },
              uRimIntensity: { value: 0.46 },
              uBaseAlpha: { value: 0.03 },
            },
            vertexShader: /* glsl */ `
              varying vec3 vViewNormal;
              varying vec3 vViewDir;
              void main() {
                vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
                vViewNormal = normalize(normalMatrix * normal);
                vViewDir = normalize(-mvPosition.xyz);
                gl_Position = projectionMatrix * mvPosition;
              }
            `,
            fragmentShader: /* glsl */ `
              uniform vec3 uColor;
              uniform float uRimPower;
              uniform float uRimIntensity;
              uniform float uBaseAlpha;
              varying vec3 vViewNormal;
              varying vec3 vViewDir;
              void main() {
                float ndotv = clamp(abs(dot(normalize(vViewNormal), normalize(vViewDir))), 0.0, 1.0);
                float fresnel = pow(1.0 - ndotv, uRimPower);
                float alpha = clamp(uBaseAlpha + fresnel * uRimIntensity, 0.0, 0.72);
                vec3 color = uColor * (0.72 + 0.45 * fresnel);
                gl_FragColor = vec4(color, alpha);
              }
            `,
            transparent: true,
            depthWrite: false,
            side: THREE.FrontSide,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData.isContextOnly = true;
          mesh.renderOrder = -2;
          mesh.raycast = () => {};
          grp.add(mesh);
        }
        root.add(grp);
        bodySilhouetteGroupRef.current = grp;
        setContextVersion((v) => v + 1);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLoadError(`Không nạp được body_silhouette.glb: ${String(err)}`);
      })
      .finally(() => {
        if (!cancelled) setContextLoadingLabel(null);
      });

    return () => {
      cancelled = true;
    };
  }, [bodySilhouetteLevel]);

  // 2c) Lazy-load Z-Anatomy supplemental organs (Pleura, Thyroid, Parathyroids, Parotid, Tonsils; 39 KB)
  useEffect(() => {
    const root = anatomyRootRef.current;
    if (!root) return;
    const needSupp =
      visibleSet.has('respiratory') ||
      visibleSet.has('alimentary') ||
      visibleSet.has('endocrine');
    if (!needSupp || supplementalGroupRef.current) return;

    let cancelled = false;
    (async () => {
      try {
        const [metaRes, gltf] = await Promise.all([
          fetch(`${BASE}data/supplemental_organs.json`),
          gltfLoader.loadAsync(`${BASE}models/supplemental_organs.glb`),
        ]);
        if (cancelled || supplementalGroupRef.current || !metaRes.ok) return;
        const metaData = (await metaRes.json()) as {
          items: Array<{
            nodeName: string;
            system: string;
            nameVi: string;
            nameEn: string;
            color: string;
            opacity: number;
            description?: string;
            descriptionSource?: string;
          }>;
        };
        const metaMap = new Map(metaData.items.map((it) => [it.nodeName, it]));
        supplementalMetaRef.current = metaMap;

        gltf.scene.updateMatrixWorld(true);
        const grp = new THREE.Group();
        grp.name = 'supplemental_organs.glb';
        gltf.scene.traverse((child) => {
          if (!(child instanceof THREE.Mesh) || !child.geometry) return;
          const nodeName =
            (typeof child.userData?.name === 'string' && child.userData.name) ||
            child.name ||
            child.parent?.name ||
            '';
          const meta = metaMap.get(nodeName);
          if (!meta) return;
          const geo = cloneBakedFloatGeometry(child);
          const isPleura = nodeName === 'ZA_PLEURA';
          const mat = new THREE.MeshStandardMaterial({
            color: new THREE.Color(meta.color),
            roughness: isPleura ? 0.55 : 0.48,
            metalness: 0.04,
            transparent: meta.opacity < 0.99,
            opacity: meta.opacity,
            depthWrite: meta.opacity >= 0.99,
            side: THREE.DoubleSide,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.name = nodeName;
          mesh.renderOrder = isPleura ? 3 : 0;
          mesh.userData = {
            suppNodeName: nodeName,
            suppSystem: meta.system,
            suppLabel: meta.nameVi,
            isContextOnly: isPleura,
          };
          grp.add(mesh);
        });
        root.add(grp);
        supplementalGroupRef.current = grp;
        setContextVersion((v) => v + 1);
      } catch {
        // Supplemental layer is optional — fail silently so core BP3D atlas remains usable
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [visibleSet]);

  // 2d) Lazy-load BP3D teeth shard (169 KB) on demand when toggled alongside Hệ tiêu hóa
  useEffect(() => {
    const root = anatomyRootRef.current;
    if (!root) return;
    if (!showTeeth || visibleSet.has('skeletal') || teethContextGroupRef.current) return;

    let cancelled = false;
    setContextLoadingLabel('Đang nạp răng 3D...');
    loadGlbGeometries('systems/skeletal-teeth.glb')
      .then((geos) => {
        if (cancelled || teethContextGroupRef.current) return;
        const grp = new THREE.Group();
        grp.name = 'skeletal-teeth.glb';
        for (const geo of geos) {
          const mat = new THREE.MeshStandardMaterial({
            color: 0xfef9c3,
            roughness: 0.35,
            metalness: 0.05,
            transparent: false,
            opacity: 1,
            side: THREE.DoubleSide,
          });
          const mesh = new THREE.Mesh(geo, mat);
          mesh.userData = { isContextOnly: true };
          grp.add(mesh);
        }
        root.add(grp);
        teethContextGroupRef.current = grp;
        setContextVersion((v) => v + 1);
      })
      .catch(() => {
        // Fail silently
      })
      .finally(() => {
        if (!cancelled) setContextLoadingLabel(null);
      });

    return () => {
      cancelled = true;
    };
  }, [showTeeth, visibleSet]);

  // 3) Update visibility, colors, explode offsets & piece highlight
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

    const fileQuizStatus = new Map<string, QuizStatus>();
    const effActive = buildEffectiveFilesMap(activePoolItems);
    for (const it of activePoolItems) {
      const st = quizStatuses[it.id];
      if (!st) continue;
      for (const fn of effActive.get(it.id) ?? it.elementFiles) {
        fileQuizStatus.set(fn, st);
      }
    }

    const isQuizActive = mode !== 'study' && currentTargetId !== null;

    // Context skeleton hidden when full skeletal system is visible
    if (contextBonesGroupRef.current) {
      const showCtxBones = bonesLevel > 0 && !visibleSet.has('skeletal');
      contextBonesGroupRef.current.visible = showCtxBones;
      if (showCtxBones) {
        const op =
          bonesLevel === 2 ? (isQuizActive ? 0.28 : 0.56) : isQuizActive ? 0.16 : 0.26;
        contextBonesGroupRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mat = child.material as THREE.MeshStandardMaterial;
            mat.opacity = op;
            mat.depthWrite = false;
            mat.transparent = true;
            mat.needsUpdate = true;
          }
        });
      }
    }

    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
      controlsRef.current.autoRotateSpeed = 1.4;
    }

    // Quick diaphragm hidden when full muscular system is visible
    if (contextDiaphragmGroupRef.current) {
      const showDiaph = diaphragmLevel > 0 && !visibleSet.has('muscular') && !isolatedItemId;
      contextDiaphragmGroupRef.current.visible = showDiaph;
      if (showDiaph) {
        const op =
          diaphragmLevel === 2 ? (isQuizActive ? 0.3 : 0.88) : isQuizActive ? 0.16 : 0.32;
        contextDiaphragmGroupRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mat = child.material as THREE.MeshStandardMaterial;
            mat.opacity = op;
            mat.depthWrite = diaphragmLevel === 2 && !isQuizActive;
            mat.transparent = !(diaphragmLevel === 2 && !isQuizActive);
            mat.needsUpdate = true;
          }
        });
      }
    }

    if (abdominalWallGroupRef.current) {
      const showWall = abdominalWallLevel > 0 && !visibleSet.has('muscular') && !peelInside && !isolatedItemId;
      abdominalWallGroupRef.current.visible = showWall;
      if (showWall) {
        const op =
          abdominalWallLevel === 2 ? (isQuizActive ? 0.2 : 0.45) : isQuizActive ? 0.1 : 0.2;
        abdominalWallGroupRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const mat = child.material as THREE.MeshStandardMaterial;
            mat.opacity = op;
            mat.depthWrite = false;
            mat.transparent = true;
            mat.needsUpdate = true;
          }
        });
      }
    }

    if (bodySilhouetteGroupRef.current) {
      const showSilhouette = bodySilhouetteLevel > 0 && !isolatedItemId;
      bodySilhouetteGroupRef.current.visible = showSilhouette;
      if (showSilhouette) {
        const rimIntensity =
          bodySilhouetteLevel === 2 ? (isQuizActive ? 0.36 : 0.66) : isQuizActive ? 0.24 : 0.44;
        const baseAlpha =
          bodySilhouetteLevel === 2 ? (isQuizActive ? 0.03 : 0.06) : isQuizActive ? 0.015 : 0.03;
        bodySilhouetteGroupRef.current.traverse((child) => {
          if (child instanceof THREE.Mesh && child.material instanceof THREE.ShaderMaterial) {
            child.material.uniforms.uRimIntensity.value = rimIntensity;
            child.material.uniforms.uBaseAlpha.value = baseAlpha;
          }
        });
      }
    }

    // Z-Anatomy supplemental organs visibility & subtle opacity during quiz
    if (supplementalGroupRef.current) {
      supplementalGroupRef.current.visible = !isolatedItemId;
      supplementalGroupRef.current.traverse((child) => {
        if (!(child instanceof THREE.Mesh)) return;
        const sys = child.userData.suppSystem as string | undefined;
        const nodeName = child.userData.suppNodeName as string | undefined;
        const meta = nodeName ? supplementalMetaRef.current.get(nodeName) : undefined;
        if (!sys || !meta) return;
        if (nodeName === 'ZA_PLEURA') {
          child.visible = visibleSet.has('respiratory') && showPleura && !peelInside;
          const mat = child.material as THREE.MeshStandardMaterial;
          mat.opacity = isQuizActive ? 0.1 : meta.opacity;
          mat.needsUpdate = true;
        } else {
          child.visible = visibleSet.has(sys) && !isQuizActive;
        }
      });
    }

    // Optional BP3D Teeth overlay (169 KB) when studying Digestive without full Skeletal
    if (teethContextGroupRef.current) {
      teethContextGroupRef.current.visible =
        Boolean(showTeeth) && !visibleSet.has('skeletal') && !isolatedItemId;
    }

    const sysCentroid = new THREE.Vector3();
    let centroidCount = 0;
    if (explodeFactor > 0) {
      for (const c of meshCentroidsRef.current.values()) {
        sysCentroid.add(c);
        centroidCount++;
      }
      if (centroidCount > 0) sysCentroid.divideScalar(centroidCount);
    }

    const hiddenSet = new Set(hiddenItemIds);
    const isolatedFiles = new Set<string>();
    if (isolatedItemId && mode === 'study') {
      const isoItem = allLoadedItems.find((x) => x.id === isolatedItemId);
      if (isoItem) {
        for (const fn of isoItem.elementFiles) isolatedFiles.add(fn);
      }
    }
    const isIsolatedActive = isolatedFiles.size > 0 && mode === 'study';
    const focusHaloBox = new THREE.Box3();
    const useQuizSpotlight = deepSpotlight && isQuizActive && activeTargetFiles.size > 0;
    const useStudySpotlight =
      deepSpotlight && !isQuizActive && !isIsolatedActive && activeSelectedFiles.size > 0;

    for (const [fileName, grp] of meshGroupsRef.current.entries()) {
      const ownerInfo = fileOwnerMap.get(fileName);
      const ownerItem = ownerInfo?.item;

      // Apply Explode offsets: per-system separation + radial piece burst
      const posOffset = new THREE.Vector3(0, 0, 0);
      if (explodeBySystem && ownerItem) {
        const sysVec = SYSTEM_EXPLODE_OFFSETS[ownerItem.system];
        if (sysVec) {
          posOffset.addScaledVector(sysVec, Math.max(0.55, explodeFactor || 0.7));
        }
      }
      if (explodeFactor > 0 && centroidCount > 0) {
        const mc = meshCentroidsRef.current.get(fileName);
        if (mc) {
          const dir = mc.clone().sub(sysCentroid);
          if (dir.lengthSq() > 1) {
            posOffset.addScaledVector(dir.normalize(), explodeFactor * 180);
          }
        }
      }
      grp.position.copy(posOffset);

      const isTarget = activeTargetFiles.has(fileName);
      const isSelected = activeSelectedFiles.has(fileName);
      const isPieceHighlighted = Boolean(
        highlightedPieceFile && fileName === highlightedPieceFile && mode === 'study',
      );
      const qStatus = fileQuizStatus.get(fileName);

      const isHiddenByUser =
        !isTarget && ownerItem !== undefined && hiddenSet.has(ownerItem.id);

      const isPeeled =
        peelInside &&
        !isTarget &&
        !isSelected &&
        ownerItem?.system === activeSystemId &&
        ownerItem.layer === 'superficial';

      grp.visible = !isPeeled && !isHiddenByUser;
      if (!grp.visible) continue;

      let colorHex = 0x94a3b8;
      let emissiveHex = 0x000000;
      let opacity = 1;
      let transparent = false;
      let depthWrite = true;
      let depthTest = true;
      let renderOrder = 0;
      let customColor: THREE.Color | null = null;

      if (isIsolatedActive && !isolatedFiles.has(fileName)) {
        if (ownerInfo) {
          customColor = makeVariantColor(ownerInfo.systemColor, ownerInfo.item.id);
        }
        opacity = 0.04;
        transparent = true;
        depthWrite = false;
      } else if (isTarget) {
        colorHex = useQuizSpotlight ? 0xff4f4f : 0xef4444;
        emissiveHex = useQuizSpotlight ? 0x8f1d1d : 0x5c1111;
        renderOrder = useQuizSpotlight ? 12 : 2;
        if (useQuizSpotlight) {
          depthTest = false;
          focusHaloBox.expandByObject(grp);
        }
      } else if (isPieceHighlighted) {
        colorHex = 0xfbbf24;
        emissiveHex = 0x78350f;
        renderOrder = 3;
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
        emissiveHex = useStudySpotlight ? 0x0369a1 : 0x0c4a6e;
        renderOrder = useStudySpotlight ? 12 : 1;
        if (useStudySpotlight) {
          depthTest = false;
          focusHaloBox.expandByObject(grp);
        }
      } else {
        const dGroup = distinctColors ? distinctGroupMap.get(fileName) : undefined;
        if (dGroup) {
          customColor = makeVariantColor(dGroup.hex, fileName);
        } else if (ownerInfo) {
          customColor = makeVariantColor(ownerInfo.systemColor, ownerInfo.item.id);
        }
        const outsideRegion =
          regionFilter !== 'all' &&
          ownerItem?.system === activeSystemId &&
          ownerItem.region !== regionFilter;
        const outsideColorGroup = Boolean(
          distinctColors &&
            highlightedColorGroupId &&
            dGroup?.groupId !== highlightedColorGroupId,
        );
        const insideColorGroup = Boolean(
          distinctColors &&
            highlightedColorGroupId &&
            dGroup?.groupId === highlightedColorGroupId,
        );
        const dimmedByXray = xray && !isTarget && !isSelected && !qStatus;
        if (insideColorGroup) {
          emissiveHex = 0x1e293b;
          renderOrder = 2;
        } else if (isQuizActive || dimmedByXray || outsideRegion || outsideColorGroup) {
          opacity = isQuizActive
            ? useQuizSpotlight
              ? 0.08
              : 0.18
            : outsideColorGroup
              ? 0.1
              : 0.14;
          transparent = true;
          depthWrite = false;
        } else if (modelOpacity < 0.99) {
          opacity = modelOpacity;
          transparent = true;
          depthWrite = modelOpacity > 0.65;
        }
      }

      grp.traverse((child) => {
        if (child instanceof THREE.Mesh) {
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
          mat.depthTest = depthTest;
          mat.needsUpdate = true;
        }
      });
    }

    // Update soft pale radial glow halo around the tiny deep target / selected structure
    const sprite = spotlightSpriteRef.current;
    if (sprite) {
      if ((useQuizSpotlight || useStudySpotlight) && !focusHaloBox.isEmpty()) {
        const ctr = focusHaloBox.getCenter(new THREE.Vector3());
        const sz = focusHaloBox.getSize(new THREE.Vector3());
        const maxDim = Math.max(sz.x, sz.y, sz.z);
        const haloSize = Math.max(maxDim * 2.8, 0.55);
        sprite.position.copy(ctr);
        sprite.scale.set(haloSize, haloSize, 1);
        const smat = sprite.material as THREE.SpriteMaterial;
        if (useQuizSpotlight) {
          smat.color.setHex(0xffedd5);
          smat.opacity = 0.5;
        } else {
          smat.color.setHex(0xbae6fd);
          smat.opacity = 0.3;
        }
        smat.needsUpdate = true;
        sprite.visible = true;
      } else {
        sprite.visible = false;
      }
    }
  }, [
    meshVersion,
    contextVersion,
    loadedSystems,
    visibleSet,
    bonesLevel,
    diaphragmLevel,
    abdominalWallLevel,
    bodySilhouetteLevel,
    showPleura,
    showTeeth,
    deepSpotlight,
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
    isolatedItemId,
    hiddenItemIds,
    highlightedPieceFile,
    distinctColors,
    distinctGroupMap,
    highlightedColorGroupId,
    modelOpacity,
    explodeFactor,
    explodeBySystem,
    autoRotate,
  ]);

  // 4) Smooth camera focus / Look from / Reset
  useEffect(() => {
    if (!focusRequest) return;
    const targetBox = new THREE.Box3();
    const fileSet = focusRequest.files ? new Set(focusRequest.files) : null;

    for (const [fn, grp] of meshGroupsRef.current.entries()) {
      if (!grp.visible) continue;
      if (fileSet && !fileSet.has(fn)) continue;
      targetBox.expandByObject(grp);
    }
    if (targetBox.isEmpty()) {
      for (const grp of meshGroupsRef.current.values()) {
        if (grp.visible) targetBox.expandByObject(grp);
      }
    }
    if (targetBox.isEmpty()) return;
    fitBoxIntoCamera(targetBox, focusRequest.look, mode !== 'study' ? 2.05 : 1.7);
  }, [focusRequest, meshVersion, mode]);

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
        <div className="pointer-events-none absolute left-4 top-12 z-20 rounded-full border border-sky-400/40 bg-slate-950/85 px-3 py-1.5 text-xs font-medium text-sky-200 backdrop-blur">
          Đang nạp shard GLB: {loadProgress.done} / {loadProgress.total}...
        </div>
      )}

      {!loadProgress && contextLoadingLabel && (
        <div className="pointer-events-none absolute left-4 top-12 z-20 rounded-full border border-amber-400/40 bg-slate-950/85 px-3 py-1.5 text-xs font-medium text-amber-200 backdrop-blur">
          {contextLoadingLabel}
        </div>
      )}

      {loadError && (
        <div className="absolute left-4 top-20 z-20 max-w-sm rounded-lg border border-rose-500/40 bg-rose-950/90 px-3 py-2 text-xs text-rose-200">
          {loadError}
        </div>
      )}

      {/* Orientation badge (RASA convention) */}
      <div className="pointer-events-none absolute left-3 top-3 z-10 hidden rounded-full border border-slate-700/70 bg-slate-950/75 px-3 py-1 text-[10.5px] text-slate-300 backdrop-blur sm:block">
        Nam trưởng thành · Trái/phải theo cơ thể
      </div>

      {/* Quick-hide mode indicator */}
      {quickHideMode && (mode === 'study' || currentTargetId === null) && (
        <div className="absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded-full border border-amber-400/80 bg-amber-950/92 px-3 py-1 text-[11px] font-semibold text-amber-200 shadow-lg backdrop-blur">
          <span>Ẩn nhanh: Click cơ quan để ẩn · [H] thoát · [Ctrl+Z] hoàn tác</span>
          {onExitQuickHide && (
            <button
              type="button"
              onClick={onExitQuickHide}
              className="rounded-full bg-amber-400/25 px-2 py-0.5 text-[10px] font-bold text-amber-100 hover:bg-amber-400/40"
            >
              Thoát
            </button>
          )}
        </div>
      )}

      {/* Interactive High-Contrast Color Legend Bar */}
      {distinctColors &&
        legendGroups.length > 1 &&
        (mode === 'study' || currentTargetId === null) && (
          <div className="absolute left-3 top-11 z-10 max-w-[min(520px,calc(100%-64px))] rounded-xl border border-slate-700/80 bg-slate-950/82 p-1.5 text-[10px] backdrop-blur">
            <div className="flex items-center justify-between gap-2 px-1">
              <button
                type="button"
                onClick={() => setLegendExpanded((v) => !v)}
                className="font-bold text-slate-200 hover:text-[#7DD1FF]"
              >
                Bảng màu chi tiết ({legendGroups.length}) {legendExpanded ? '▾' : '▸'}
              </button>
              {highlightedColorGroupId && (
                <button
                  type="button"
                  onClick={() => onSelectColorGroup?.(null)}
                  className="rounded bg-slate-800 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-300 hover:bg-slate-700"
                >
                  Hiện tất cả
                </button>
              )}
            </div>
            {legendExpanded && (
              <div className="mt-1 flex max-h-24 flex-wrap gap-1 overflow-y-auto px-0.5 pb-0.5">
                {legendGroups.map((grp) => {
                  const active = highlightedColorGroupId === grp.groupId;
                  return (
                    <button
                      key={grp.groupId}
                      type="button"
                      onClick={() => {
                        const nextId = active ? null : grp.groupId;
                        onSelectColorGroup?.(nextId);
                        if (nextId) {
                          const box = new THREE.Box3();
                          for (const [fn, g] of meshGroupsRef.current.entries()) {
                            if (g.visible && distinctGroupMap.get(fn)?.groupId === nextId) {
                              box.expandByObject(g);
                            }
                          }
                          if (!box.isEmpty()) fitBoxIntoCamera(box, undefined, 1.8);
                        }
                      }}
                      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-medium transition ${
                        active
                          ? 'border-white bg-slate-800 text-white shadow'
                          : 'border-slate-700/80 bg-slate-900/80 text-slate-200 hover:border-slate-400'
                      }`}
                    >
                      <span
                        className="inline-block h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: grp.hex }}
                      />
                      <span>{grp.labelVi}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

      {/* Empty scene notice when user clicked "Ẩn hết" */}
      {visibleSystemIds.length === 0 && bonesLevel === 0 && diaphragmLevel === 0 && bodySilhouetteLevel === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6 text-center">
          <div className="rounded-xl border border-slate-700/80 bg-slate-950/85 px-4 py-3 text-xs text-slate-300">
            0 mảnh đang hiện — hãy bật một hệ ở tab <strong>Các lớp</strong> hoặc chọn cơ quan ở tab{' '}
            <strong>Tra cứu</strong>.
          </div>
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

      {/* Hover tooltip */}
      {hoverInfo && (
        <div
          className="pointer-events-none absolute z-30 max-w-[290px] rounded-md border border-slate-700 bg-slate-950/94 px-2.5 py-1.5 text-xs text-slate-100 shadow-lg backdrop-blur-sm"
          style={{
            left: Math.min(hoverInfo.x + 14, (containerRef.current?.clientWidth ?? 400) - 260),
            top: Math.max(12, hoverInfo.y - (hoverInfo.detail ? 72 : 32)),
          }}
        >
          <div className="font-semibold text-slate-50">{hoverInfo.label}</div>
          {hoverInfo.detail && (
            <div className="mt-1 text-[10.5px] leading-snug text-slate-300">
              {hoverInfo.detail.length > 180
                ? `${hoverInfo.detail.slice(0, 177)}…`
                : hoverInfo.detail}
            </div>
          )}
          {hoverInfo.source && (
            <div className="mt-1 text-[9.5px] text-slate-400">Nguồn: {hoverInfo.source}</div>
          )}
        </div>
      )}
    </div>
  );
});

export default Viewport3D;
