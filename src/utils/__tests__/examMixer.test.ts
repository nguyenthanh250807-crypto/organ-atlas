import { describe, expect, it } from 'vitest';
import {
  buildMixedExam,
  buildQuickTwenty,
  gradeFromTenScore,
  rankWeakLessons,
  scoreOnTenScale,
} from '../examMixer';
import type { ExamAttempt, LessonDoc, QuizQuestion } from '../../types/moduleHub';

function makeQ(id: string, lessonId: string, difficulty: 'easy' | 'medium'): QuizQuestion {
  return {
    id,
    lessonId,
    difficulty,
    question: `Câu hỏi ${id}?`,
    options: { A: 'Đáp án một', B: 'Đáp án hai', C: 'Đáp án ba', D: 'Đáp án bốn' },
    correctKey: 'B',
    tags: [],
    explanation: 'Giải thích chuẩn.',
    sourceFile: 'file.pdf',
    sourcePage: 1,
    sourceQuote: 'Trích dẫn gốc hợp lệ trên trang một.',
  };
}

describe('examMixer', () => {
  it('computes /10 score and A–F grade thresholds', () => {
    expect(scoreOnTenScale(0, 0)).toBe(0);
    expect(scoreOnTenScale(27, 30)).toBe(9);
    expect(scoreOnTenScale(17, 30)).toBe(5.67);
    expect(gradeFromTenScore(9.0)).toBe('A');
    expect(gradeFromTenScore(8.5)).toBe('A');
    expect(gradeFromTenScore(7.0)).toBe('B');
    expect(gradeFromTenScore(5.5)).toBe('C');
    expect(gradeFromTenScore(4.0)).toBe('D');
    expect(gradeFromTenScore(3.99)).toBe('F');
  });

  it('draws stratified 30 questions across selected lessons and maps shuffled correctKey', () => {
    const all: QuizQuestion[] = [];
    for (const lid of ['L1', 'L2', 'L3']) {
      for (let i = 1; i <= 15; i++) {
        all.push(makeQ(`${lid}_q${i}`, lid, i <= 7 ? 'easy' : 'medium'));
      }
    }
    const exam = buildMixedExam(all, ['L1', 'L2', 'L3'], 30, () => 0.42);
    expect(exam).toHaveLength(30);
    const counts = new Map<string, number>();
    for (const item of exam) {
      counts.set(item.question.lessonId, (counts.get(item.question.lessonId) ?? 0) + 1);
      const correctOpt = item.displayOptions.find((o) => o.displayKey === item.correctDisplayKey);
      expect(correctOpt?.originalKey).toBe('B');
      expect(correctOpt?.text).toBe('Đáp án hai');
    }
    expect(counts.get('L1')).toBe(10);
    expect(counts.get('L2')).toBe(10);
    expect(counts.get('L3')).toBe(10);
  });

  it('prioritizes medium before easy in buildQuickTwenty', () => {
    const qs: QuizQuestion[] = [
      makeQ('e1', 'L1', 'easy'),
      makeQ('e2', 'L1', 'easy'),
      makeQ('m1', 'L1', 'medium'),
      makeQ('m2', 'L1', 'medium'),
    ];
    const quick = buildQuickTwenty(qs, () => 0.5);
    expect(quick.slice(0, 2).every((q) => q.difficulty === 'medium')).toBe(true);
    expect(quick.slice(2, 4).every((q) => q.difficulty === 'easy')).toBe(true);
  });

  it('ranks weakest lessons first from attempts history', () => {
    const attempts: ExamAttempt[] = [
      {
        id: 'a1',
        timestamp: '2026-12-26T00:00:00Z',
        mode: 'mix30',
        title: 'Test',
        lessonIds: ['L1', 'L2'],
        correct: 6,
        total: 10,
        score10: 6,
        grade: 'C',
        timeSec: 120,
        missedQuestionIds: [],
        perLessonStats: {
          L1: { correct: 4, total: 5 },
          L2: { correct: 2, total: 5 },
        },
      },
    ];
    const lessons = [
      { id: 'L1', title: 'Bài 1', folderId: 'f1' },
      { id: 'L2', title: 'Bài 2', folderId: 'f1' },
    ] as LessonDoc[];
    const ranked = rankWeakLessons(attempts, lessons);
    expect(ranked[0].lessonId).toBe('L2');
    expect(ranked[0].accuracy).toBe(40);
    expect(ranked[1].lessonId).toBe('L1');
    expect(ranked[1].accuracy).toBe(80);
  });
});
