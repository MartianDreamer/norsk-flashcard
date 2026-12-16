/**
 * GAS Frontend RPC Entry Points
 *
 * Collects every server function called via `google.script.run` / `callGas`
 * in `ScriptApi.html` into one place. When migrating away from Apps Script,
 * uncomment the imports below and wire `callGas` directly to these handlers.
 */

// import { DeckService, SettingsStore } from './DeckService.js';
// import { VocabRepository, SimilarityMatcher } from './VocabService.js';
// import { ReadService } from './ReadService.js';
// import { ArchiveManager } from './ArchiveService.js';
// import { TtsClient, GeminiClient } from './ExternalService.js';

/* Bootstrap */
function getInitialFlashcardState() {
  return DeckService.getInitialState();
}

/* Study & Deck */
function getFlashcardQueue(limit) {
  return DeckService.getQueue(limit);
}

function logFlashcardBatch(batch, prefetchLimit) {
  return DeckService.logBatch(batch, prefetchLimit);
}

function saveWordSpeechRate(sheetName, rowNum, rate) {
  return DeckService.saveWordSpeechRate(sheetName, rowNum, rate);
}

/* Audio / TTS */
function getNorwegianAudioBase64(text) {
  return TtsClient.getNorwegianAudioBase64(text);
}

/* Vocabulary / Words */
function getVocabularyWordsPage(params) {
  return VocabRepository.getWordsPage(params);
}

function generateWordWithGemini(inputText) {
  return GeminiClient.generateWord(inputText);
}

function findSimilarVocabularyWords(category, values) {
  return SimilarityMatcher.findSimilar(category, values);
}

function addNewVocabularyWord(category, values) {
  return VocabRepository.addWord(category, values);
}

/* Settings & API Keys */
function saveAppSettings(newSettings) {
  return SettingsStore.save(newSettings);
}

function getGeminiApiKeyStatus() {
  return GeminiClient.getApiKeyStatus();
}

function rotateGeminiApiKey(newApiKey) {
  return GeminiClient.rotateApiKey(newApiKey);
}

/* Progress & Archives */
function getProgressSummary() {
  return ArchiveManager.readSummary();
}

function archiveProgress(customLabel) {
  return ArchiveManager.archive(customLabel);
}

function restoreProgressArchive(archiveSheetName, mode) {
  return ArchiveManager.restore(archiveSheetName, mode);
}

function deleteProgressArchive(archiveSheetName) {
  return ArchiveManager.remove(archiveSheetName);
}

/* Read & Saved Texts */
function lookupParagraphWords(textOrWords, maxPhraseLen) {
  return VocabRepository.lookupWords(textOrWords, maxPhraseLen);
}

function getReadWordChoicesForText(textHash) {
  return ReadService.getWordChoicesForText(textHash);
}

function saveReadWordChoice(payload) {
  return ReadService.saveWordChoice(payload);
}

function listSavedReadTexts() {
  return ReadService.listSavedTexts();
}

function saveReadText(payload) {
  return ReadService.saveText(payload);
}

function touchReadTextVisit(payload) {
  return ReadService.touchTextVisit(payload);
}

function deleteReadText(id) {
  return ReadService.deleteText(id);
}
