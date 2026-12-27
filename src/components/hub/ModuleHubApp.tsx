import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Clock,
  Download,
  Info,
  Layers,
  RotateCcw,
  Search,
  Upload,
} from 'lucide-react';
import type { OrganItem, SystemPayload } from '../../types/anatomy';
import type {
  ExamAttempt,
  FolderMeta,
  HubProgressStore,
  LessonDoc,
  ModuleManifest,
  QuizFilePayload,
  QuizQuestion,
} from '../../types/moduleHub';
import {
  appendExamAttempt,
  importCombinedBackupJson,
  loadHubStore,
  setCustomPdfUrl,
  setHubFontScale,
  toggleStudiedLesson,
  triggerDownloadCombinedBackup,
  updateWrongPool,
} from '../../utils/moduleStorage';
import Reference3DModal, { type Reference3DModel } from '../Reference3DModal';
import GlobalSearchModal from './GlobalSearchModal';
import HubDashboard from './HubDashboard';
import LessonReader, { type LessonTab } from './LessonReader';
import MixExamHub from './MixExamHub';
import QuizRunner from './QuizRunner';
import SourceInfoModal from './SourceInfoModal';

const BASE = import.meta.env.BASE_URL;

export interface ModuleRegistryEntry {
  id: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  accent: string;
  systemId: string;
  status: 'complete' | 'anatomy-ready';
}

export interface HubRoute {
  kind: 'hub' | 'folder' | 'lesson' | 'mix' | 'retry';
  moduleId: string;
  folderId?: string;
  lessonId?: string;
  tab?: LessonTab;
  questionId?: string | null;
}

interface ModuleHubAppProps {
  route: HubRoute;
}

export default function ModuleHubApp({ route }: ModuleHubAppProps) {
  const activeModuleId = route.moduleId || 'tieu-hoa';

  const [registry, setRegistry] = useState<ModuleRegistryEntry[]>([]);
  const [manifest, setManifest] = useState<ModuleManifest | null>(null);
  const [folders, setFolders] = useState<FolderMeta[]>([]);
  const [lessons, setLessons] = useState<LessonDoc[]>([]);
  const [questionsByLesson, setQuestionsByLesson] = useState<Record<string, QuizQuestion[]>>({});
  const [systemOrgans, setSystemOrgans] = useState<OrganItem[]>([]);
  const [refModels, setRefModels] = useState<Reference3DModel[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [hubStore, setHubStore] = useState<HubProgressStore>(() => loadHubStore());
  const [searchOpen, setSearchOpen] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);
  const [refModalOpen, setRefModalOpen] = useState(false);
  const [refModalInitId, setRefModalInitId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [highlightSectionId, setHighlightSectionId] = useState<string | null>(null);
  const importRef = useRef<HTMLInputElement | null>(null);

  const notify = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 3200);
  }, []);

  // Load module registry + reference 3D model catalog once
  useEffect(() => {
    Promise.all([
      fetch(`${BASE}data/modules/registry.json`).then((r) =>
        r.ok ? (r.json() as Promise<ModuleRegistryEntry[]>) : [],
      ),
      fetch(`${BASE}data/reference_3d_models.json`).then((r) =>
        r.ok ? (r.json() as Promise<Reference3DModel[]>) : [],
      ),
    ])
      .then(([reg, refs]) => {
        setRegistry(reg);
        setRefModels(refs);
      })
      .catch(() => {});
  }, []);

  const activeRegEntry = useMemo(
    () => registry.find((r) => r.id === activeModuleId),
    [registry, activeModuleId],
  );

  // Load active module manifest, folders, lessons, quizzes, and linked 3D system(s)
  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const [mRes, fRes] = await Promise.all([
          fetch(`${BASE}data/modules/${activeModuleId}/manifest.json`),
          fetch(`${BASE}data/modules/${activeModuleId}/folders.json`),
        ]);
        if (!mRes.ok || !fRes.ok) {
          throw new Error(
            `Không tải được cấu hình module "${activeModuleId}" (HTTP ${mRes.status}/${fRes.status})`,
          );
        }
        const mData = (await mRes.json()) as ModuleManifest;
        const fData = (await fRes.json()) as FolderMeta[];

        // Load primary 3D system(s) + muscular for rich cross-links across heart/vessels/diaphragm/pelvic floor
        const linkedSysIds =
          activeModuleId === 'ho-hap'
            ? ['respiratory', 'muscular']
            : activeModuleId === 'tim-mach'
              ? ['cardiac', 'arterial', 'venous', 'muscular']
              : activeModuleId === 'tiet-nieu'
                ? ['urinary', 'muscular']
                : ['alimentary', 'muscular'];

        const sysPromises = linkedSysIds.map((sid) =>
          fetch(`${BASE}data/${sid}.json`)
            .then((r) => (r.ok ? (r.json() as Promise<SystemPayload>) : null))
            .catch(() => null),
        );

        const lessonPromises = mData.sources.map(async (src) => {
          const [lRes, qRes] = await Promise.all([
            fetch(`${BASE}data/modules/${activeModuleId}/lessons/${src.lessonId}.json`),
            fetch(`${BASE}data/modules/${activeModuleId}/quizzes/${src.lessonId}.json`),
          ]);
          if (!lRes.ok || !qRes.ok) {
            throw new Error(`Thiếu dữ liệu bài ${activeModuleId}/${src.lessonId}`);
          }
          const lesson = (await lRes.json()) as LessonDoc;
          const qPayload = (await qRes.json()) as QuizFilePayload;
          return { lesson, questions: qPayload.questions };
        });

        const [sysPayloads, loaded] = await Promise.all([
          Promise.all(sysPromises),
          Promise.all(lessonPromises),
        ]);
        if (!alive) return;

        const qMap: Record<string, QuizQuestion[]> = {};
        for (const row of loaded) {
          qMap[row.lesson.id] = row.questions;
        }
        const mergedOrgans: OrganItem[] = [];
        const seenIds = new Set<string>();
        for (const sp of sysPayloads) {
          if (!sp) continue;
          for (const it of sp.items) {
            if (!seenIds.has(it.id)) {
              seenIds.add(it.id);
              mergedOrgans.push(it);
            }
          }
        }

        setManifest(mData);
        setFolders(fData.sort((a, b) => a.order - b.order));
        setLessons(loaded.map((r) => r.lesson));
        setQuestionsByLesson(qMap);
        setSystemOrgans(mergedOrgans);
      } catch (err: unknown) {
        if (alive) setError(String(err));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [activeModuleId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const allQuestions = useMemo(
    () => lessons.flatMap((l) => questionsByLesson[l.id] ?? []),
    [lessons, questionsByLesson],
  );
  const organsById = useMemo(
    () => new Map(systemOrgans.map((o) => [o.id, o])),
    [systemOrgans],
  );
  const studiedSet = useMemo(() => new Set(hubStore.studiedLessonIds), [hubStore.studiedLessonIds]);
  const wrongIds = useMemo(() => new Set(hubStore.wrongQuestionIds), [hubStore.wrongQuestionIds]);
  const wrongQuestions = useMemo(
    () => allQuestions.filter((q) => wrongIds.has(q.id)),
    [allQuestions, wrongIds],
  );

  const handleRecordAnswer = useCallback(
    (questionId: string, isCorrect: boolean, removeWhenCorrect: boolean) => {
      setHubStore((prev) => updateWrongPool(prev, questionId, isCorrect, removeWhenCorrect));
      if (isCorrect && removeWhenCorrect) {
        notify('Đã trả lời đúng — gỡ khỏi danh sách Câu sai!');
      }
    },
    [notify],
  );

  const handleSaveAttempt = useCallback((attempt: ExamAttempt) => {
    setHubStore((prev) => appendExamAttempt(prev, attempt));
  }, []);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const merged = importCombinedBackupJson(text, undefined, hubStore);
      setHubStore(merged.hub);
      notify('Đã nhập dữ liệu tiến độ (3D Atlas + 4 Module).');
    } catch (err: unknown) {
      notify(`Lỗi nhập JSON: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const activeLesson =
    route.kind === 'lesson' ? lessons.find((l) => l.id === route.lessonId) : undefined;
  const activeFolder = activeLesson
    ? folders.find((f) => f.id === activeLesson.folderId)
    : undefined;

  const moduleStudiedCount = lessons.filter((l) => studiedSet.has(l.id)).length;
  const defaultSystemId = activeRegEntry?.systemId ?? (
    activeModuleId === 'ho-hap'
      ? 'respiratory'
      : activeModuleId === 'tim-mach'
        ? 'cardiovascular'
        : activeModuleId === 'tiet-nieu'
          ? 'urinary'
          : 'alimentary'
  );

  return (
    <div className="min-h-screen bg-[#0b0f17] text-slate-100">
      {/* Sticky Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#111827]/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-7xl items-center justify-between gap-2 px-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <a
              href={`#/hub/${activeModuleId}`}
              className="shrink-0 text-xs font-black tracking-wide text-slate-100 hover:text-[#7DD1FF] sm:text-sm"
            >
              ORGAN ATLAS · <span className="text-[#7DD1FF]">HUB</span>
            </a>
            <a
              href={`#/atlas?system=${defaultSystemId}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-full border border-sky-400/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-bold text-[#7DD1FF] transition hover:border-[#7DD1FF] hover:bg-sky-500/20"
            >
              <Box className="h-3 w-3" />
              <span className="hidden sm:inline">3D Organ Atlas</span>
              <span className="sm:hidden">3D</span>
            </a>
          </div>

          <div className="flex items-center gap-1.5">
            <a
              href={`#/embryology/${activeModuleId === 'tim-mach' ? 'tim-mach' : 'tieu-hoa'}`}
              className="hidden items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-200 transition hover:bg-amber-500/20 md:inline-flex"
              title="Timeline Phôi thai học (Tiêu hóa & Tim mạch)"
            >
              <Clock className="h-3 w-3" />
              Phôi thai
            </a>

            <button
              type="button"
              onClick={() => {
                setRefModalInitId(null);
                setRefModalOpen(true);
              }}
              className="hidden items-center gap-1 rounded-full border border-purple-400/40 bg-purple-500/10 px-2.5 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-500/20 lg:inline-flex"
              title="Thư viện 9 mô hình 3D chuyên đề (BioDigital & MSD VI)"
            >
              <Layers className="h-3 w-3" />
              3D Chuyên đề
            </button>

            <a
              href={`#/retry/${activeModuleId}`}
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-bold transition ${
                wrongQuestions.length > 0
                  ? 'border-rose-500/60 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25'
                  : 'border-slate-700 bg-[#1E2024] text-slate-400'
              }`}
              title="Làm lại các câu đã trả lời sai"
            >
              <RotateCcw className="h-3 w-3" />
              <span className="hidden sm:inline">Câu sai</span>
              <span className="font-mono">{wrongQuestions.length}</span>
            </a>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-700 bg-[#1E2024] px-2.5 py-1 text-[11px] font-medium text-slate-300 hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
              title="Tìm kiếm toàn cục (Ctrl+K)"
            >
              <Search className="h-3 w-3" />
              <span className="hidden md:inline">Tìm kiếm</span>
              <kbd className="hidden rounded bg-slate-900 px-1 font-mono text-[9px] text-slate-400 md:inline">
                Ctrl+K
              </kbd>
            </button>

            <span className="hidden rounded-full border border-slate-700 bg-[#0b0f17] px-2.5 py-1 font-mono text-[11px] text-emerald-300 sm:inline">
              {moduleStudiedCount}/{lessons.length}
            </span>

            <button
              type="button"
              onClick={() => setSourceOpen(true)}
              className="rounded-full border border-slate-700 bg-[#1E2024] p-1.5 text-slate-300 hover:border-[#7DD1FF] hover:text-[#7DD1FF]"
              title="Nguồn dữ liệu & Quy chuẩn"
              aria-label="Nguồn dữ liệu"
            >
              <Info className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                triggerDownloadCombinedBackup(undefined, hubStore);
                notify('Đã xuất file backup chung (3D Atlas + 4 Module).');
              }}
              className="hidden rounded-full border border-slate-700 bg-[#1E2024] p-1.5 text-slate-300 hover:border-[#7DD1FF] hover:text-[#7DD1FF] sm:inline-flex"
              title="Xuất tiến độ JSON"
              aria-label="Xuất JSON"
            >
              <Download className="h-3.5 w-3.5" />
            </button>
            <input
              ref={importRef}
              type="file"
              accept="application/json"
              className="hidden"
              onChange={handleImportFile}
            />
            <button
              type="button"
              onClick={() => importRef.current?.click()}
              className="hidden rounded-full border border-slate-700 bg-[#1E2024] p-1.5 text-slate-300 hover:border-[#7DD1FF] hover:text-[#7DD1FF] sm:inline-flex"
              title="Nhập tiến độ JSON"
              aria-label="Nhập JSON"
            >
              <Upload className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* 4-Module Switcher Bar */}
        {registry.length > 0 && (
          <div className="border-t border-slate-800/80 bg-[#0b0f17]/90">
            <div className="mx-auto flex max-w-7xl items-center gap-1.5 overflow-x-auto px-3 py-1.5 text-[11px] sm:px-5">
              <span className="shrink-0 pr-1 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                Module:
              </span>
              {registry.map((mod) => {
                const isAct = mod.id === activeModuleId;
                return (
                  <a
                    key={mod.id}
                    href={`#/hub/${mod.id}`}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-0.5 font-semibold transition ${
                      isAct
                        ? 'border-sky-400/70 bg-sky-500/15 text-slate-100'
                        : 'border-slate-800 bg-[#111827] text-slate-400 hover:border-slate-600 hover:text-slate-200'
                    }`}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: mod.accent }}
                    />
                    {mod.shortTitle}
                  </a>
                );
              })}
            </div>
          </div>
        )}
      </header>

      {notice && (
        <div className="pointer-events-none fixed left-1/2 top-24 z-50 -translate-x-1/2 rounded-full border border-sky-400/60 bg-slate-950/95 px-4 py-1.5 text-xs font-semibold text-sky-200 shadow-2xl">
          {notice}
        </div>
      )}

      <main className="mx-auto max-w-7xl px-3 py-5 sm:px-5">
        {loading && (
          <div className="rounded-2xl border border-slate-800 bg-[#111827] p-12 text-center text-sm text-slate-400">
            Đang tải dữ liệu module &ldquo;{activeModuleId}&rdquo;...
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-rose-500/40 bg-rose-950/40 p-6 text-sm text-rose-200">
            {error}
          </div>
        )}

        {!loading && !error && manifest && (
          <>
            {(route.kind === 'hub' || route.kind === 'folder') && (
              <HubDashboard
                moduleId={activeModuleId}
                systemId={defaultSystemId}
                manifest={manifest}
                folders={folders}
                lessons={lessons}
                questionsByLesson={questionsByLesson}
                allQuestions={allQuestions}
                activeFolderId={route.kind === 'folder' ? route.folderId : null}
                studiedSet={studiedSet}
                wrongIds={wrongIds}
                attempts={hubStore.attempts.filter((a) =>
                  a.lessonIds.some((lid) => lessons.some((l) => l.id === lid)),
                )}
                onRecordAnswer={handleRecordAnswer}
                onNotify={notify}
              />
            )}

            {route.kind === 'lesson' && activeLesson && (
              <LessonReader
                moduleId={activeModuleId}
                systemId={defaultSystemId}
                lesson={activeLesson}
                folder={activeFolder}
                questions={questionsByLesson[activeLesson.id] ?? []}
                organsById={organsById}
                refModels={refModels.filter((m) => m.lessonId === activeLesson.id)}
                initialTab={route.tab ?? 'summary'}
                highlightQuestionId={route.questionId}
                highlightSectionId={highlightSectionId}
                isStudied={studiedSet.has(activeLesson.id)}
                fontScale={hubStore.fontScale}
                wrongIds={wrongIds}
                customPdfUrl={hubStore.customPdfUrls[activeLesson.id] ?? ''}
                onToggleStudied={() => {
                  setHubStore((prev) => toggleStudiedLesson(prev, activeLesson.id));
                }}
                onChangeFontScale={(next) => {
                  setHubStore((prev) => setHubFontScale(prev, next));
                }}
                onSavePdfUrl={(url) => {
                  setHubStore((prev) => setCustomPdfUrl(prev, activeLesson.id, url));
                }}
                onOpenRefModel={(modelId) => {
                  setRefModalInitId(modelId);
                  setRefModalOpen(true);
                }}
                onRecordAnswer={handleRecordAnswer}
                onNotify={notify}
              />
            )}

            {route.kind === 'lesson' && !activeLesson && (
              <div className="rounded-2xl border border-slate-800 bg-[#111827] p-10 text-center text-sm text-slate-400">
                Không tìm thấy bài học &ldquo;{route.lessonId}&rdquo;.{' '}
                <a href={`#/hub/${activeModuleId}`} className="text-[#7DD1FF] underline">
                  Quay lại trang chính
                </a>
              </div>
            )}

            {route.kind === 'mix' && (
              <MixExamHub
                moduleId={activeModuleId}
                moduleTitle={manifest.title}
                folders={folders}
                lessons={lessons}
                allQuestions={allQuestions}
                attempts={hubStore.attempts.filter((a) =>
                  a.lessonIds.some((lid) => lessons.some((l) => l.id === lid)),
                )}
                onSaveAttempt={handleSaveAttempt}
                onNotify={notify}
              />
            )}

            {route.kind === 'retry' && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-rose-500/30 bg-[#111827] p-4">
                  <h1 className="text-lg font-extrabold text-slate-100">
                    Làm lại quiz sai — {manifest.title} ({wrongQuestions.length} câu)
                  </h1>
                  <p className="mt-1 text-xs text-slate-400">
                    Mỗi câu trả lời đúng ở chế độ này sẽ tự động được gỡ khỏi danh sách Câu sai.
                  </p>
                </div>
                <QuizRunner
                  questions={wrongQuestions}
                  wrongIds={wrongIds}
                  retryMode
                  onRecordAnswer={handleRecordAnswer}
                  onJumpToSection={(lid, sid) => {
                    setHighlightSectionId(sid ?? null);
                    window.location.hash = `#/lesson/${activeModuleId}/${lid}`;
                  }}
                  onNotify={notify}
                />
              </div>
            )}
          </>
        )}
      </main>

      <GlobalSearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        moduleId={activeModuleId}
        lessons={lessons}
        questions={allQuestions}
        organs={systemOrgans}
      />

      <SourceInfoModal
        open={sourceOpen}
        onClose={() => setSourceOpen(false)}
        manifest={manifest}
      />

      <Reference3DModal
        open={refModalOpen}
        onClose={() => setRefModalOpen(false)}
        initialModelId={refModalInitId}
      />
    </div>
  );
}
