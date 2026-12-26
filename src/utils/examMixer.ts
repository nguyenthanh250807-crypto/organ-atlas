import type { ExamAttempt, LessonDoc, QuizOptionKey, QuizQuestion } from '../types/moduleHub';

export const OPTION_KEYS: QuizOptionKey[] = ['A', 'B', 'C', 'D'];

export function scoreOnTenScale(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 1000) / 100;
}

export function gradeFromTenScore(score10: number): 'A' | 'B' | 'C' | 'D' | 'F' {
  if (score10 >= 8.5) return 'A';
  if (score10 >= 7.0) return 'B';
  if (score10 >= 5.5) return 'C';
  if (score10 >= 4.0) return 'D';
  return 'F';
}

export function shuffleArray<T>(items: T[], rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export interface ShuffledQuizItem {
  question: QuizQuestion;
  displayOptions: { displayKey: QuizOptionKey; originalKey: QuizOptionKey; text: string }[];
  correctDisplayKey: QuizOptionKey;
}

export function buildShuffledItem(
  q: QuizQuestion,
  shuffleOptions: boolean,
  rng: () => number = Math.random,
): ShuffledQuizItem {
  const origKeys = shuffleOptions ? shuffleArray(OPTION_KEYS, rng) : [...OPTION_KEYS];
  const displayOptions = origKeys.map((origKey, idx) => ({
    displayKey: OPTION_KEYS[idx],
    originalKey: origKey,
    text: q.options[origKey],
  }));
  const found = displayOptions.find((o) => o.originalKey === q.correctKey);
  return {
    question: q,
    displayOptions,
    correctDisplayKey: found ? found.displayKey : 'A',
  };
}

/**
 * Stratified even draw across selected lessons up to `count` questions (e.g. 30 or 60).
 */
export function buildMixedExam(
  allQuestions: QuizQuestion[],
  selectedLessonIds: string[],
  count: number,
  rng: () => number = Math.random,
): ShuffledQuizItem[] {
  const allowed = new Set(selectedLessonIds);
  const byLesson = new Map<string, QuizQuestion[]>();
  for (const q of allQuestions) {
    if (!allowed.has(q.lessonId)) continue;
    const arr = byLesson.get(q.lessonId) ?? [];
    arr.push(q);
    byLesson.set(q.lessonId, arr);
  }

  const queues = Array.from(byLesson.values()).map((qs) => shuffleArray(qs, rng));
  const picked: QuizQuestion[] = [];
  let idx = 0;
  while (picked.length < count) {
    let addedInPass = false;
    for (const qlist of shuffleArray(queues, rng)) {
      if (idx < qlist.length) {
        picked.push(qlist[idx]);
        addedInPass = true;
        if (picked.length >= count) break;
      }
    }
    if (!addedInPass) break;
    idx++;
  }

  return shuffleArray(picked, rng).map((q) => buildShuffledItem(q, true, rng));
}

/**
 * Quick review batch (up to 20 questions), prioritizing 'medium' (application/comparison)
 * before 'easy' (direct recall). No 'hard' difficulty exists.
 */
export function buildQuickTwenty(
  lessonQuestions: QuizQuestion[],
  rng: () => number = Math.random,
): QuizQuestion[] {
  const meds = shuffleArray(
    lessonQuestions.filter((q) => q.difficulty === 'medium'),
    rng,
  );
  const easys = shuffleArray(
    lessonQuestions.filter((q) => q.difficulty === 'easy'),
    rng,
  );
  return [...meds, ...easys].slice(0, 20);
}

export interface WeakLessonRank {
  lessonId: string;
  title: string;
  folderId: string;
  correct: number;
  total: number;
  wrongCount: number;
  accuracy: number;
  score10: number;
}

export function rankWeakLessons(attempts: ExamAttempt[], lessons: LessonDoc[]): WeakLessonRank[] {
  const agg = new Map<string, { correct: number; total: number }>();
  for (const att of attempts) {
    for (const [lid, st] of Object.entries(att.perLessonStats ?? {})) {
      const prev = agg.get(lid) ?? { correct: 0, total: 0 };
      agg.set(lid, { correct: prev.correct + st.correct, total: prev.total + st.total });
    }
  }
  const lessonMap = new Map(lessons.map((l) => [l.id, l]));
  const rows: WeakLessonRank[] = [];
  for (const [lid, st] of agg.entries()) {
    if (st.total <= 0) continue;
    const lesson = lessonMap.get(lid);
    const wrongCount = st.total - st.correct;
    rows.push({
      lessonId: lid,
      title: lesson?.title ?? lid,
      folderId: lesson?.folderId ?? '',
      correct: st.correct,
      total: st.total,
      wrongCount,
      accuracy: Math.round((st.correct / st.total) * 100),
      score10: scoreOnTenScale(st.correct, st.total),
    });
  }
  rows.sort((a, b) => a.accuracy - b.accuracy || b.wrongCount - a.wrongCount);
  return rows;
}
