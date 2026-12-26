import { describe, expect, it } from 'vitest';
import {
  filterQuestionsForRemNote,
  formatRemNoteBlocks,
  wrapRemNoteMarkdownFence,
} from '../remnoteExport';
import type { QuizQuestion } from '../../types/moduleHub';

const sampleQuestions: QuizQuestion[] = [
  {
    id: 'q1',
    lessonId: 'gp_b1_ong_th',
    difficulty: 'easy',
    question: 'Câu 1: Động mạch thân tạng xuất phát từ động mạch nào',
    options: {
      A: 'Động mạch chủ ngực',
      B: 'Động mạch chủ bụng',
      C: 'Động mạch thận phải',
      D: 'Động mạch chậu chung',
    },
    correctKey: 'B',
    tags: ['mach-mau'],
    explanation: 'Nguồn giải thích không được xuất ra RemNote.',
    sourceFile: 'SOURCE_SHOULD_NOT_APPEAR.pdf',
    sourcePage: 1,
    sourceQuote: 'Trích dẫn gốc không được xuất ra RemNote.',
  },
  {
    id: 'q2',
    lessonId: 'gp_b1_ong_th',
    difficulty: 'medium',
    question: 'Tuyến Brunner nằm ở lớp nào của thành tá tràng?',
    options: {
      A: 'Lớp biểu mô trụ đơn',
      B: 'Tầng cơ dọc phía ngoài',
      C: 'Lớp đệm và dưới niêm',
      D: 'Tầng thanh mạc ngoài cùng',
    },
    correctKey: 'C',
    tags: ['mo-hoc'],
    explanation: 'Không được xuất.',
    sourceFile: 'SOURCE2.pdf',
    sourcePage: 8,
    sourceQuote: 'Trích dẫn 2 không được xuất.',
  },
];

describe('remnoteExport', () => {
  it('places correct answer first, uses exact 2-space indent, and removes numbering/citations/fluff', () => {
    const out = formatRemNoteBlocks(sampleQuestions);
    const lines = out.split('\n');
    expect(lines).toHaveLength(10);
    expect(lines[0]).toBe('- Động mạch thân tạng xuất phát từ động mạch nào? >>A)');
    expect(lines[1]).toBe('  - Động mạch chủ bụng');
    expect(lines[2]).toBe('  - Động mạch chủ ngực');
    expect(lines[3]).toBe('  - Động mạch thận phải');
    expect(lines[4]).toBe('  - Động mạch chậu chung');

    expect(lines[5]).toBe('- Tuyến Brunner nằm ở lớp nào của thành tá tràng? >>A)');
    expect(lines[6]).toBe('  - Lớp đệm và dưới niêm');

    expect(out).not.toContain('SOURCE_SHOULD_NOT_APPEAR');
    expect(out).not.toContain('Trích dẫn gốc');
    expect(out).not.toContain('Câu 1');
    expect(out).not.toContain('easy');
    expect(out).not.toContain('medium');
  });

  it('filters by easy, medium, and wrong pool', () => {
    const wrong = new Set(['q2']);
    expect(filterQuestionsForRemNote(sampleQuestions, 'all', wrong)).toHaveLength(2);
    expect(filterQuestionsForRemNote(sampleQuestions, 'easy', wrong).map((q) => q.id)).toEqual(['q1']);
    expect(filterQuestionsForRemNote(sampleQuestions, 'medium', wrong).map((q) => q.id)).toEqual(['q2']);
    expect(filterQuestionsForRemNote(sampleQuestions, 'wrong', wrong).map((q) => q.id)).toEqual(['q2']);
  });

  it('wraps inside a single markdown code fence for preview modal', () => {
    const fenced = wrapRemNoteMarkdownFence(formatRemNoteBlocks([sampleQuestions[0]]));
    expect(fenced.startsWith('```markdown\n- ')).toBe(true);
    expect(fenced.endsWith('\n```')).toBe(true);
  });
});
