import type { DefaultSchedulerCard } from 'ts-fsrs';

export type Category = 'noun' | 'verb' | 'adjective' | 'misc';
export type Language = 'norsk' | 'english';
export type Score = 1 | 2 | 3 | 4;

export interface Card {
  sheet: Category;
  row: number;
  english: string;
  norsk: string;
  details: { label: string; value: string }[];
  avgScore: number;
  lastScore: number;
  daysSinceVisit: number;
  isOverdue: boolean;
  customRate: number | null;
}

export interface Review {
  sheet: Category;
  row: number;
  score: Score;
  dttmMs: number;
}

export type Settings = {
  autoSpeak: boolean;
  browserTts: boolean;
  swipeEnabled: boolean;
  swipeSound: boolean;
  defaultRate: string;
  cardLimit: string;
  animSpeed: string;
  revealTimer: string;
  norskFrontPercent: string;
  themeMode: string;
  readMaxPhraseLen: string;
  readHoldSpeed: string;
  readLayout: string;
  readFont: string;
  readFontSize: string;
  dailyWordGoal: number;
  dailyReviewGoal: number;
};

export type ReadingFormat = 'plain' | 'markdown';

export interface SavedText {
  id: string;
  text: string;
  format?: 'markdown';
  viewFormat?: ReadingFormat;
  title: string;
  createdAtMs: number;
  lastVisitedAtMs: number;
  matchedWords: number;
  uniqueWords: number;
  readingPosition?: number;
  markdownReadingPosition?: number;
}

export interface ReadingMatch {
  key: string;
  matchSource: Language;
  matchedForm: string;
}

export interface ReadingLookup {
  cards: Record<string, Card>;
  wordMap: Record<string, ReadingMatch[]>;
  language?: Language;
  maxPhraseLen: number;
}

export interface Progress {
  activeReviews: number;
  archives: { sheetName: string; label: string; reviewCount: number }[];
}

export interface VocabularyPage {
  items: Card[];
  extraPages: { items: Card[]; page: number }[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface DailyActivity {
  day: string;
  added: number;
  reviewed: number;
}

export interface AchievementData {
  today: string;
  currentStreak: number;
  longestStreak: number;
  streaks: { start: string; end: string; days: number }[];
  activity: DailyActivity[];
  recentDays: { day: string; completed: boolean }[];
  challenge: {
    added: number;
    reviewed: number;
    dailyWordGoal: number;
    dailyReviewGoal: number;
    completed: boolean;
  };
}

export interface ReviewState {
  version: number;
  reps: number;
  avgScore: number;
  lastScore: number;
  lastDttmMs: number;
  card: FsrsCard | null;
}

// Structured clones retain dates. JSON backups restore them as strings.
type FsrsCard = Omit<DefaultSchedulerCard, 'dueAt' | 'lastReviewAt'> & {
  dueAt: Date | string;
  lastReviewAt: Date | string | null;
};

export interface WordKey {
  sheet: Category;
  row: number;
}

export interface Word extends WordKey {
  values: string[];
  labels?: string[];
  rate: number | null;
  imperative?: string;
  state: ReviewState;
}

export interface Archive {
  sheetName: string;
  label: string;
  entries: (WordKey & { state: ReviewState })[];
}

export interface WordChoice {
  choiceKey: string;
  cardKey: string;
  updatedAtMs: number;
}

export type DailyGoals = Pick<Settings, 'dailyWordGoal' | 'dailyReviewGoal'>;

export interface DailyChallenge extends DailyGoals {
  day: string;
  added: number;
  reviewed: string[];
  completed: boolean;
}
