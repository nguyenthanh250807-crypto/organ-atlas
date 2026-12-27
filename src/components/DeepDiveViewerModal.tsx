// File: src/components/DeepDiveViewerModal.tsx
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {
  AlertCircle,
  Box,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import type { SectionPlate } from '../types/sections';
import { resolveDeepDiveGlbUrl } from '../utils/sectionsLoader';

export interface DeepDiveViewerModalProps {
  plate: SectionPlate | null;
  onClose: () => void;
}

const TEXTURE_KEYS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'emissiveMap',
  'aoMap',
  'alphaMap',
  'bumpMap',
  'displacementMap',
  'lightMap',
  'envMap',
  'specularMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'transmissionMap',
  'thicknessMap',
] as const;

function disposeTextureValue(
  value: unknown,
  disposedTextures: Set<THREE.Texture>,
): void {
  if (value instanceof THREE.Texture) {
    if (!disposedTextures.has(value)) {
      disposedTextures.add(value);
      value.dispose();
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      if (item instanceof THREE.Texture && !disposedTextures.has(item)) {
        disposedTextures.add(item);
        item.dispose();
      }
    }
  }
}

function disposeMaterial(
  material: THREE.Material,
  disposedMaterials: Set<THREE.Material>,
  disposedTextures: Set<THREE.Texture>,
): void {
  if (disposedMaterials.has(material)) {
    return;
  }
  disposedMaterials.add(material);

  const record = material as unknown as Record<string, unknown>;
  for (const key of TEXTURE_KEYS) {
    disposeTextureValue(record[key], disposedTextures);
  }
  for (const value of Object.values(record)) {
    disposeTextureValue(value, disposedTextures);
  }

  material.dispose();
}

function disposeObject3D(root: THREE.Object3D): void {
  const disposedGeometries = new Set<THREE.BufferGeometry>();
  const disposedMaterials = new Set<THREE.Material>();
  const disposedTextures = new Set<THREE.Texture>();

  root.traverse((object) => {
    if (
      object instanceof THREE.Mesh ||
      object instanceof THREE.Line ||
      object instanceof THREE.Points
    ) {
      const geometry: unknown = object.geometry;
      if (
        geometry instanceof THREE.BufferGeometry &&
        !disposedGeometries.has(geometry)
      ) {
        disposedGeometries.add(geometry);
        geometry.dispose();
      }

      const material: unknown = object.material;
      if (Array.isArray(material)) {
        for (const mat of material) {
          if (mat instanceof THREE.Material) {
            disposeMaterial(mat, disposedMaterials, disposedTextures);
          }
        }
      } else if (material instanceof THREE.Material) {
        disposeMaterial(material, disposedMaterials, disposedTextures);
      }
    }
  });
}

export default function DeepDiveViewerModal({
  plate,
  onClose,
}: DeepDiveViewerModalProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const initialCameraPosRef = useRef<THREE.Vector3 | null>(null);
  const initialTargetRef = useRef<THREE.Vector3 | null>(null);
  const autoRotateRef = useRef<boolean>(false);

  const [isLoading, setIsLoading] = useState(true);
  const [loadProgress, setLoadProgress] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [autoRotate, setAutoRotate] = useState(false);
  const [retryToken, setRetryToken] = useState(0);

  const glbUrl = useMemo(
    () => (plate ? resolveDeepDiveGlbUrl(plate) : null),
    [plate],
  );

  // Sync autoRotate toggle to active OrbitControls without recreating WebGL scene
  useEffect(() => {
    autoRotateRef.current = autoRotate;
    if (controlsRef.current) {
      controlsRef.current.autoRotate = autoRotate;
    }
  }, [autoRotate]);

  // Capture Escape key so closing modal does not deselect organ in main 3D Atlas
  useEffect(() => {
    if (!plate) {
      return;
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
    };
  }, [plate, onClose]);

  const handleResetView = useCallback(() => {
    const camera = cameraRef.current;
    const controls = controlsRef.current;
    const initialPos = initialCameraPosRef.current;
    const initialTarget = initialTargetRef.current;
    if (!camera || !controls || !initialPos || !initialTarget) {
      return;
    }
    camera.position.copy(initialPos);
    controls.target.copy(initialTarget);
    controls.update();
  }, []);

  const handleRetry = useCallback(() => {
    setRetryToken((prev) => prev + 1);
  }, []);

  // Initialize Three.js WebGL scene, lazy-load GLB, and perform full VRAM cleanup on unmount
  useEffect(() => {
    if (!plate) {
      return;
    }

    if (!glbUrl) {
      setIsLoading(false);
      setLoadProgress(null);
      setErrorMessage('Tấm mặt cắt này chưa có đường dẫn mô hình 3D cắt sâu hợp lệ.');
      return;
    }

    const container = mountRef.current;
    if (!container) {
      return;
    }

    let cancelled = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let controls: OrbitControls | null = null;
    let resizeObserver: ResizeObserver | null = null;

    setIsLoading(true);
    setLoadProgress(null);
    setErrorMessage(null);
    initialCameraPosRef.current = null;
    initialTargetRef.current = null;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#090e17');

    const initialWidth = Math.max(container.clientWidth, 320);
    const initialHeight = Math.max(container.clientHeight, 240);

    const camera = new THREE.PerspectiveCamera(
      45,
      initialWidth / initialHeight,
      0.01,
      1000,
    );
    camera.position.set(0, 0, 3);
    cameraRef.current = camera;

    const hemiLight = new THREE.HemisphereLight(0xf8fafc, 0x1e293b, 1.35);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 1.4);
    keyLight.position.set(4, 6, 5);
    scene.add(keyLight);

    const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.7);
    fillLight.position.set(-5, 2, -4);
    scene.add(fillLight);

    const rimLight = new THREE.DirectionalLight(0xe2e8f0, 0.55);
    rimLight.position.set(0, -4, 3);
    scene.add(rimLight);

    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
    } catch (error: unknown) {
      const detail =
        error instanceof Error ? error.message : 'Trình duyệt không hỗ trợ WebGL.';
      setIsLoading(false);
      setErrorMessage(`Không thể khởi tạo WebGL để xem mô hình 3D (${detail}).`);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(initialWidth, initialHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;

    const canvas = renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    container.appendChild(canvas);

    const handleContextLost = (event: Event) => {
      event.preventDefault();
      if (!cancelled) {
        setErrorMessage('Ngữ cảnh WebGL bị gián đoạn. Vui lòng thử tải lại.');
      }
    };
    canvas.addEventListener('webglcontextlost', handleContextLost, false);

    controls = new OrbitControls(camera, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = true;
    controls.enableZoom = true;
    controls.autoRotate = autoRotateRef.current;
    controls.autoRotateSpeed = 1.6;
    controlsRef.current = controls;

    const updateSize = () => {
      if (!renderer || !container) {
        return;
      }
      const width = Math.max(container.clientWidth, 1);
      const height = Math.max(container.clientHeight, 1);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };

    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        updateSize();
      });
      resizeObserver.observe(container);
    } else {
      window.addEventListener('resize', updateSize);
    }

    const animate = () => {
      if (cancelled || !renderer || !controls) {
        return;
      }
      rafId = window.requestAnimationFrame(animate);
      controls.update();
      renderer.render(scene, camera);
    };
    rafId = window.requestAnimationFrame(animate);

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    loader.load(
      glbUrl,
      (gltf) => {
        if (cancelled) {
          // Modal closed before GLB finished loading — immediately release GPU/memory
          disposeObject3D(gltf.scene);
          return;
        }

        const modelRoot = gltf.scene;
        scene.add(modelRoot);
        modelRoot.updateMatrixWorld(true);

        // Auto-frame camera using Box3 + Sphere so model always fits viewport
        const boundingBox = new THREE.Box3().setFromObject(modelRoot);
        const boundingSphere = new THREE.Sphere();
        if (boundingBox.isEmpty()) {
          boundingSphere.center.set(0, 0, 0);
          boundingSphere.radius = 1;
        } else {
          boundingBox.getBoundingSphere(boundingSphere);
        }

        const radius = Math.max(boundingSphere.radius, 0.001);
        const center = boundingSphere.center.clone();

        const vFovRad = THREE.MathUtils.degToRad(camera.fov);
        const aspect = Math.max(camera.aspect, 0.1);
        const hFovHalf = Math.atan(Math.tan(vFovRad / 2) * aspect);
        const fitHeightDist = radius / Math.sin(vFovRad / 2);
        const fitWidthDist = radius / Math.sin(hFovHalf);
        const distance = Math.max(fitHeightDist, fitWidthDist) * 1.18;

        camera.near = Math.max(radius / 500, 0.001);
        camera.far = Math.max(distance * 10, radius * 20, 100);
        camera.updateProjectionMatrix();

        const direction = new THREE.Vector3(0.45, 0.25, 1).normalize();
        const initialPos = center.clone().add(direction.multiplyScalar(distance));

        camera.position.copy(initialPos);
        initialCameraPosRef.current = initialPos.clone();
        initialTargetRef.current = center.clone();

        if (controls) {
          controls.target.copy(center);
          controls.minDistance = Math.max(radius * 0.25, 0.01);
          controls.maxDistance = Math.max(distance * 4, radius * 10);
          controls.update();
        }

        setLoadProgress(100);
        setIsLoading(false);
      },
      (event) => {
        if (cancelled) {
          return;
        }
        if (event.lengthComputable && event.total > 0) {
          const pct = Math.min(100, Math.max(0, Math.round((event.loaded / event.total) * 100)));
          setLoadProgress(pct);
        }
      },
      (error: unknown) => {
        if (cancelled) {
          return;
        }
        const message =
          error instanceof Error
            ? error.message
            : 'Không thể tải file mô hình 3D (.glb).';
        setIsLoading(false);
        setErrorMessage(`Lỗi tải mô hình cắt sâu 3D: ${message}`);
      },
    );

    return () => {
      cancelled = true;
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
      }

      if (resizeObserver) {
        resizeObserver.disconnect();
      } else {
        window.removeEventListener('resize', updateSize);
      }

      canvas.removeEventListener('webglcontextlost', handleContextLost, false);

      if (controls) {
        controls.dispose();
      }
      controlsRef.current = null;
      cameraRef.current = null;

      disposeObject3D(scene);
      scene.clear();

      if (renderer) {
        renderer.dispose();
        if (canvas.parentElement === container) {
          container.removeChild(canvas);
        }
      }
    };
  }, [plate, glbUrl, retryToken]);

  if (!plate || typeof document === 'undefined') {
    return null;
  }

  const attributionText =
    plate.attribution ??
    (plate.sourceFile
      ? `${plate.sourceFile}${plate.sourcePage ? ` · tr. ${plate.sourcePage}` : ''}`
      : null);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Mô hình cắt sâu 3D - ${plate.title}`}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-950/90 p-3 backdrop-blur-sm sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div className="flex h-[min(86vh,760px)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-slate-700/90 bg-[#0f1623] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-slate-800 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Box className="h-4 w-4 shrink-0 text-[#7DD1FF]" />
            <div className="min-w-0">
              <h3 className="truncate text-sm font-bold text-slate-100">
                Mô hình cắt sâu 3D · {plate.title}
              </h3>
              <p className="truncate font-mono text-[10px] text-slate-400">
                {plate.plateId}
                {plate.deepDiveGlb ? ` · ${plate.deepDiveGlb}` : ''}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={handleResetView}
              disabled={isLoading || Boolean(errorMessage)}
              title="Đặt lại góc nhìn"
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF] disabled:cursor-not-allowed disabled:opacity-45"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Đặt lại góc nhìn</span>
            </button>

            <button
              type="button"
              onClick={() => setAutoRotate((prev) => !prev)}
              disabled={isLoading || Boolean(errorMessage)}
              aria-pressed={autoRotate}
              title="Bật/tắt tự xoay"
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${
                autoRotate
                  ? 'border-[#7DD1FF]/70 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                  : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-[#7DD1FF]/60 hover:text-[#7DD1FF]'
              }`}
            >
              {autoRotate ? (
                <Pause className="h-3.5 w-3.5" />
              ) : (
                <Play className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">Tự xoay</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng cửa sổ mô hình cắt sâu 3D"
              title="Đóng (Esc)"
              className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-rose-400/60 hover:text-rose-300"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* 3D Viewport */}
        <div className="relative flex-1 overflow-hidden bg-[#090e17]">
          <div ref={mountRef} className="h-full w-full" />

          {isLoading && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/75 px-4 text-center backdrop-blur-[2px]">
              <Loader2 className="h-7 w-7 animate-spin text-[#7DD1FF]" />
              <p className="text-xs font-semibold text-slate-200">
                Đang tải mô hình 3D cắt sâu
                {loadProgress !== null ? ` (${loadProgress}%)` : '...'}
              </p>
              {loadProgress !== null && (
                <div className="h-1.5 w-48 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-[#7DD1FF] transition-[width] duration-150"
                    style={{ width: `${loadProgress}%` }}
                  />
                </div>
              )}
            </div>
          )}

          {errorMessage && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/85 px-6 text-center">
              <AlertCircle className="h-8 w-8 text-rose-400" />
              <p className="max-w-md text-xs text-rose-200">{errorMessage}</p>
              {glbUrl && (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#7DD1FF]/50 bg-[#7DD1FF]/15 px-3 py-1.5 text-xs font-semibold text-[#7DD1FF] transition hover:bg-[#7DD1FF]/25"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Thử tải lại
                </button>
              )}
            </div>
          )}

          {!isLoading && !errorMessage && (
            <div className="pointer-events-none absolute bottom-3 left-3 rounded-md border border-slate-800/90 bg-slate-950/75 px-2.5 py-1 text-[10px] text-slate-300">
              Kéo chuột để xoay · Cuộn để phóng to/thu nhỏ · Chuột phải để dịch chuyển
            </div>
          )}
        </div>

        {/* Footer: Attribution & License */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/60 px-4 py-2 text-[11px] text-slate-300">
          <span className="truncate">
            {attributionText ?? 'Mô hình cắt sâu 3D bổ trợ mặt cắt giải phẫu'}
          </span>
          {plate.license && (
            <span className="shrink-0 rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-400">
              Giấy phép: {plate.license}
            </span>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
