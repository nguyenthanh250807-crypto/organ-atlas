import type { QuizOptionKey, QuizQuestion } from '../types/moduleHub';

export type RemNoteFilter = 'all' | 'easy' | 'medium' | 'wrong';

const OPTION_KEYS: QuizOptionKey[] = ['A', 'B', 'C', 'D'];

export function filterQuestionsForRemNote(
  questions: QuizQuestion[],
  filter: RemNoteFilter,
  wrongSet: Set<string>,
): QuizQuestion[] {
  if (filter === 'all') return questions;
  if (filter === 'wrong') return questions.filter((q) => wrongSet.has(q.id));
  return questions.filter((q) => q.difficulty === filter);
}

function cleanStem(stem: string): string {
  // Strip any accidental leading numbering (e.g. "Câu 1: " or "1. ")
  const stripped = stem
    .replace(/^(câu\s+\d+[\s:.-]+|\d+[\s.)-]+)/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  return stripped.endsWith('?') ? stripped : `${stripped}?`;
}

function cleanOption(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * Formats questions strictly following /remnote-flashcards output rules:
 * - Correct answer ALWAYS first child bullet
 * - Exact 2-space indentation before child bullets
 * - Zero numbering, zero difficulty headers, zero citation/source markers, zero fluff
 */
export function formatRemNoteBlocks(questions: QuizQuestion[]): string {
  const lines: string[] = [];
  for (const q of questions) {
    const stem = cleanStem(q.question);
    const correctText = cleanOption(q.options[q.correctKey]);
    const distractors = OPTION_KEYS.filter((k) => k !== q.correctKey).map((k) =>
      cleanOption(q.options[k]),
    );
    lines.push(`- ${stem} >>A)`);
    lines.push(`  - ${correctText}`);
    for (const d of distractors) {
      lines.push(`  - ${d}`);
    }
  }
  return lines.join('\n');
}

export function wrapRemNoteMarkdownFence(blocks: string): string {
  return `\`\`\`markdown\n${blocks}\n\`\`\``;
}
