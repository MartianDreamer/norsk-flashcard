const VOCAB_SHEETS = ['noun', 'verb', 'adjective', 'misc'];

const VOCAB_SHEET_HEADERS = {
  noun: ['English', 'Indefinite Singular', 'Definite Singular', 'Indefinite Plural', 'Definite Plural', 'Pronunciation', 'Example'],
  verb: ['English', 'Infinitive', 'Present', 'Past', 'Present Perfect', 'Pronunciation', 'Example'],
  adjective: ['English', 'Base (m/f)', 'Neuter (-t)', 'Plural / Definite (-e)', 'Comparative / Superlative', 'Pronunciation', 'Example'],
  misc: ['English', 'Norwegian', 'Category / Usage', 'Example', 'Pronunciation', 'Note']
};

const ARCHIVE_PREFIX = 'archive_';
const DECK_CACHE_KEY = 'flashcard_deck_v2';
const DECK_CACHE_TTL = 600; // 10 minutes
const VOCAB_SHEETS_INIT_KEY = 'vocab_sheets_initialized_v1';

// A:F are the study-queue columns; G:K hold the FSRS-lite state of each word.
const SUGGESTION_HEADERS = [
  'sheet', 'row', 'bucket', 'overdueRatio', 'avgScore', 'rate',
  'reps', 'difficulty', 'stability', 'lastDttmMs', 'lastScore'
];

const READ_TEXTS_SHEET = 'read_texts';
const READ_TEXTS_HEADERS = [
  'id', 'title', 'text', 'createdAtMs', 'lastVisitedAtMs', 'matchedWords', 'uniqueWords'
];

// Per-occurrence word → card choices made in the Read tab (choiceKey = `${textHash}:${tokenIdx}:${norm}`).
const READ_WORD_CHOICES_SHEET = 'read_word_choices';
const READ_WORD_CHOICES_HEADERS = ['choiceKey', 'cardKey', 'updatedAtMs'];
const READ_WORD_CHOICES_MAX_ROWS = 5000;

const shuffleArray_ = (arr) => {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
};
