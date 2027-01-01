import { Injectable } from '@angular/core';
import { defer, type Observable } from 'rxjs';
import { getAchievements } from './achievements.ts';
import { addWord, asCard, deleteWord, listWords, readWord, saveRate, updateWord, type WordDestination } from './cards.ts';
import { GeminiClient, type GeneratedWord } from './gemini.ts';
import * as texts from './reading.ts';
import { SettingsStore } from './settings.ts';
import * as study from './study.ts';
import { SimilarityMatcher, VocabRepository } from './vocabulary.ts';
import type { Card, Category, Language, Progress, ReadingFormat, ReadingLookup, Review, SavedText, Settings, VocabularyPage } from './models.ts';

@Injectable({ providedIn: 'root' })
export class LearningData {
  initial(): Observable<{ settings: Settings; cards: Card[]; progressSummary: Progress }> {
    return defer(() => study.getInitialState());
  }

  saveSettings(patch: Partial<Settings>): Observable<boolean> { return defer(() => SettingsStore.save(patch)); }
  queue(limit: string): Observable<Card[]> { return defer(() => study.getQueue(limit)); }

  review(batch: Review[], prefetchLimit?: string): Observable<{ nextCards: Card[] | null; reviewedCards: Card[] }> {
    return defer(() => study.logBatch(batch, prefetchLimit));
  }

  words(category: Category | 'all', query: string, page: number, pageCount: number): Observable<VocabularyPage> {
    return defer(() => VocabRepository.getWordsPage({ category, query, page, pageCount }));
  }

  duplicates() { return defer(() => VocabRepository.duplicatePairs()); }

  add(category: Category, values: string[], imperative: string): Observable<{ sheet: Category; row: number }> {
    return defer(() => addWord(category, values, { imperative }));
  }

  word(category: Category, row: number) { return defer(() => readWord(category, row)); }
  deleteWord(category: Category, row: number) { return defer(() => deleteWord(category, row)); }
  updateWord(category: Category, row: number, values: string[], imperative?: string, destination?: WordDestination) {
    return defer(() => updateWord(category, row, values, imperative, destination));
  }

  similar(category: Category, values: string[]) { return defer(() => SimilarityMatcher.findSimilar(category, values)); }

  saveRate(card: Card, rate: number | null): Observable<boolean> { return defer(() => saveRate(card.sheet, card.row, rate)); }
  linkCards(): Observable<Card[]> { return defer(async () => (await listWords()).map(word => asCard(word))); }
  lookup(text: string, length: number): Observable<ReadingLookup> { return defer(() => VocabRepository.lookupWords(text, length)); }
  texts(): Observable<SavedText[]> { return defer(() => texts.listSavedTexts()); }
  saveText(item: Pick<SavedText, 'title' | 'text' | 'matchedWords' | 'uniqueWords'> & { id?: string; format?: SavedText['format'] }) {
    return defer(() => texts.saveText(item));
  }

  updateTextProgress(id: string, text: string, matchedWords: number, uniqueWords: number) {
    return defer(() => texts.updateTextProgress(id, text, matchedWords, uniqueWords));
  }
  touchText(item: Pick<SavedText, 'id' | 'text' | 'matchedWords' | 'uniqueWords'>) { return defer(() => texts.touchTextVisit(item)); }
  saveReadingPosition(id: string, text: string, position: number, format: ReadingFormat) {
    return defer(() => texts.saveReadingPosition(id, text, position, format));
  }
  saveTextViewFormat(id: string, text: string, viewFormat: ReadingFormat) {
    return defer(() => texts.saveTextViewFormat(id, text, viewFormat));
  }
  deleteText(id: string) { return defer(() => texts.deleteText(id)); }
  choices(hash: string): Observable<Record<string, string>> { return defer(() => texts.getWordChoicesForText(hash)); }
  unlink(choiceKey: string) { return defer(() => texts.removeWordLink(choiceKey)); }
  choose(choiceKey: string, cardKey: string, removeKeys: string[] = []) { return defer(() => texts.saveWordChoice({ choiceKey, cardKey }, removeKeys)); }

  achievements() { return defer(() => getAchievements()); }
  progress(): Observable<Progress> { return defer(() => study.getProgressSummary()); }
  archive(label: string): Observable<{ cards: Card[]; summary: Progress; archivedCount: number; archiveName: string }> {
    return defer(() => study.archiveProgress(label));
  }

  restoreArchive(name: string, mode: 'merge' | 'replace'): Observable<{ cards: Card[]; summary: Progress; restoredCount: number }> {
    return defer(() => study.restoreProgressArchive(name, mode));
  }

  deleteArchive(name: string): Observable<{ summary: Progress }> { return defer(() => study.deleteProgressArchive(name)); }
  geminiStatus() { return defer(() => GeminiClient.getApiKeyStatus()); }
  rotateGeminiKey(key: string) { return defer(() => GeminiClient.rotateApiKey(key)); }
  generateTextWords(text: string, progress: (part: number, total: number) => void,
    onResults: (words: GeneratedWord[]) => void, onRetry: (seconds: number) => void) {
    return defer(() => GeminiClient.generateTextWords(text, progress, onResults, onRetry));
  }
  generateWord(word: string) { return defer(() => GeminiClient.generateWord(word)); }
  translateWithGemini(text: string, language: Language, signal: AbortSignal) {
    return defer(() => GeminiClient.translate(text, language, signal));
  }
}
