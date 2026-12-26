export type QuizDifficulty = 'easy' | 'medium';
export type QuizOptionKey = 'A' | 'B' | 'C' | 'D';

export interface ModuleManifest {
  id: string;
  title: string;
  subtitle: string;
  institution: string;
  theme: 'dark';
  folderCount: number;
  lessonCount: number;
  questionCount: number;
  difficultyPolicy: {
    allowed: QuizDifficulty[];
    removedNote: string;
  };
  sources: {
    lessonId: string;
    folderId: string;
    sourceFile: string;
    pageCount: number;
  }[];
  notes: string[];
}

export interface FolderMeta {
  id: string;
  title: string;
  description: string;
  accent: string;
  order: number;
  lessonIds: string[];
}

export interface LessonTocItem {
  id: string;
  label: string;
}

export type LessonBlock =
  | { type: 'paragraph'; text: string }
  | { type: 'bullets'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'callout'; tone: 'info' | 'warn'; title?: string; text: string };

export interface LessonSection {
  id: string;
  heading: string;
  sourcePage: number;
  blocks: LessonBlock[];
}

export interface LessonDoc {
  id: string;
  moduleId: string;
  folderId: string;
  title: string;
  shortTitle: string;
  sourceFile: string;
  pageCount: number;
  pdfPath: string | null;
  objectives: string[];
  linkedFmaIds: string[];
  toc: LessonTocItem[];
  sections: LessonSection[];
}

export interface QuizQuestion {
  id: string;
  lessonId: string;
  difficulty: QuizDifficulty;
  question: string;
  options: Record<QuizOptionKey, string>;
  correctKey: QuizOptionKey;
  tags: string[];
  explanation: string;
  sourceFile: string;
  sourcePage: number;
  sourceQuote: string;
  targetSectionId?: string;
}

export interface QuizFilePayload {
  lessonId: string;
  sourceFile: string;
  questions: QuizQuestion[];
}

export interface ExamAttempt {
  id: string;
  timestamp: string;
  mode: 'lesson' | 'mix30' | 'mix60' | 'retry';
  title: string;
  lessonIds: string[];
  correct: number;
  total: number;
  score10: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  timeSec: number;
  missedQuestionIds: string[];
  perLessonStats: Record<string, { correct: number; total: number }>;
}

export interface HubProgressStore {
  version: 1;
  updatedAt: string;
  studiedLessonIds: string[];
  wrongQuestionIds: string[];
  attempts: ExamAttempt[];
  fontScale: number;
  customPdfUrls: Record<string, string>;
}

export interface HistologyEmbryologyFact {
  label: string;
  text: string;
  sourceFile: string;
  sourcePage: number;
}

export interface LinkedLessonRef {
  lessonId: string;
  title: string;
}

export interface HistologyEmbryologyEntry {
  histology: HistologyEmbryologyFact[];
  embryology: HistologyEmbryologyFact[];
  linkedLessons: LinkedLessonRef[];
}

export interface HistologyEmbryologyMap {
  moduleId: string;
  items: Record<string, HistologyEmbryologyEntry>;
}
