import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { debounceTime, finalize, of, timer, type Subscription } from 'rxjs';
import { AppState, type WordsFilter } from '../../data/app-state.service';
import { wordId } from '../../../backend/cards';
import type { DuplicatePair } from '../../../backend/vocabulary';
import type { Card, VocabularyPage } from '../../../backend/models';
import { AudioPlayer } from '../../shared/audio.service';
import { errorMessage } from '../../shared/errors';
import { AddButton } from '../../shared/add-button/add-button.component';
import { Flashcard } from '../../shared/flashcard/flashcard.component';
import { PageSwipe } from '../../shared/page-swipe';
import { ScrollHint } from '../../shared/scroll-hint/scroll-hint.component';
import { Speaker } from '../../shared/speaker/speaker.component';
import { AddWord } from '../add-word/add-word.component';
import { AddWordSheet } from '../add-word/add-word-sheet.service';
import { StudySession } from '../study/study-session.service';
import { WordEditor } from './word-editor/word-editor.component';
import { CloseButton } from '../../shared/close-button/close-button.component';

@Component({
  styleUrls: [
    '../../shared/card-action.css',
    '../../shared/route-view.css',
    '../../shared/skeleton.css',
    '../../shared/badges.css',
    '../../shared/review-header.css',
    '../../shared/review-overlay.css',
    './words.component.css'
  ],
  selector: 'app-words',
  imports: [AddButton, AddWord, CloseButton, ReactiveFormsModule, Flashcard, PageSwipe, ScrollHint, Speaker, WordEditor],
  templateUrl: './words.component.html',
  host: { id: 'view-words', class: 'app-view', '(document:keydown)': 'shortcut($event)' }
})
export class Words {
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly app = inject(AppState);
  private readonly audio = inject(AudioPlayer);
  private readonly study = inject(StudySession);
  readonly addWord = inject(AddWordSheet);
  readonly category = computed(() => this.app.wordsView().category);
  readonly query = new FormControl(this.app.wordsView().query, { nonNullable: true });
  readonly page = signal<VocabularyPage>({ items: [], extraPages: [], page: 1, pageSize: 20, totalItems: 0, totalPages: 1 });
  readonly loading = signal(true);
  readonly reviewingDuplicates = signal(false);
  readonly duplicates = signal<DuplicatePair[]>([]);
  readonly duplicatesLoading = signal(false);
  private duplicateRequest?: Subscription;
  readonly error = signal('');
  readonly direction = signal(0);
  readonly detail = signal<Card | null>(null);
  readonly closing = signal(false);
  readonly editing = signal<Card | null>(null);
  readonly categories = { noun: 'Noun', verb: 'Verb', adjective: 'Adj', misc: 'Misc' };
  readonly filters: { id: WordsFilter; label: string }[] = [
    { id: 'all', label: 'All' }, { id: 'noun', label: 'Nouns' }, { id: 'verb', label: 'Verbs' },
    { id: 'adjective', label: 'Adj' }, { id: 'misc', label: 'Misc' }
  ];
  readonly skeletons = [44, 61, 48, 65, 52, 69];
  readonly count = computed(() => {
    const page = this.page();
    if (page.totalPages <= 1) return `${page.totalItems} ${page.totalItems === 1 ? 'word' : 'words'}`;
    const start = (page.page - 1) * page.pageSize + 1;
    return `${start}–${start + page.items.length - 1} of ${page.totalItems} words`;
  });
  private request?: Subscription;
  private closeTimer?: Subscription;
  private lastPageChange = 0;
  private pageStreak = 0;
  private readonly cache = new Map<string, VocabularyPage>();
  private readonly list = viewChild<ElementRef<HTMLElement>>('list');
  private readonly flashcard = viewChild(Flashcard);
  private readonly searchBox = viewChild<ElementRef<HTMLInputElement>>('search');
  private editTrigger?: HTMLElement;

  constructor() {
    this.study.wordMoves.pipe(takeUntilDestroyed()).subscribe(({ previousId, card }) => {
      this.detail.update(detail => detail && wordId(detail) === previousId ? card : detail);
    });
    this.query.valueChanges.pipe(debounceTime(280), takeUntilDestroyed()).subscribe(query => {
      if (this.app.wordsView().query !== query) this.search(this.category(), query);
    });
    let lastAdd = this.addWord.added();
    effect(() => {
      this.app.vocabularyRevision();
      const added = this.addWord.added();
      this.cache.clear();
      untracked(() => {
        if (this.reviewingDuplicates()) this.loadDuplicates();
        this.load(added !== lastAdd && added?.tab === 'words' ? 1 : this.app.wordsView().page);
      });
      lastAdd = added;
    });
  }

  toggleDuplicates(): void {
    this.reviewingDuplicates.update(value => !value);
    if (this.reviewingDuplicates()) this.loadDuplicates();
    else this.duplicateRequest?.unsubscribe();
  }

  private loadDuplicates(): void {
    this.duplicateRequest?.unsubscribe();
    this.duplicatesLoading.set(true);
    this.error.set('');
    this.duplicateRequest = this.app.data.duplicates().pipe(
      takeUntilDestroyed(this.destroy), finalize(() => this.duplicatesLoading.set(false))
    ).subscribe({
      next: pairs => this.duplicates.set(pairs),
      error: error => this.error.set(errorMessage(error, 'Could not check for duplicates.'))
    });
  }

  clearSearch(): void {
    this.query.setValue('');
    this.search(this.category(), '');
  }

  clearFilters(): void {
    this.query.setValue('');
    this.search('all', '');
  }

  refresh(): void {
    this.cache.clear();
    this.load(this.app.wordsView().page);
  }

  select(category: WordsFilter): void {
    this.search(category, this.query.value);
  }

  private search(category: WordsFilter, query: string): void {
    this.app.wordsView.set({ category, query, page: 1 });
    this.load(1);
  }

  changePage(direction: number): void {
    const target = this.page().page + direction;
    if (target < 1 || target > this.page().totalPages) return;
    const now = performance.now();
    this.pageStreak = now - this.lastPageChange < 1200 ? Math.min(this.pageStreak + 1, 3) : 0;
    this.lastPageChange = now;
    this.load(target, direction);
  }

  private load(page: number, direction = 0): void {
    this.request?.unsubscribe();
    const { category, query } = this.app.wordsView();
    const key = `${category}|${query.trim().toLowerCase()}|`;
    const cached = this.cache.get(key + page);
    this.error.set('');
    this.direction.set(direction);
    this.loading.set(!cached);
    const result = cached ? of(cached) : this.app.data.words(category, query, page, Math.min(8, 1 + 2 ** this.pageStreak));
    this.request = result.pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.loading.set(false))
    ).subscribe({
      next: result => {
        this.cache.set(key + result.page, result);
        for (const next of result.extraPages) this.cache.set(key + next.page, { ...result, ...next, extraPages: [] });
        while (this.cache.size > 80) {
          const oldest = this.cache.keys().next().value;
          if (oldest) this.cache.delete(oldest);
        }
        this.page.set(result);
        this.app.wordsView.update(view => ({ ...view, page: result.page }));
        this.list()?.nativeElement.scrollTo(0, 0);
        this.app.badge('words', 'saved', 'Synced');
      },
      error: error => {
        this.error.set(errorMessage(error, 'Could not load words.'));
        this.app.badge('words', 'error', 'Load error');
      }
    });
  }

  open(card: Card): void {
    if (this.app.sheet()) return;
    this.closeTimer?.unsubscribe();
    this.closing.set(false);
    this.detail.set(card);
    this.app.setSheet('words', 'word');
  }

  close(): void {
    if (!this.detail() || this.closing()) return;
    this.closing.set(true);
    this.app.setSheet('words', null);
    this.audio.stop();
    this.closeTimer = timer(Math.round(150 * this.app.scale())).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      this.detail.set(null);
      this.closing.set(false);
    });
  }

  edit(card: Card, event: Event): void {
    event.stopPropagation();
    if (this.app.sheet() || this.closing()) return;
    this.audio.stop();
    this.editTrigger = event.currentTarget instanceof HTMLElement ? event.currentTarget : undefined;
    this.editing.set(card);
    this.app.setSheet('words', 'editor');
  }

  delete(card: Card, event: Event): void {
    event.stopPropagation();
    if (this.app.sheet() || this.closing() || !window.confirm(`Delete "${card.norsk}" and its progress?`)) return;
    this.app.data.deleteWord(card.sheet, card.row).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        this.audio.stop();
        this.study.wordDeleted(card);
        this.app.vocabularyRevision.update(n => n + 1);
      },
      error: error => this.error.set(errorMessage(error, 'Could not delete word.'))
    });
  }

  finishEdit(): void {
    this.editing.set(null);
    this.app.setSheet('words', null);
    afterNextRender(() => {
      const target = this.editTrigger?.isConnected ? this.editTrigger : this.searchBox()?.nativeElement;
      target?.focus({ preventScroll: true });
      this.editTrigger = undefined;
    }, { injector: this.injector });
  }

  updateSpeed(rate: number | null): void {
    const card = this.detail();
    if (card) this.detail.set({ ...card, customRate: rate });
    this.cache.clear();
  }

  speak(event: Event, card: Card): void {
    event.stopPropagation();
    this.audio.speak(card.norsk, `${card.sheet}:${card.row}`);
  }

  scoreClass(score: number): string {
    if (score <= 0) return 'word-score-new';
    if (score >= 3.2) return 'word-score-high';
    if (score >= 2.2) return 'word-score-mid';
    return score >= 1.5 ? 'word-score-low' : 'word-score-hard';
  }

  shortcut(event: KeyboardEvent): void {
    if (this.app.tab() !== 'words' || event.defaultPrevented || this.addWord.drafts().words ||
        this.app.sheet() !== 'word' || !this.detail()) return;
    if (event.key === 'Escape') this.close();
    else if (event.key.toLowerCase() === 'r') this.flashcard()?.speak();
    else return;
    event.preventDefault();
  }
}
