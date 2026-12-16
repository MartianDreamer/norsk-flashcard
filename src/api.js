import * as study from './study.js';
import * as reading from './reading.js';
import { addWord, saveRate } from './cards.js';
import { SimilarityMatcher, VocabRepository } from './vocabulary.js';
import { SettingsStore } from './settings.js';
import { OpenAIClient } from './openai.js';

export const AppApi = Object.freeze({
  getInitialState: study.getInitialState,
  getFlashcardQueue: study.getQueue,
  logFlashcardBatch: study.logBatch,
  saveWordSpeechRate: saveRate,
  getVocabularyWordsPage: VocabRepository.getWordsPage,
  findSimilarVocabularyWords: SimilarityMatcher.findSimilar,
  addNewVocabularyWord: addWord,
  saveAppSettings: SettingsStore.save,
  generateWordWithOpenAI: OpenAIClient.generateWord,
  getOpenAIApiKeyStatus: OpenAIClient.getApiKeyStatus,
  rotateOpenAIApiKey: OpenAIClient.rotateApiKey,
  getProgressSummary: study.getProgressSummary,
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
