# CONTEXT — 3D Organ Atlas (`organ-atlas`)

## 1. Tech stack & Build
- **UI:** React `^19.0.0`, React DOM `^19.0.0`, Tailwind CSS `^4.0.0` (`@tailwindcss/vite`), `lucide-react` `^0.468.0`
- **3D:** Three.js `^0.170.0` (GLB shards nén Meshopt + quantization via `meshoptimizer` `^1.3.0`, `@gltf-transform/*` `^4.5.1`)
- **Build & Test:** TypeScript `~5.6.2`, Vite `^6.0.0` (`base: process.env.VITE_BASE || '/'`), Vitest `^2.1.8` + `jsdom` `^25.0.1`
- **Scripts:** `npm run dev`, `npm run build` (`tsc -b && vite build`), `npm run test`, `npm run sections:validate`, `npm run models:compress`
- **Deploy:** GitHub Pages (`/organ-atlas/`), giữ nguyên `import.meta.env.BASE_URL` cho mọi đường dẫn asset tĩnh.

## 2. Cây thư mục cốt lõi
```text
src/
├── main.tsx, RootRouter.tsx, App.tsx, index.css
├── components/
│   ├── Viewport3D.tsx, InfoCard.tsx, SectionPanel.tsx, DeepDiveViewerModal.tsx, OrganFocusPanel.tsx
│   ├── QuizFormatBar.tsx, QuizPanelShell.tsx, McqPrompt.tsx, TestPrompt.tsx
│   ├── GuideModal.tsx, Reference3DModal.tsx, ResultsModal.tsx, SourceCreditsModal.tsx
│   └── hub/ (ModuleHubApp, HubDashboard, LessonReader, QuizRunner, MixExamHub, GlobalSearchModal, SourceInfoModal)
├── hooks/useQuizPanelLayout.ts
├── types/ (anatomy.ts, moduleHub.ts, sections.ts)
└── utils/ (anatomyColorMap, atlasUrlState, examMixer, letterSlots, matching, mcq, meshMapping, moduleStorage, remnoteExport, sectionsLoader, sectionStorage, storage, voice) + __tests__/ (12 files / 58 tests)
public/data/ (systems.json, <system>.json ×12, organ_bundles.json, search_index.json, reference_3d_models.json)
public/sections/ (index.json, plates/*.json ×70, images/*.png ×70 — 128 labels, ~17 MB)
public/models/ (GLB shards — không đưa vào context)
scripts/ (build_index.py, build_system_glbs.py, build_context_glbs.py, build_organ_bundles.py, extract_section_plates.py, validate-sections.mjs, compress_glbs.mjs, verify_module_hub.py, ...)
```

## 3. Quy ước code & dữ liệu
- **Naming:** Component/Type `PascalCase`, hook `useCamelCase`, utility/data key `camelCase`, test `<name>.test.ts` trong `src/utils/__tests__/`.
- **Trung thực y khoa:** Không tự bịa mô tả/số liệu; thiếu nguồn giữ nguyên `[Không có thông tin trong tài liệu / Chưa đủ dữ liệu xác thực]`.
- **Git hygiene:** Không commit `.pdf`, `.zip`, `.7z`, `.blend`, `.obj` thô, `scripts/module_sources/`, `scripts/vi_refs/`, `scripts/__pycache__/`, `body_skin.glb`, `task_brief.md`.
- **Tương thích Vite subpath:** Luôn resolve URL bằng `resolveAssetUrl` / `import.meta.env.BASE_URL` (không hardcode `/data/...` hay `/sections/...`).

## 4. Interfaces / Types cốt lõi
- `src/types/anatomy.ts`: `SystemMeta`, `SystemPayload`, `OrganItem`, `StudyMode`, `McqKind`, `QuizDockMode`, `OrganBundle`, `OrganBundleLayerId`, `MuscleTagId`, `FocusRequest`, `ViewportCameraHandle`, `ProgressStore`.
- `src/types/moduleHub.ts`: `ModuleManifest`, `FolderMeta`, `LessonDoc`, `LessonSection`, `LessonBlock`, `QuizDifficulty` (`'easy' | 'medium'`), `QuizQuestion`, `ExamAttempt`, `HubProgressStore`.
- `src/types/sections.ts`: `SectionCategory`, `SectionStudyMode` (`'study' | 'occlusion' | 'editor'`), `NormalizedPoint`, `NormalizedBox`, `SectionLabel`, `SectionPlateSummary`, `SectionIndex`, `SectionPlate`, `OrganPlateMatchResult`, `SectionLabelProgress`, `SectionPlateProgress`, `SectionProgressStore`, `SectionLabelAttemptInput`, `SectionPlateMasterySummary`.

## 5. Tính năng đã hoàn thiện
- **3D Atlas (12 hệ):** 60 GLB shards + 3 context GLBs nén Meshopt; 3 tab trái (`Các lớp | Cơ quan | Tra cứu`), tag nhóm cơ, `Tô màu phân biệt`, `Ẩn nhanh (H)` + `Ctrl+Z`, 14 **Organ Bundles** theo 5 lớp.
- **Luyện tập 3D:** `Study`, `Practice`, `Name It` (ô chữ), `MCQ 2` (tên / chức năng, dock `side/bottom/float`), `localStorage`.
- **Module Hub (4 module):** Tiêu hóa, Hô hấp, Tim mạch, Tiết niệu (25 bài giảng, 375 câu trắc nghiệm Zero-Hint `easy`/`medium`).
- **Cụm 0–3 Hybrid 2D Sections (HOÀN TẤT):** 18 plates / 125 nhãn tiếng Việt (`box: null` chờ gắn trong Editor), `sectionsLoader.ts`, `sectionStorage.ts`, `validate-sections.mjs`, `sections.test.ts` (22 tests PASS), `SectionPanel.tsx` (Study / Hide All Test One / Click-to-Reveal / Editor kéo vẽ + Export JSON / Modal phóng to / nạp ảnh & JSON cục bộ), `DeepDiveViewerModal.tsx` (lazy-load `deepDiveGlb` + VRAM cleanup), `InfoCard.tsx` 3 tab (`Đại thể | Vi thể | Mặt cắt`).
