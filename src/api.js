import * as study from './study.js';
import * as reading from './reading.js';
import { addWord, saveRate } from './cards.js';
import { SimilarityMatcher, VocabRepository } from './vocabulary.js';
import { SettingsStore } from './settings.js';
import { GeminiClient } from './gemini.js';
import { getAchievements, summarizeDailyActivity } from './achievements.js';
import { bokmalImperatives } from './imperative.js';

export const AppApi = Object.freeze({
  getInitialState: study.getInitialState,
  getFlashcardQueue: study.getQueue,
  logFlashcardBatch: study.logBatch,
  saveWordSpeechRate: saveRate,
  getVocabularyWordsPage: VocabRepository.getWordsPage,
  findSimilarVocabularyWords: SimilarityMatcher.findSimilar,
  calculateImperative: infinitive => bokmalImperatives(infinitive).join(' / '),
  addNewVocabularyWord: addWord,
  saveAppSettings: SettingsStore.save,
  generateWordWithGemini: GeminiClient.generateWord,
  getGeminiApiKeyStatus: GeminiClient.getApiKeyStatus,
  rotateGeminiApiKey: GeminiClient.rotateApiKey,
  getProgressSummary: study.getProgressSummary,
  getAchievements,
  summarizeDailyActivity,
  archiveProgress: study.archiveProgress,
  restoreProgressArchive: study.restoreProgressArchive,
  deleteProgressArchive: study.deleteProgressArchive,
  lookupParagraphWords: VocabRepository.lookupWords,
  getReadWordChoicesForText: reading.getWordChoicesForText,
  saveReadWordChoice: reading.saveWordChoice,
  listSavedReadTexts: reading.listSavedTexts,
  saveReadText: reading.saveText,
  touchReadTextVisit: reading.touchTextVisit,
  deleteReadText: reading.deleteText
});
