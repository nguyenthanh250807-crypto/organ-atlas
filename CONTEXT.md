# CONTEXT — 3D Organ Atlas (`organ-atlas`)

## 1. Tech stack & Build
- **UI:** React `^19.0.0`, React DOM `^19.0.0`, Tailwind CSS `^4.0.0` (`@tailwindcss/vite`), `lucide-react` `^0.468.0`
- **3D:** Three.js `^0.170.0` (GLB shards nén Meshopt + quantization via `meshoptimizer` `^1.3.0`, `@gltf-transform/*` `^4.5.1`)
- **Build & Test:** TypeScript `~5.6.2`, Vite `^6.0.0` (`base: process.env.VITE_BASE || '/'`), Vitest `^2.1.8` + `jsdom` `^25.0.1`
- **Scripts:** `npm run dev`, `npm run build` (`tsc -b && vite build`), `npm run test`, `npm run sections:validate`, `npm run models:compress`
- **Deploy:** GitHub Pages (`/organ-atlas/`), giữ nguyên `import.meta.env.BASE_URL` / `resolveAssetUrl` cho mọi asset tĩnh.

## 2. Cây thư mục cốt lõi
```text
src/
├── main.tsx, RootRouter.tsx, App.tsx, index.css
├── data/embryologyTimeline.ts
├── components/
│   ├── Viewport3D.tsx, InfoCard.tsx, SectionPanel.tsx, DeepDiveViewerModal.tsx, OrganFocusPanel.tsx
│   ├── QuizFormatBar.tsx, QuizPanelShell.tsx, McqPrompt.tsx, TestPrompt.tsx
│   ├── GuideModal.tsx, Reference3DModal.tsx, ResultsModal.tsx, SourceCreditsModal.tsx
│   ├── atlas2d/ (PlateNameItWorkspace.tsx, Atlas2DApp.tsx)
│   └── hub/ (ModuleHubApp, HubDashboard, LessonReader, QuizRunner, MixExamHub, GlobalSearchModal, SourceInfoModal, EmbryologyTimeline)
├── hooks/useQuizPanelLayout.ts
├── types/ (anatomy.ts, moduleHub.ts, sections.ts)
└── utils/ (anatomyColorMap, atlasUrlState, examMixer, letterSlots, matching, mcq, meshMapping, moduleStorage, remnoteExport, sectionGroups, sectionsLoader, sectionStorage, storage, voice) + __tests__/ (13 files / 63 tests)
public/data/ (systems.json, <system>.json ×12, supplemental_organs.json, organ_bundles.json, search_index.json, reference_3d_models.json)
public/sections/ (index.json, plates/*.json ×199, images/*.{png,jpg} ×199 — 223 labels, 41.41 MB, 8 nhóm atlasGroup)
public/models/ (60 system GLB shards + context_skeleton, context_diaphragm, abdominal_wall, supplemental_organs, body_silhouette)
scripts/ (build_index.py, build_system_glbs.py, build_context_glbs.py, build_body_silhouette.py, build_supplemental_glbs.py, extract_section_plates.py, extract_netter_and_slideshare.py, enrich_sections_index.mjs, validate-sections.mjs, compress_glbs.mjs, verify_module_hub.py)
```

## 3. Quy ước code & dữ liệu
- **Naming:** Component/Type `PascalCase`, hook `useCamelCase`, utility/data key `camelCase`, test `<name>.test.ts` trong `src/utils/__tests__/`.
- **Trung thực y khoa:** Không tự bịa mô tả/số liệu/tọa độ `box`/`pin`; thiếu nguồn giữ nguyên `[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]`.
- **Git hygiene:** Không commit `.pdf`, `.zip`, `.7z`, `.blend`, `.obj` thô, `Startup.glb`, `scripts/module_sources/`, `scripts/vi_refs/`, `scripts/__pycache__/`, `task_brief.md`, `public/sections/local/`.
- **Tương thích Vite subpath:** Luôn resolve URL bằng `resolveAssetUrl` / `import.meta.env.BASE_URL` (không hardcode `/data/...` hay `/sections/...`).
- **Phân tách 2D ↔ 3D:** Route `#/atlas-2d` không nạp Three.js; tiến độ 2D lưu riêng `organ-atlas:section-progress:v1`, không trộn với `organ-atlas:progress:v1`.

## 4. Interfaces / Types cốt lõi
- `src/types/anatomy.ts`: `QuizDockMode` (`'side' | 'bottom' | 'float'`), `LayerLevel` (`0 | 1 | 2`), `OrganItem`, `SystemPayload`.
- `src/types/sections.ts`: `SectionCategory`, `SectionAtlasGroup` (`'gi_organs' | 'glands_hepatobiliary' | 'vascular' | 'oral_pharynx_peritoneum' | 'histology' | 'embryology' | 'radiology' | 'other_systems'`), `SectionStudyMode`, `NormalizedPoint`, `NormalizedBox`, `SectionLabel` (có thêm `pin?`, `core?`, `hint?`, `sourceGroup?`), `SectionPlateSummary` (có thêm `atlasGroup?`, `sourceFile?`, `labelCount?`, `boxedCount?`, `pinnedCount?`), `SectionIndex`, `SectionPlate`, `SectionLabelAttemptInput`, `SectionPlateMasterySummary`, `SectionProgressStore`.
- `src/utils/sectionGroups.ts`: `SECTION_ATLAS_GROUPS`, `SECTION_ATLAS_GROUP_MAP`, `resolvePlateAtlasGroup`, `getAtlasGroupMeta`.
- `src/utils/sectionsLoader.ts`: `resolveAssetUrl`, `resolvePlateImageUrl`, `loadSectionIndex`, `loadSectionPlate`, `clampNormalizedBox`, `normalizeBoxFromPoints`, `isValidNormalizedBox`, `clampNormalizedPoint`, `isValidNormalizedPoint`, `isLabelTestable`.
- `src/utils/sectionStorage.ts`: `SECTION_PROGRESS_STORAGE_KEY`, `loadSectionProgress`, `saveSectionProgress`, `getPlateProgress`, `recordSectionLabelAttempt`, `recordSectionSessionResult`, `getPlateMasterySummary`, `resetPlateProgress`.

## 5. Tính năng đã hoàn thiện
- **3D Atlas (12 hệ):** 60 GLB shards nén Meshopt, `body_silhouette.glb` (Fresnel rim glow 628 KB, click-through), `supplemental_organs.glb` (Z-Anatomy 39 KB), `Soi sâu` (`deepSpotlight`), `Tô màu phân biệt`, `Ẩn nhanh (H)`, `Bao phổi mờ`, `Hiện Răng`, 14 Organ Bundles.
- **Module Hub (4 module):** Tiêu hóa, Hô hấp, Tim mạch, Tiết niệu + **Embryology Timeline** (`#/embryology/tieu-hoa`, `#/embryology/tim-mach`).
- **Atlas 2D & Name It (HOÀN TẤT Đợt 0–3):** Route độc lập `#/atlas-2d` & `#/atlas-2d/<plateId>` (lazy-load, **0 Three.js / 0 `.glb`**), **199 plates (`41.41 MB`) / 223 nhãn** chia **8 nhóm** (`87` cũ + `83` Netter tiếng Việt tiêu hóa + `29` slide ảnh/vi thể SlideShare), `PlateNameItWorkspace.tsx` (hộp che đặc `100%`, ghim đỏ `pin`, `Điền tên` ô chữ, `MCQ 2` có `Ghi giải thích`, `Editor` box+pin+Export JSON, dockable `QuizPanelShell`), `Atlas2DApp.tsx` (lazy thumbnail `IntersectionObserver`, lọc/tìm kiếm không dấu, nạp ảnh/JSON cục bộ), `SectionPanel.tsx` có link `Atlas 2D →`, `74/74` tests PASS.
