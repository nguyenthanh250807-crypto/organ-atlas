import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  Flame,
  Keyboard,
  Lightbulb,
  Loader2,
  RotateCcw,
  Shuffle,
  SkipForward,
  Trophy,
  XCircle,
  ZoomIn,
} from 'lucide-react';
import type {
  SectionAtlasGroup,
  SectionIndex,
  SectionLabel,
  SectionPlate,
  SectionPlateSummary,
} from '../../types/sections';
import {
  SECTION_ATLAS_GROUPS,
  resolvePlateAtlasGroup,
} from '../../utils/sectionGroups';
import {
  isLabelTestable,
  loadSectionIndex,
  loadSectionPlate,
  resolvePlateImageUrl,
} from '../../utils/sectionsLoader';
import { recordSectionLabelAttempt } from '../../utils/sectionStorage';
import { evaluateSlotProgress } from '../../utils/letterSlots';
import { normalizeAnswer } from '../../utils/matching';

export interface Mixed2DNameItSessionProps {
  initialGroup?: SectionAtlasGroup | 'all';
  initialCount?: number | 'all';
}

type QuizFormat = 'nameit' | 'mcq';

interface QueueEntry {
  plateId: string;
  plateTitle: string;
  localOnly: boolean;
  atlasGroup: SectionAtlasGroup;
  labelId: string;
  label: SectionLabel;
  /** Used to pick fast distractors without reloading unrelated plates */
  siblingLabels: string[];
}

interface McqOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

const SESSION_SIZES: ReadonlyArray<{ value: number | 'all'; label: string }> = [
  { value: 15, label: '15 câu' },
  { value: 30, label: '30 câu' },
  { value: 50, label: '50 câu' },
  { value: 'all', label: 'Tất cả' },
];

function stripNumberPrefix(raw: string): string {
  const trimmed = raw.trim();
  const clean = trimmed.replace(/^\d+[.)]\s+/, '').trim();
  return clean || trimmed;
}

function buildTargetAndAccepted(label: SectionLabel): {
  displayTarget: string;
  acceptedNormalized: string[];
} {
  const rawText = label.text.trim();
  const baseText = stripNumberPrefix(rawText);
  const withoutParens = baseText
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const displayTarget = withoutParens || baseText;

  const set = new Set<string>();
  const add = (val?: string) => {
    if (!val) return;
    const n = normalizeAnswer(val);
    if (n) set.add(n);
  };
  add(rawText);
  add(baseText);
  add(withoutParens);

  for (const m of baseText.matchAll(/\(([^)]+)\)/g)) {
    if (!m[1]) continue;
    add(m[1]);
    for (const part of m[1].split(/[;/,]/)) {
      add(part);
    }
  }
  if (Array.isArray(label.synonyms)) {
    for (const s of label.synonyms) add(s);
  }
  return { displayTarget, acceptedNormalized: Array.from(set) };
}

function shuffle<T>(arr: readonly T[]): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function Mixed2DNameItSession({
  initialGroup = 'all',
  initialCount = 30,
}: Mixed2DNameItSessionProps) {
  const [sectionIndex, setSectionIndex] = useState<SectionIndex | null>(null);
  const [indexError, setIndexError] = useState<string | null>(null);
  const [loadedPlates, setLoadedPlates] = useState<Record<string, SectionPlate>>({});
  const [loadingPool, setLoadingPool] = useState<boolean>(false);

  const [selectedGroup, setSelectedGroup] = useState<SectionAtlasGroup | 'all'>(initialGroup);
  const [sessionSize, setSessionSize] = useState<number | 'all'>(initialCount);
  const [format, setFormat] = useState<QuizFormat>('nameit');
  const [autoFocusTarget, setAutoFocusTarget] = useState<boolean>(true);
  const [hideLabels, setHideLabels] = useState<boolean>(true);
  const [showAllPins, setShowAllPins] = useState<boolean>(false);
  const [hintsOn, setHintsOn] = useState<boolean>(true);

  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [results, setResults] = useState<Record<string, boolean>>({});
  const [missedEntries, setMissedEntries] = useState<QueueEntry[]>([]);
  const [streak, setStreak] = useState<number>(0);
  const [bestStreak, setBestStreak] = useState<number>(0);
  const [elapsedSec, setElapsedSec] = useState<number>(0);
  const [finished, setFinished] = useState<boolean>(false);

  // Per-question input state
  const [typedInput, setTypedInput] = useState<string>('');
  const [nameItFeedback, setNameItFeedback] = useState<{ kind: 'correct' | 'skipped'; text: string } | null>(null);
  const [mcqPickedId, setMcqPickedId] = useState<string | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const advanceRef = useRef<number | null>(null);

  // Load section index once
  useEffect(() => {
    let cancelled = false;
    loadSectionIndex()
      .then((idx) => {
        if (!cancelled) setSectionIndex(idx);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setIndexError(err instanceof Error ? err.message : 'Không tải được dữ liệu Atlas 2D.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // All ready summaries (boxed or pinned)
  const readySummaries = useMemo<SectionPlateSummary[]>(() => {
    if (!sectionIndex) return [];
    return sectionIndex.plates.filter(
      (p) => (p.boxedCount ?? 0) > 0 || (p.pinnedCount ?? 0) > 0,
    );
  }, [sectionIndex]);

  const groupReadyCounts = useMemo(() => {
    const counts = new Map<SectionAtlasGroup, { plates: number; labels: number }>();
    for (const s of readySummaries) {
      const g = resolvePlateAtlasGroup(s);
      const prev = counts.get(g) ?? { plates: 0, labels: 0 };
      counts.set(g, {
        plates: prev.plates + 1,
        labels: prev.labels + Math.max(s.boxedCount ?? 0, s.pinnedCount ?? 0),
      });
    }
    return counts;
  }, [readySummaries]);

  const totalReadyLabels = useMemo(
    () => readySummaries.reduce((acc, s) => acc + Math.max(s.boxedCount ?? 0, s.pinnedCount ?? 0), 0),
    [readySummaries],
  );

  // Build shuffled mixed session across ready plates matching selectedGroup
  const startNewSession = useCallback(
    async (
      group: SectionAtlasGroup | 'all',
      size: number | 'all',
      customEntries?: QueueEntry[],
    ) => {
      if (advanceRef.current !== null) {
        window.clearTimeout(advanceRef.current);
        advanceRef.current = null;
      }
      setTypedInput('');
      setNameItFeedback(null);
      setMcqPickedId(null);
      setResults({});
      setMissedEntries([]);
      setStreak(0);
      setElapsedSec(0);
      setCurrentIndex(0);
      setFinished(false);

      if (customEntries && customEntries.length > 0) {
        setQueue(shuffle(customEntries));
        return;
      }

      const poolSummaries =
        group === 'all'
          ? readySummaries
          : readySummaries.filter((s) => resolvePlateAtlasGroup(s) === group);
      if (poolSummaries.length === 0) {
        setQueue([]);
        return;
      }

      setLoadingPool(true);
      try {
        // Shuffle plates first; only load as many plates as needed to quickly fill the requested count!
        const shuffledPlates = shuffle(poolSummaries);
        const collected: QueueEntry[] = [];
        const newCache: Record<string, SectionPlate> = { ...loadedPlates };
        const neededTarget = size === 'all' ? Number.POSITIVE_INFINITY : size;

        // Load plates in small parallel batches until we have >= neededTarget * 1.4 questions (for good variety) or all loaded
        const batchSize = size === 'all' ? 12 : 8;
        for (let i = 0; i < shuffledPlates.length; i += batchSize) {
          const slice = shuffledPlates.slice(i, i + batchSize);
          const loaded = await Promise.all(
            slice.map(async (summary) => {
              if (newCache[summary.plateId]) return newCache[summary.plateId];
              const p = await loadSectionPlate(summary);
              newCache[summary.plateId] = p;
              return p;
            }),
          );
          for (const plate of loaded) {
            const testable = plate.labels.filter(isLabelTestable);
            const allCleanNames = testable.map((l) => stripNumberPrefix(l.text));
            const grp = resolvePlateAtlasGroup(plate);
            for (const lbl of testable) {
              collected.push({
                plateId: plate.plateId,
                plateTitle: plate.title,
                localOnly: Boolean(plate.localOnly),
                atlasGroup: grp,
                labelId: lbl.id,
                label: lbl,
                siblingLabels: allCleanNames,
              });
            }
          }
          if (size !== 'all' && collected.length >= Math.max(neededTarget * 2, 60)) {
            break;
          }
        }

        setLoadedPlates(newCache);
        const mixed = shuffle(collected);
        setQueue(size === 'all' ? mixed : mixed.slice(0, size));
      } finally {
        setLoadingPool(false);
      }
    },
    [readySummaries, loadedPlates],
  );

  // Auto-start session once index is ready
  const didAutoStartRef = useRef(false);
  useEffect(() => {
    if (!didAutoStartRef.current && readySummaries.length > 0) {
      didAutoStartRef.current = true;
      void startNewSession(selectedGroup, sessionSize);
    }
  }, [readySummaries, selectedGroup, sessionSize, startNewSession]);

  // Elapsed timer
  useEffect(() => {
    if (finished || queue.length === 0 || loadingPool) return;
    timerRef.current = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => {
      if (timerRef.current !== null) window.clearInterval(timerRef.current);
    };
  }, [finished, queue.length, loadingPool]);

  const currentEntry = queue[currentIndex] ?? null;
  const currentPlate = currentEntry ? loadedPlates[currentEntry.plateId] ?? null : null;

  // Ensure current & next plates are loaded lazily (e.g. if retrying missed items)
  useEffect(() => {
    const toFetch = [queue[currentIndex], queue[currentIndex + 1]].filter(
      (item): item is QueueEntry => Boolean(item && !loadedPlates[item.plateId]),
    );
    if (toFetch.length === 0) return;
    let cancelled = false;
    Promise.all(
      toFetch.map((item) =>
        loadSectionPlate({ plateId: item.plateId, localOnly: item.localOnly }).then((p) => ({
          id: item.plateId,
          plate: p,
        })),
      ),
    ).then((rows) => {
      if (cancelled) return;
      setLoadedPlates((prev) => {
        const next = { ...prev };
        for (const r of rows) next[r.id] = r.plate;
        return next;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [queue, currentIndex, loadedPlates]);

  // Auto-focus hidden input whenever question or format changes
  useEffect(() => {
    if (format === 'nameit' && currentEntry && !finished && !loadingPool) {
      const id = window.setTimeout(() => inputRef.current?.focus(), 20);
      return () => window.clearTimeout(id);
    }
  }, [format, currentEntry, finished, loadingPool]);

  const targetInfo = useMemo(
    () => (currentEntry ? buildTargetAndAccepted(currentEntry.label) : null),
    [currentEntry],
  );
  const slotProgress = useMemo(
    () => (targetInfo ? evaluateSlotProgress(typedInput, targetInfo.displayTarget) : null),
    [targetInfo, typedInput],
  );

  // Build 4-option MCQ choices for current question
  const mcqOptions = useMemo<McqOption[]>(() => {
    if (!currentEntry || format !== 'mcq') return [];
    const correctClean = stripNumberPrefix(currentEntry.label.text);
    const correctNorm = normalizeAnswer(correctClean);
    const used = new Set<string>([correctNorm]);
    const pool = new Set<string>(currentEntry.siblingLabels);
    for (const q of queue) {
      if (q.atlasGroup === currentEntry.atlasGroup) {
        pool.add(stripNumberPrefix(q.label.text));
      }
    }
    const distractors: string[] = [];
    for (const candidate of shuffle(Array.from(pool))) {
      if (distractors.length >= 3) break;
      const n = normalizeAnswer(candidate);
      if (!n || used.has(n)) continue;
      used.add(n);
      distractors.push(candidate);
    }
    const items: McqOption[] = [
      { id: 'correct', text: correctClean, isCorrect: true },
      ...distractors.map((t, i) => ({ id: `d_${i}`, text: t, isCorrect: false })),
    ];
    return shuffle(items);
  }, [currentEntry, format, queue]);

  const advanceNext = useCallback(() => {
    if (advanceRef.current !== null) {
      window.clearTimeout(advanceRef.current);
      advanceRef.current = null;
    }
    setTypedInput('');
    setNameItFeedback(null);
    setMcqPickedId(null);
    if (currentIndex + 1 >= queue.length) {
      setFinished(true);
    } else {
      setCurrentIndex((prev) => prev + 1);
    }
  }, [currentIndex, queue.length]);

  const recordResult = useCallback(
    (entry: QueueEntry, isCorrect: boolean) => {
      const key = `${entry.plateId}::${entry.labelId}`;
      recordSectionLabelAttempt(entry.plateId, entry.labelId, isCorrect);
      setResults((prev) => ({ ...prev, [key]: isCorrect }));
      if (isCorrect) {
        setStreak((s) => {
          const next = s + 1;
          setBestStreak((b) => Math.max(b, next));
          return next;
        });
      } else {
        setStreak(0);
        setMissedEntries((prev) =>
          prev.some((m) => m.plateId === entry.plateId && m.labelId === entry.labelId)
            ? prev
            : [...prev, entry],
        );
      }
    },
    [],
  );

  const handleInputChange = useCallback(
    (val: string) => {
      if (!currentEntry || !targetInfo) return;
      if (nameItFeedback?.kind === 'correct' || nameItFeedback?.kind === 'skipped') return;
      setTypedInput(val);

      const prog = evaluateSlotProgress(val, targetInfo.displayTarget);
      const norm = normalizeAnswer(val);
      const ok = prog.isAllCorrect || (norm.length > 0 && targetInfo.acceptedNormalized.includes(norm));
      if (ok) {
        recordResult(currentEntry, true);
        setNameItFeedback({ kind: 'correct', text: `Chính xác: ${stripNumberPrefix(currentEntry.label.text)}` });
        if (advanceRef.current !== null) window.clearTimeout(advanceRef.current);
        advanceRef.current = window.setTimeout(advanceNext, 480);
      }
    },
    [currentEntry, targetInfo, nameItFeedback, recordResult, advanceNext],
  );

  const handleSkip = useCallback(() => {
    if (!currentEntry) return;
    if (nameItFeedback?.kind === 'skipped') {
      advanceNext();
      return;
    }
    if (nameItFeedback?.kind === 'correct') return;
    recordResult(currentEntry, false);
    setNameItFeedback({ kind: 'skipped', text: `Đáp án: ${stripNumberPrefix(currentEntry.label.text)}` });
  }, [currentEntry, nameItFeedback, recordResult, advanceNext]);

  const handlePickMcq = useCallback(
    (opt: McqOption) => {
      if (!currentEntry || mcqPickedId !== null) return;
      setMcqPickedId(opt.id);
      recordResult(currentEntry, opt.isCorrect);
      if (opt.isCorrect) {
        if (advanceRef.current !== null) window.clearTimeout(advanceRef.current);
        advanceRef.current = window.setTimeout(advanceNext, 520);
      }
    },
    [currentEntry, mcqPickedId, recordResult, advanceNext],
  );

  // Global type-anywhere keyboard (exact 3D Name It muscle memory!)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isOtherEditable =
        target &&
        target.dataset?.mixed2dInput !== 'true' &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      if (isOtherEditable) return;

      if (format === 'nameit') {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !finished) {
          e.preventDefault();
          if (nameItFeedback?.kind !== 'correct' && nameItFeedback?.kind !== 'skipped') {
            setTypedInput('');
            inputRef.current?.focus();
          }
          return;
        }
        if (e.key === 'Enter' && !finished) {
          e.preventDefault();
          if (nameItFeedback?.kind === 'skipped') advanceNext();
          else if (nameItFeedback?.kind !== 'correct') handleSkip();
          return;
        }
        if (
          !finished &&
          currentEntry &&
          !e.ctrlKey &&
          !e.metaKey &&
          !e.altKey &&
          e.key.length === 1 &&
          e.key !== ' '
        ) {
          inputRef.current?.focus();
        }
      } else if (format === 'mcq' && !finished) {
        if ((e.key === 'Enter' || e.key === ' ') && mcqPickedId !== null) {
          e.preventDefault();
          advanceNext();
          return;
        }
        if (mcqPickedId === null && mcqOptions.length === 4) {
          const map: Record<string, number> = { '1': 0, '2': 1, '3': 2, '4': 3, a: 0, b: 1, c: 2, d: 3 };
          const idx = map[e.key.toLowerCase()];
          if (idx !== undefined && mcqOptions[idx]) {
            e.preventDefault();
            handlePickMcq(mcqOptions[idx]);
          }
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [format, finished, currentEntry, nameItFeedback, mcqPickedId, mcqOptions, advanceNext, handleSkip, handlePickMcq]);

  // Compute zoom origin centered straight on active box/pin
  const focusOrigin = useMemo<{ x: number; y: number } | null>(() => {
    if (!autoFocusTarget || !currentEntry || finished) return null;
    if (currentEntry.label.pin) {
      return { x: currentEntry.label.pin.x, y: currentEntry.label.pin.y };
    }
    if (currentEntry.label.box) {
      const b = currentEntry.label.box;
      return { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    }
    return null;
  }, [autoFocusTarget, currentEntry, finished]);

  const correctCount = useMemo(
    () => Object.values(results).filter(Boolean).length,
    [results],
  );
  const answeredCount = useMemo(() => Object.keys(results).length, [results]);
  const pct = queue.length > 0 ? Math.min(100, Math.round((answeredCount / queue.length) * 100)) : 0;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#0b0f17] text-slate-100">
      {/* Top Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623] px-3 py-2">
        <div className="flex items-center gap-2">
          <a
            href="#/atlas-2d"
            className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-[#0b0f17] px-2.5 py-1 text-xs font-medium text-slate-200 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Atlas 2D
          </a>
          <a
            href="#/atlas?system=alimentary"
            className="hidden items-center gap-1 rounded-lg border border-slate-800 bg-[#0b0f17] px-2.5 py-1 text-xs text-slate-400 hover:text-slate-100 sm:inline-flex"
          >
            3D Atlas
          </a>
          <div className="ml-1 flex items-center gap-1.5">
            <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-[10px] font-bold tracking-wider text-emerald-300">
              BỔ SUNG 2D
            </span>
            <span className="hidden text-xs font-semibold text-slate-200 md:inline">
              Luyện Name It liên tục ({totalReadyLabels} câu / {readySummaries.length} ảnh)
            </span>
          </div>
        </div>

        {/* Size + Shuffle */}
        <div className="flex flex-wrap items-center gap-1.5">
          {SESSION_SIZES.map((sz) => (
            <button
              key={String(sz.value)}
              type="button"
              onClick={() => {
                setSessionSize(sz.value);
                void startNewSession(selectedGroup, sz.value);
              }}
              className={`rounded-md border px-2 py-1 text-[11px] font-medium transition ${
                sessionSize === sz.value
                  ? 'border-[#7DD1FF] bg-[#7DD1FF]/15 text-[#7DD1FF]'
                  : 'border-slate-700 bg-[#0b0f17] text-slate-400 hover:text-slate-200'
              }`}
            >
              {sz.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void startNewSession(selectedGroup, sessionSize)}
            className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0b0f17] px-2 py-1 text-[11px] font-medium text-slate-200 hover:border-[#7DD1FF]"
            title="Trộn lượt mới"
          >
            <Shuffle className="h-3 w-3" />
            Trộn lại
          </button>
        </div>
      </header>

      {/* Group filter strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-slate-800/80 bg-[#0d131f] px-3 py-1.5">
        <button
          type="button"
          onClick={() => {
            setSelectedGroup('all');
            void startNewSession('all', sessionSize);
          }}
          className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
            selectedGroup === 'all'
              ? 'border-[#7DD1FF] bg-[#7DD1FF] text-slate-950'
              : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-500'
          }`}
        >
          Tất cả ({totalReadyLabels})
        </button>
        {SECTION_ATLAS_GROUPS.map((g) => {
          const cnt = groupReadyCounts.get(g.id);
          if (!cnt || cnt.labels === 0) return null;
          const active = selectedGroup === g.id;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setSelectedGroup(g.id);
                void startNewSession(g.id, sessionSize);
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                active
                  ? 'border-[#7DD1FF] bg-[#7DD1FF]/20 text-[#7DD1FF]'
                  : 'border-slate-700 bg-[#0b0f17] text-slate-300 hover:border-slate-500'
              }`}
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: g.accent }} />
              {g.shortLabel} ({cnt.labels})
            </button>
          );
        })}
      </div>

      {/* Main Split Stage + Panel */}
      {indexError ? (
        <div className="flex flex-1 items-center justify-center p-6 text-sm text-rose-300">
          {indexError}
        </div>
      ) : loadingPool ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-slate-400">
          <Loader2 className="h-7 w-7 animate-spin text-[#7DD1FF]" />
          <p className="text-sm">Đang trộn bộ câu hỏi 2D…</p>
        </div>
      ) : finished ? (
        <div className="flex flex-1 items-center justify-center p-6">
          <div className="w-full max-w-md space-y-4 rounded-2xl border border-slate-700 bg-[#0f1623] p-6 text-center shadow-2xl">
            <Trophy className="mx-auto h-10 w-10 text-amber-400" />
            <h2 className="text-xl font-bold text-slate-100">Hoàn thành lượt Bổ sung 2D!</h2>
            <div className="grid grid-cols-3 gap-2 text-xs">
              <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5">
                <div className="text-slate-400">Đúng</div>
                <div className="mt-0.5 text-lg font-bold text-emerald-400">
                  {correctCount}/{queue.length}
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5">
                <div className="text-slate-400">Tỉ lệ</div>
                <div className="mt-0.5 text-lg font-bold text-[#7DD1FF]">
                  {queue.length > 0 ? Math.round((correctCount / queue.length) * 100) : 0}%
                </div>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0b0f17] p-2.5">
                <div className="text-slate-400">Thời gian</div>
                <div className="mt-0.5 font-mono text-lg font-bold text-slate-200">
                  {formatTimer(elapsedSec)}
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-400">
              Streak cao nhất: <strong className="text-amber-300">{bestStreak}</strong>
            </p>
            <div className="flex flex-col gap-2 sm:flex-row">
              {missedEntries.length > 0 && (
                <button
                  type="button"
                  onClick={() => void startNewSession(selectedGroup, sessionSize, missedEntries)}
                  className="flex-1 rounded-xl bg-amber-400 px-3 py-2 text-xs font-bold text-slate-950 hover:bg-amber-300"
                >
                  Ôn lại câu sai ({missedEntries.length})
                </button>
              )}
              <button
                type="button"
                onClick={() => void startNewSession(selectedGroup, sessionSize)}
                className="flex-1 rounded-xl bg-[#7DD1FF] px-3 py-2 text-xs font-bold text-slate-950 hover:bg-sky-300"
              >
                Lượt mới (trộn ngẫu nhiên)
              </button>
            </div>
          </div>
        </div>
      ) : !currentEntry || !currentPlate ? (
        <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
          Chưa có câu hỏi sẵn sàng cho nhóm này.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* LEFT: 2D Image Stage */}
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0f1623]/90 px-3 py-1.5">
              <div className="min-w-0">
                <div className="truncate text-xs font-semibold text-slate-100">
                  {currentPlate.title}
                </div>
                <div className="truncate text-[10px] text-slate-400">
                  {currentPlate.attribution ?? currentPlate.sourceFile ?? currentPlate.plateId}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setAutoFocusTarget((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                    autoFocusTarget
                      ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                  }`}
                >
                  <ZoomIn className="h-3 w-3" />
                  Tự soi: {autoFocusTarget ? 'BẬT' : 'TẮT'}
                </button>
                <button
                  type="button"
                  onClick={() => setHideLabels((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                    hideLabels
                      ? 'border-[#7DD1FF]/50 bg-[#7DD1FF]/15 text-[#7DD1FF]'
                      : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                  }`}
                >
                  {hideLabels ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  Che nhãn: {hideLabels ? 'BẬT' : 'TẮT'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAllPins((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium ${
                    showAllPins
                      ? 'border-rose-400/50 bg-rose-500/15 text-rose-200'
                      : 'border-slate-700 bg-[#0b0f17] text-slate-300'
                  }`}
                >
                  <Crosshair className="h-3 w-3" />
                  Ghim phụ: {showAllPins ? 'BẬT' : 'TẮT'}
                </button>
                <a
                  href={`#/atlas-2d/${encodeURIComponent(currentPlate.plateId)}`}
                  className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-[#0b0f17] px-2 py-1 text-[11px] text-slate-300 hover:border-[#7DD1FF]/50 hover:text-[#7DD1FF]"
                >
                  Mở ảnh
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            <div
              onClick={() => {
                if (format === 'nameit') inputRef.current?.focus();
              }}
              className={`relative flex min-h-0 flex-1 items-center justify-center bg-[#0b0f17] p-2 ${
                focusOrigin ? 'overflow-hidden' : 'overflow-auto'
              }`}
            >
              <div
                className="relative inline-block leading-none transition-transform duration-300 ease-out will-change-transform"
                style={
                  focusOrigin
                    ? {
                        transformOrigin: `${Math.round(focusOrigin.x * 1000) / 10}% ${Math.round(focusOrigin.y * 1000) / 10}%`,
                        transform: 'scale(1.65)',
                      }
                    : undefined
                }
              >
                <img
                  src={resolvePlateImageUrl(currentPlate)}
                  alt={currentPlate.title}
                  draggable={false}
                  className="block h-auto w-auto max-h-[calc(100vh-185px)] max-w-full rounded-lg object-contain select-none"
                />

                {/* Solid opaque cover boxes */}
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="pointer-events-none absolute inset-0 h-full w-full"
                >
                  {currentPlate.labels.map((lbl) => {
                    if (!lbl.box) return null;
                    const isActive = lbl.id === currentEntry.labelId;
                    const isRevealed =
                      isActive &&
                      (nameItFeedback?.kind === 'correct' ||
                        nameItFeedback?.kind === 'skipped' ||
                        mcqPickedId !== null);
                    const covered = hideLabels && !isRevealed;
                    return (
                      <g key={lbl.id}>
                        <rect
                          x={lbl.box.x * 100}
                          y={lbl.box.y * 100}
                          width={lbl.box.w * 100}
                          height={lbl.box.h * 100}
                          rx={0.4}
                          ry={0.4}
                          fill={covered ? '#111827' : isActive ? (nameItFeedback?.kind === 'correct' ? '#22c55e' : '#ef4444') : 'transparent'}
                          fillOpacity={covered ? 1 : isActive ? 0.2 : 0}
                          stroke={isActive ? (nameItFeedback?.kind === 'correct' ? '#22c55e' : '#ef4444') : covered ? '#334155' : 'transparent'}
                          strokeWidth={isActive ? 2.6 : 1.0}
                          vectorEffect="non-scaling-stroke"
                        />
                        {isActive && !isRevealed && (
                          <rect
                            x={lbl.box.x * 100}
                            y={lbl.box.y * 100}
                            width={lbl.box.w * 100}
                            height={lbl.box.h * 100}
                            rx={0.4}
                            ry={0.4}
                            fill="none"
                            stroke="#ef4444"
                            strokeWidth={3.4}
                            vectorEffect="non-scaling-stroke"
                            className="animate-pulse"
                          />
                        )}
                      </g>
                    );
                  })}
                </svg>

                {/* Crisp circular red pins */}
                <div className="pointer-events-none absolute inset-0">
                  {currentPlate.labels.map((lbl) => {
                    if (!lbl.pin) return null;
                    const isActive = lbl.id === currentEntry.labelId;
                    if (!isActive && !showAllPins) return null;
                    const isCorrectDone = isActive && nameItFeedback?.kind === 'correct';
                    return (
                      <span
                        key={`p_${lbl.id}`}
                        className={`absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ${
                          isCorrectDone
                            ? 'bg-emerald-500'
                            : isActive
                              ? 'animate-ping bg-red-500'
                              : 'bg-slate-200/80'
                        }`}
                        style={{ left: `${lbl.pin.x * 100}%`, top: `${lbl.pin.y * 100}%` }}
                      />
                    );
                  })}
                  {currentEntry.label.pin && (
                    <span
                      className={`absolute h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow ${
                        nameItFeedback?.kind === 'correct' ? 'bg-emerald-500' : 'bg-red-500'
                      }`}
                      style={{
                        left: `${currentEntry.label.pin.x * 100}%`,
                        top: `${currentEntry.label.pin.y * 100}%`,
                      }}
                    />
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* RIGHT: 3D-style Name It / MCQ Panel */}
          <aside className="flex w-full shrink-0 flex-col gap-3 border-t border-slate-800 bg-[#0f1623] p-3 lg:w-[390px] lg:border-l lg:border-t-0">
            {/* Format Switch */}
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-[#0b0f17] p-1">
              <button
                type="button"
                onClick={() => setFormat('nameit')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  format === 'nameit' ? 'bg-[#7DD1FF] text-slate-950' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                Name It (Ô chữ)
              </button>
              <button
                type="button"
                onClick={() => setFormat('mcq')}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  format === 'mcq' ? 'bg-[#7DD1FF] text-slate-950' : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                MCQ 2 · Tên
              </button>
            </div>

            {/* Stats row */}
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>
                <strong className="text-slate-100">{Math.min(currentIndex + 1, queue.length)}</strong> / {queue.length}
                {' · '}
                Đúng <strong className="text-emerald-400">{correctCount}</strong>
              </span>
              <span className="inline-flex items-center gap-2 font-mono">
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Flame className="h-3.5 w-3.5" />
                  {streak}
                </span>
                <span>{formatTimer(elapsedSec)}</span>
              </span>
            </div>

            <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
              <div className="h-full bg-[#7DD1FF] transition-all" style={{ width: `${pct}%` }} />
            </div>

            {format === 'nameit' && targetInfo && slotProgress ? (
              <div className="space-y-2.5 rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span className="font-bold tracking-wider text-red-400">NAME IT · 2D</span>
                  <span className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setHintsOn((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        hintsOn ? 'bg-sky-500/20 text-[#7DD1FF]' : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      <Lightbulb className="h-3 w-3" />
                      Gợi ý: {hintsOn ? 'BẬT' : 'TẮT'}
                    </button>
                    <span className="font-mono text-[#7DD1FF]">
                      {slotProgress.wordCount} từ · {slotProgress.totalLetters} chữ
                    </span>
                  </span>
                </div>

                <div
                  onClick={() => inputRef.current?.focus()}
                  className="relative min-h-[72px] cursor-text rounded-lg border border-[#3A404D] bg-[#14171D] px-3 py-3 focus-within:border-[#7DD1FF]/70"
                >
                  <input
                    ref={inputRef}
                    data-mixed2d-input="true"
                    type="text"
                    value={typedInput}
                    disabled={nameItFeedback?.kind === 'correct'}
                    onChange={(e) => handleInputChange(e.target.value)}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                    maxLength={Math.max(slotProgress.totalLetters + 32, 80)}
                    aria-label="Nhập tên chi tiết giải phẫu"
                    className="absolute inset-0 h-full w-full cursor-text opacity-0"
                  />

                  <div className="pointer-events-none flex flex-wrap items-center justify-center gap-x-4 gap-y-2 py-1">
                    {slotProgress.words.map((word, wi) => (
                      <div key={wi} className="flex items-center gap-1">
                        {word.chars.map((slot, ci) => {
                          if (nameItFeedback?.kind === 'correct') {
                            return (
                              <span
                                key={ci}
                                className="flex h-8 w-5 items-center justify-center border-b-2 border-emerald-400 font-mono text-base font-bold text-emerald-400 drop-shadow-[0_0_8px_rgba(52,211,153,0.45)]"
                              >
                                {slot.targetChar}
                              </span>
                            );
                          }
                          const hasTyped = slot.typedChar !== null;
                          const ghost = !hasTyped && hintsOn && slot.isWordStart;
                          return (
                            <span
                              key={ci}
                              className={`flex h-8 w-5 items-center justify-center border-b-2 font-mono text-base font-semibold ${
                                slot.isActive
                                  ? 'border-l-2 border-l-[#7DD1FF] border-b-[#7DD1FF] bg-[#7DD1FF]/10 text-slate-100'
                                  : hasTyped
                                    ? 'border-b-[#7DD1FF] text-slate-100'
                                    : 'border-b-slate-500/80'
                              } ${ghost ? 'text-slate-400/75' : ''}`}
                            >
                              {hasTyped ? slot.typedChar : ghost ? slot.targetChar : '\u00A0'}
                            </span>
                          );
                        })}
                      </div>
                    ))}
                  </div>

                  <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span className="inline-flex min-w-0 items-center gap-1">
                      <Keyboard className="h-3 w-3 shrink-0" />
                      <span className="truncate">
                        {typedInput
                          ? `Đang gõ: "${typedInput.length > 26 ? `${typedInput.slice(0, 26)}…` : typedInput}"`
                          : 'Gõ trực tiếp không cần dấu…'}
                      </span>
                    </span>
                    <span
                      className={`shrink-0 font-mono ${
                        slotProgress.filledCount >= slotProgress.totalLetters &&
                        !slotProgress.isAllCorrect &&
                        !nameItFeedback
                          ? 'font-semibold text-rose-400'
                          : ''
                      }`}
                    >
                      {slotProgress.filledCount}/{slotProgress.totalLetters}
                    </span>
                  </div>
                </div>

                {!nameItFeedback &&
                  slotProgress.filledCount >= slotProgress.totalLetters &&
                  !slotProgress.isAllCorrect && (
                    <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                      Chưa khớp đáp án — thử sửa lại hoặc bấm <strong>Bỏ qua (Enter)</strong>.
                    </div>
                  )}

                {nameItFeedback && (
                  <div
                    className={`rounded-lg border px-2.5 py-2 text-xs font-medium ${
                      nameItFeedback.kind === 'correct'
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                        : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                    }`}
                  >
                    {nameItFeedback.text}
                  </div>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={nameItFeedback?.kind === 'correct' || nameItFeedback?.kind === 'skipped'}
                    onClick={() => {
                      setTypedInput('');
                      inputRef.current?.focus();
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-900 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Gõ lại (Ctrl+A)
                  </button>
                  <button
                    type="button"
                    disabled={nameItFeedback?.kind === 'correct'}
                    onClick={handleSkip}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/10 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 disabled:opacity-40"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                    {nameItFeedback?.kind === 'skipped' ? 'Câu tiếp theo →' : 'Bỏ qua (Enter)'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 rounded-xl border border-slate-800 bg-[#0b0f17] p-3">
                <div className="text-xs font-medium text-slate-200">
                  Cấu trúc đang tô đỏ / gắn ghim trên ảnh là gì?
                </div>
                <div className="space-y-1.5">
                  {mcqOptions.map((opt, idx) => {
                    const answered = mcqPickedId !== null;
                    const picked = mcqPickedId === opt.id;
                    let cls =
                      'border-slate-700 bg-[#0f1623] text-slate-100 hover:border-[#7DD1FF]/60';
                    if (answered) {
                      if (opt.isCorrect) cls = 'border-emerald-500 bg-emerald-500/15 text-emerald-100';
                      else if (picked) cls = 'border-amber-500 bg-amber-500/15 text-amber-100';
                      else cls = 'border-slate-800/70 bg-[#0f1623]/60 text-slate-500';
                    }
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={answered}
                        onClick={() => handlePickMcq(opt)}
                        className={`flex w-full items-start gap-2 rounded-xl border px-3 py-2 text-left text-xs transition ${cls}`}
                      >
                        <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border border-current/30 font-mono text-[11px] font-bold">
                          {['A', 'B', 'C', 'D'][idx]}
                        </span>
                        <span className="flex-1">{opt.text}</span>
                        {answered && opt.isCorrect && <Check className="h-4 w-4 shrink-0 text-emerald-400" />}
                        {answered && picked && !opt.isCorrect && <XCircle className="h-4 w-4 shrink-0 text-amber-400" />}
                      </button>
                    );
                  })}
                </div>
                {mcqPickedId !== null && (
                  <button
                    type="button"
                    onClick={advanceNext}
                    className="mt-1 w-full rounded-lg bg-[#7DD1FF] py-2 text-xs font-bold text-slate-950 hover:bg-sky-300"
                  >
                    Câu tiếp theo →
                  </button>
                )}
              </div>
            )}

            <div className="mt-auto rounded-xl border border-slate-800/80 bg-[#0b0f17] px-3 py-2 text-[11px] text-slate-400">
              Nguồn: <span className="text-slate-300">{currentEntry.label.source ?? currentPlate.attribution ?? currentPlate.sourceFile ?? 'Atlas 2D'}</span>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
