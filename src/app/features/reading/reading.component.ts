import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize, firstValueFrom, forkJoin, fromEvent, map, merge, of, switchMap, timer, type Subscription } from 'rxjs';
import { defaultTitle } from '../../../backend/reading.ts';
import { wordId } from '../../../backend/cards';
import { firstMarkdownHeading } from '../../../backend/markdown.ts';
import { AppState } from '../../data/app-state.service';
import { ReviewQueue } from '../../data/review-queue.service';
import type { Card, Language, ReadingLookup, SavedText, Score } from '../../../backend/models';
import { AddWord } from '../add-word/add-word.component';
import { AddWordSheet } from '../add-word/add-word-sheet.service';
import { AudioPlayer } from '../../shared/audio.service';
import { errorMessage } from '../../shared/errors';
import { RatingLabelPipe } from '../../shared/rating-label.pipe';
import { StatusMessages, type StatusMessage } from '../../shared/status-message.service';
import { CloseButton } from '../../shared/close-button/close-button.component';
import { ScrollHint } from '../../shared/scroll-hint/scroll-hint.component';
import { AddButton } from '../../shared/add-button/add-button.component';
import { Flashcard } from '../../shared/flashcard/flashcard.component';
import { emptyLookup, findOccurrences, type Occurrence, ratings, sentenceAt, spansSentences } from '../../../backend/passage';
import { PassageText, type PassageSelection } from './passage-text/passage-text.component';
import { ReadingContent, type ReadingPassage, usesMarkdown } from './reading-content.service';
import { ReadingPages } from './reading-pages';
import { TextEditor } from './text-editor/text-editor.component';
import { translateText, translationLanguages } from './translate-text';
import { WordActions, type WordAction } from './word-actions/word-actions.component';
import { AiReview } from './ai-review/ai-review.component';
import { WordEditor } from '../words/word-editor/word-editor.component';
import { StudySession } from '../study/study-session.service';

@Component({
  styleUrls: [
    '../../shared/card-action.css',
    '../../shared/route-view.css',
    '../../shared/badges.css',
    '../../shared/review-header.css',
    '../../shared/review-overlay.css',
    './read-chip.css',
    './reading.component.css'
  ],
  selector: 'app-reading',
  providers: [StatusMessages],
  imports: [AddButton, AddWord, CloseButton, Flashcard, PassageText, ReadingPages, ScrollHint, TextEditor, WordActions, WordEditor, RatingLabelPipe, AiReview],
  templateUrl: './reading.component.html',
  host: { id: 'view-read', class: 'app-view', '(document:keydown)': 'shortcut($event)',
    '(document:click)': 'dismissFormatChoices($event)', '(window:resize)': 'pageChanged()' }
})
export class Reading {
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  readonly app = inject(AppState);
  private readonly reviews = inject(ReviewQueue);
  private readonly study = inject(StudySession);
  private readonly addWord = inject(AddWordSheet);
  private readonly audio = inject(AudioPlayer);
  private readonly readingContent = inject(ReadingContent);
  readonly items = signal<SavedText[]>([]);
  readonly active = signal<SavedText | null>(null);
  readonly markdownView = computed(() => {
    const item = this.active();
    return !!item && usesMarkdown(item);
  });
  readonly formatOpen = signal(false);
  readonly content = computed(() => this.readingContent.parse(this.active()?.text ?? '', this.markdownView()));
  readonly markdownHasTitle = computed(() => this.markdownView() && firstMarkdownHeading(this.active()?.text ?? '')?.depth === 1);
  readonly loading = signal(true);
  readonly loaded = signal(false);
  readonly lookingUp = signal(false);
  readonly lookup = signal<ReadingLookup>(emptyLookup);
  readonly choices = signal<Record<string, string>>({});
  readonly selection = signal<PassageSelection | null>(null);
  readonly passage = computed(() => {
    const { text, hash } = this.content();
    return findOccurrences(text, this.lookup(), this.choices(), hash);
  });
  readonly holdDelay = computed(() => ({ fast: 150, normal: 200, slow: 300 })[this.app.settings().readHoldSpeed] ?? 200);
  readonly paginated = computed(() => this.app.settings().readLayout === 'paginated');
  readonly maxPhrase = computed(() => Number(this.app.settings().readMaxPhraseLen));
  readonly norwegian = computed(() => this.lookup().language !== 'english');
  readonly editing = signal<{ item?: SavedText } | null>(null);
  readonly aiReview = signal<SavedText | null>(null);
  readonly changedId = signal('');
  protected readonly feedback = inject(StatusMessages);
  readonly picker = signal(false);
  readonly editChoice = signal(false);
  readonly linkPicker = signal(false);
  readonly translation = signal<{ source: string; language: Language; target: string; result: string; loading: boolean; error: string;
    aiResult: string; aiLoading: boolean; aiError: string; url: string } | null>(null);
  private translationAbort?: AbortController;
  private translationTimeout?: ReturnType<typeof setTimeout>;
  private translationAiAbort?: AbortController;
  private translationAiTimeout?: ReturnType<typeof setTimeout>;
  private translationSeq = 0;
  readonly linkQuery = signal('');
  readonly linkWord = signal('');
  readonly linkCards = signal<Card[]>([]);
  readonly filteredLinkCards = computed(() => {
    const query = this.linkQuery().trim().toLowerCase();
    return this.linkCards().filter(card => !query || `${card.norsk} ${card.english}`.toLowerCase().includes(query));
  });
  private linkSelection: { start: number; end: number; text: string; source: string } | null = null;
  readonly occurrence = signal<Occurrence | null>(null);
  readonly selectedIndex = signal<number | null>(null);
  readonly revealed = signal(false);
  readonly closing = signal(false);
  readonly deletingWord = signal(false);
  readonly deleteWordError = signal('');
  readonly deleteCandidates = signal<Card[]>([]);
  readonly editingWord = signal<Card | null>(null);
  readonly linkKey = signal<string | null>(null);
  readonly selectedLink = computed(() => {
    const selection = this.selection();
    if (!selection) return null;
    const occurrence = this.passage().occurrences[selection.start];
    return occurrence && selection.end <= occurrence.last && this.choices()[occurrence.key]?.startsWith('link:')
      ? occurrence.key : null;
  });
  readonly selectionCards = computed(() => {
    const selection = this.selection();
    if (!selection) return [];
    const occurrence = this.passage().occurrences[selection.start];
    if (!occurrence || selection.end > occurrence.last) return [];
    const cards = occurrence.entries.map(entry => this.lookup().cards[entry.key]).filter((card): card is Card => !!card);
    return [...new Map(cards.map(card => [`${card.sheet}:${card.row}`, card])).values()];
  });
  readonly rechooseOccurrence = computed(() => {
    const selection = this.selection();
    if (!selection) return null;
    const occurrence = this.passage().occurrences[selection.start];
    return occurrence && selection.end <= occurrence.last && occurrence.entries.length > 1 ? occurrence : null;
  });
  readonly exit = signal<Score | null>(null);
  readonly reviewMatch = computed(() => this.occurrence()?.entries[this.selectedIndex() ?? -1]);
  readonly reviewPrompt = computed(() => {
    const match = this.reviewMatch();
    const card = match && this.lookup().cards[match.key];
    return !card ? '' : this.norwegian() ? match.matchedForm || this.occurrence()?.text || card.norsk : card.english;
  });
  readonly reviewCard = computed(() => {
    const match = this.reviewMatch();
    const card = match && this.lookup().cards[match.key];
    if (!card) return null;
    return this.norwegian() && card.norsk && this.reviewPrompt().toLowerCase() !== card.norsk.toLowerCase()
      ? { ...card, details: [{ label: 'Base form', value: card.norsk }, ...card.details] } : card;
  });
  readonly reviewContext = computed(() => {
    const word = this.occurrence()?.text ?? '';
    const comparison = this.norwegian() ? this.reviewPrompt() : this.reviewCard()?.norsk ?? '';
    return word && word.toLowerCase() !== comparison.toLowerCase() ? `In text: "${word}"` : '';
  });
  readonly selectionText = computed(() => {
    const range = this.range();
    return range?.text ?? '';
  });
  readonly canAddWithContext = computed(() => {
    const selection = this.selection();
    if (!selection) return false;
    const words = this.passage().tokens.slice(selection.start, selection.end + 1)
      .filter(token => token.type === 'word').length;
    return words <= this.maxPhrase();
  });
  readonly canReadSentence = computed(() => {
    const range = this.range();
    return !!range && !spansSentences(this.content().text, range.start, range.end, this.lookup().language ?? 'norsk');
  });
  readonly paragraph = viewChild(PassageText);
  private readonly pages = viewChild(ReadingPages);
  private readonly flashcard = viewChild(Flashcard);
  private readonly menu = viewChild(WordActions);
  private readonly editor = viewChild(TextEditor);
  private readonly readerPanel = viewChild<ElementRef<HTMLElement>>('readerPanel');
  private readonly formatPicker = viewChild<ElementRef<HTMLElement>>('formatPicker');
  private readonly formatAlternative = viewChild<ElementRef<HTMLButtonElement>>('formatAlternative');
  private readonly formatTrigger = viewChild<ElementRef<HTMLButtonElement>>('formatTrigger');
  private aiReturnFocus?: HTMLElement;
  private readonly addButton = viewChild('addButton', { read: ElementRef<HTMLButtonElement> });
  private returnFocus?: HTMLElement;
  private lookupRequest?: Subscription;
  private reviewTimer?: Subscription;
  private readonly lookupCache = new Map<string, { time: number; lookup: ReadingLookup }>();

  constructor() {
    this.loadList();
    this.study.wordMoves.pipe(takeUntilDestroyed()).subscribe(({ previousId, card }) => {
      if (this.occurrence()?.entries.some(entry => entry.key === previousId)) this.finishReview();
      this.deleteCandidates.update(cards => cards.map(candidate => wordId(candidate) === previousId ? card : candidate));
      this.lookup.update(lookup => {
        if (!lookup.cards[previousId]) return lookup;
        const cards = { ...lookup.cards };
        delete cards[previousId];
        return { ...lookup, cards };
      });
    });
    effect(() => {
      const item = this.active();
      const content = this.content();
      const revision = this.app.vocabularyRevision();
      const length = this.maxPhrase();
      if (item) untracked(() => this.findMatches(item, content, length, revision));
    });
    effect(() => {
      const reviewed = this.reviews.reviewed();
      if (reviewed.length && this.selectedIndex() !== null) untracked(() => {
        this.lookup.update(old => {
          const cards = { ...old.cards };
          for (const card of reviewed) {
            const key = `${card.sheet}:${card.row}`;
            if (cards[key]) cards[key] = card;
          }
          return { ...old, cards };
        });
      });
    });
    let previousAdd = this.addWord.added();
    effect(() => {
      const next = this.addWord.added();
      if (next !== previousAdd && next?.tab === 'read') this.notify(next.message, 'ok', 2200);
      previousAdd = next;
    });
    if (window.visualViewport) {
      merge(fromEvent(window.visualViewport, 'resize'), fromEvent(window.visualViewport, 'scroll'))
        .pipe(takeUntilDestroyed()).subscribe(() => this.pageChanged());
    }
  }

  private loadList(): void {
    this.app.badge('read', 'syncing', 'Loading texts…');
    this.app.data.texts().pipe(takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false))).subscribe({
      next: items => {
        this.items.set(items);
        this.loaded.set(true);
        this.app.badge('read', 'saved', 'Synced');
      },
      error: error => this.notify(errorMessage(error, 'Failed to load saved texts.'), 'err')
    });
  }

  title(item: SavedText): string {
    return item.title || (item.format === 'markdown' ? firstMarkdownHeading(item.text)?.title : null) || defaultTitle(item.text);
  }

  coverage(item: SavedText): number {
    return item.uniqueWords ? Math.min(100, Math.round(item.matchedWords / item.uniqueWords * 100)) : 0;
  }

  formatDate(timestamp: number): string {
    if (!timestamp) return '—';
    const date = new Date(timestamp);
    return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric',
      year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
  }

  relative(timestamp: number): string {
    if (!timestamp) return 'Never';
    const minutes = Math.max(0, Math.floor((Date.now() - timestamp) / 60000));
    if (!minutes) return 'Just now';
    if (minutes < 60) return `${minutes}m ago`;
    if (minutes < 1440) return `${Math.floor(minutes / 60)}h ago`;
    const days = Math.floor(minutes / 1440);
    return days === 1 ? 'Yesterday' : days < 7 ? `${days}d ago` : this.formatDate(timestamp);
  }

  open(item: SavedText, event?: Event): void {
    if (event?.currentTarget instanceof HTMLElement) this.returnFocus = event.currentTarget;
    this.feedback.clear();
    this.lookup.set(emptyLookup);
    this.choices.set({});
    this.formatOpen.set(false);
    this.active.set(item);
    this.app.setSheet('read', 'reader');
    afterNextRender(() => this.readerPanel()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
  }

  closeReader(): void {
    if (!this.active()) return;
    this.finishReview();
    this.formatOpen.set(false);
    this.linkPicker.set(false);
    this.closeTranslation();
    this.pageChanged();
    this.active.set(null);
    this.app.setSheet('read', null);
    this.lookupRequest?.unsubscribe();
    this.feedback.clear();
    this.audio.stop();
    afterNextRender(() => {
      const target = this.returnFocus?.isConnected ? this.returnFocus : this.addButton()?.nativeElement;
      target?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  toggleFormatChoices(): void {
    const open = !this.formatOpen();
    this.formatOpen.set(open);
    if (open) afterNextRender(() => this.formatAlternative()?.nativeElement.focus({ preventScroll: true }),
      { injector: this.injector });
  }

  dismissFormatChoices(event: MouseEvent): void {
    if (this.formatOpen() && event.target instanceof Node &&
        !this.formatPicker()?.nativeElement.contains(event.target)) this.formatOpen.set(false);
  }

  selectFormat(markdown: boolean): void {
    this.formatOpen.set(false);
    this.formatTrigger()?.nativeElement.focus({ preventScroll: true });
    if (this.markdownView() === markdown) return;
    const item = this.active();
    if (!item) return;
    this.pageChanged();
    this.lookupRequest?.unsubscribe();
    this.lookup.set(emptyLookup);
    this.choices.set({});
    const current = this.items().find(saved => saved.id === item.id && saved.text === item.text) ?? item;
    const viewFormat = markdown ? 'markdown' : 'plain';
    const updated: SavedText = { ...current, viewFormat };
    this.active.set(updated);
    this.upsert(updated);
    this.app.data.saveTextViewFormat(item.id, item.text, viewFormat).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: result => { if (!result.ok) this.notify('Could not save display choice.', 'err'); },
      error: error => this.notify(errorMessage(error, 'Could not save display choice.'), 'err')
    });
  }

  openAiReview(item: SavedText, event: Event): void {
    if (event.currentTarget instanceof HTMLElement) this.aiReturnFocus = event.currentTarget;
    this.feedback.clear();
    this.aiReview.set(item);
    this.app.setSheet('read', 'ai-review');
  }

  closeAiReview(): void {
    this.aiReview.set(null);
    this.app.setSheet('read', null);
    afterNextRender(() => {
      const target = this.aiReturnFocus?.isConnected ? this.aiReturnFocus : this.addButton()?.nativeElement;
      target?.focus({ preventScroll: true });
    }, { injector: this.injector });
  }

  refreshAiTextProgress(item: SavedText): void {
    const { text, hash } = this.readingContent.parse(item.text, usesMarkdown(item));
    forkJoin({ lookup: this.app.data.lookup(text, this.maxPhrase()),
      choices: this.app.data.choices(hash), cards: this.app.data.linkCards() }).pipe(
      switchMap(({ lookup, choices, cards }) => {
        lookup = { ...lookup, cards: { ...lookup.cards, ...Object.fromEntries(cards.map(card => [`${card.sheet}:${card.row}`, card])) } };
        const { matchedWords, uniqueWords } = findOccurrences(text, lookup, choices, hash);
        return this.app.data.updateTextProgress(item.id, item.text, matchedWords, uniqueWords);
      }), takeUntilDestroyed(this.destroy)
    ).subscribe({
      next: result => {
        const current = this.items().find(saved => saved.id === item.id && saved.text === item.text);
        if (result.ok && current) this.upsert({ ...current, matchedWords: result.matchedWords, uniqueWords: result.uniqueWords });
      },
      error: () => this.notify('Words added, but text progress could not be updated.', 'err')
    });
  }

  savePosition(item: SavedText, position: number): void {
    const markdown = usesMarkdown(item);
    const field = markdown ? 'markdownReadingPosition' : 'readingPosition';
    this.items.update(items => items.map(saved => saved.id === item.id && saved.text === item.text
      ? { ...saved, [field]: position } : saved));
    this.app.data.saveReadingPosition(item.id, item.text, position, markdown ? 'markdown' : 'plain').subscribe({
      error: error => this.notify(errorMessage(error, 'Failed to save reading position.'), 'err')
    });
  }

  private findMatches(item: SavedText, { text, hash }: ReadingPassage, limit: number, revision: number): void {
    this.lookupRequest?.unsubscribe();
    const key = `${revision}:${limit}:${hash}`;
    const cached = this.lookupCache.get(key);
    this.lookingUp.set(true);
    this.lookupRequest = forkJoin({
      lookup: cached && Date.now() - cached.time < 5 * 60_000 ? of(cached.lookup) : this.app.data.lookup(text, limit),
      choices: this.app.data.choices(hash),
      cards: this.app.data.linkCards()
    }).pipe(
      switchMap(({ lookup, choices, cards }) => {
        this.linkCards.set(cards);
        lookup = { ...lookup, cards: { ...lookup.cards, ...Object.fromEntries(cards.map(card => [`${card.sheet}:${card.row}`, card])) } };
        this.lookupCache.set(key, { lookup, time: Date.now() });
        if (this.lookupCache.size > 20) {
          const oldest = this.lookupCache.keys().next().value;
          if (oldest) this.lookupCache.delete(oldest);
        }
        this.lookup.set(lookup);
        this.choices.set(choices);
        const { matchedWords, uniqueWords } = this.passage();
        return this.app.data.touchText({ id: item.id, text: item.text, matchedWords, uniqueWords }).pipe(
          map(visit => ({ visit, matchedWords, uniqueWords }))
        );
      }),
      takeUntilDestroyed(this.destroy),
      finalize(() => this.lookingUp.set(false))
    ).subscribe({
      next: ({ visit, matchedWords, uniqueWords }) => {
        const current = this.items().find(saved => saved.id === item.id && saved.text === item.text);
        if (visit.ok && current) this.upsert({ ...current, matchedWords, uniqueWords, lastVisitedAtMs: visit.lastVisitedAtMs ?? Date.now() });
      },
      error: error => this.notify(errorMessage(error, 'Unable to match words.'), 'err')
    });
  }

  activate(index: number): void {
    if (this.app.sheet() !== 'reader' || this.picker()) return;
    const occurrence = this.passage().occurrences[index];
    const token = this.passage().tokens[index];
    if (token?.type !== 'word' && !occurrence) return;
    if (!occurrence) {
      this.notify(`"${token.text}" is not in your deck · Hold for word actions`);
      return;
    }
    this.feedback.clear();
    this.editChoice.set(false);
    this.occurrence.set(occurrence);
    const choice = this.choices()[occurrence.key];
    const selected = occurrence.entries.length === 1 ? 0 : occurrence.entries.findIndex(entry => entry.key === choice);
    if (selected >= 0) this.openReview(selected);
    else this.picker.set(true);
  }

  choose(index: number): void {
    const occurrence = this.occurrence();
    if (!occurrence) return;
    const key = occurrence.entries[index].key;
    if (this.editChoice()) {
      const card = this.lookup().cards[key];
      if (!card) return;
      this.closePicker();
      this.editWord(card);
      return;
    }
    this.choices.update(choices => ({ ...choices, [occurrence.key]: key }));
    this.app.data.choose(occurrence.key, key).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      error: () => this.notify('Could not save card choice.', 'err')
    });
    this.openReview(index);
  }

  closePicker(): void {
    this.picker.set(false);
    this.editChoice.set(false);
  }

  private openReview(index: number): void {
    const key = this.occurrence()?.entries[index]?.key;
    if (!key || !this.lookup().cards[key]) return;
    this.closePicker();
    this.closing.set(false);
    this.selectedIndex.set(index);
    this.revealed.set(false);
    this.exit.set(null);
    this.audio.stop();
    this.app.setSheet('read', 'reading-card');
  }

  closeReview(): void {
    if (this.selectedIndex() === null || this.closing()) return;
    this.closePicker();
    this.closing.set(true);
    if (this.app.tab() === 'read') this.audio.stop();
    this.reviewTimer = timer(150 * this.app.scale()).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => this.finishReview());
  }

  deleteWord(card: Card): void {
    if (this.deletingWord() || !window.confirm(`Delete "${card.norsk}" and its progress?`)) return;
    this.deleteWordError.set('');
    this.deletingWord.set(true);
    this.reviews.flushBeforeWrite().pipe(
      switchMap(() => this.app.data.deleteWord(card.sheet, card.row)),
      finalize(() => this.deletingWord.set(false)),
      takeUntilDestroyed(this.destroy)
    ).subscribe({
      next: () => {
        this.audio.stop();
        this.study.wordDeleted(card);
        this.deleteCandidates.set([]);
        this.app.vocabularyRevision.update(n => n + 1);
        this.notify(`Deleted "${card.norsk}".`, 'ok');
      },
      error: error => {
        const message = errorMessage(error, 'Could not delete word.');
        if (this.deleteCandidates().length) this.deleteWordError.set(message);
        else this.notify(message, 'err');
      }
    });
  }

  editWord(card: Card): void {
    this.editingWord.set(card);
    this.app.setSheet('read', 'editor');
  }

  finishWordEdit(card?: Card): void {
    if (card) this.notify(`Updated "${card.norsk}".`, 'ok');
    this.editingWord.set(null);
    this.app.setSheet('read', this.active() ? 'reader' : null);
  }

  private finishReview(): void {
    this.reviewTimer?.unsubscribe();
    this.closePicker();
    this.occurrence.set(null);
    this.selectedIndex.set(null);
    this.revealed.set(false);
    this.exit.set(null);
    this.closing.set(false);
    if (this.active()) this.app.setSheet('read', 'reader');
  }

  rate(score: Score): void {
    const card = this.reviewCard();
    if (!card || !this.revealed() || this.exit() || this.picker()) return;
    if (!this.reviews.add(card, score, 'read')) return;
    this.audio.stop();
    this.exit.set(score);
    this.revealed.set(false);
    this.reviews.flush().subscribe();
    const key = `${card.sheet}:${card.row}`;
    this.lookup.update(old => ({ ...old, cards: { ...old.cards, [key]: {
      ...old.cards[key], lastScore: score, avgScore: Math.round((card.lastScore ? card.avgScore * .65 + score * .35 : score) * 10) / 10,
      daysSinceVisit: 0, isOverdue: false
    } } }));
    this.reviewTimer = timer(150 * this.app.scale()).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
      this.closeReview();
      this.notify(`Rated "${card.norsk}" · ${ratings[score]}`, 'ok', 2200);
    });
  }

  updateSpeed(rate: number | null): void {
    const match = this.reviewMatch();
    if (match) this.lookup.update(old => ({ ...old, cards: { ...old.cards, [match.key]: { ...old.cards[match.key], customRate: rate } } }));
  }

  example(card: Card): { norsk: string; english: string } | null {
    const value = card.details.find(detail => /example/i.test(detail.label))?.value;
    if (!value) return null;
    const [norsk, ...english] = value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    return { norsk, english: english.join(' ') };
  }

  openMenu(selection: PassageSelection): void {
    const menu = this.menu();
    if (!menu || menu.isOpen || this.app.sheet() !== 'reader' || this.picker() || this.translation() || this.deletingWord() || this.deleteCandidates().length) return;
    this.pages()?.cancelPending();
    this.selection.set(selection);
    this.feedback.clear();
    menu.open(selection);
  }

  wordAction(action: WordAction): void {
    const range = this.range();
    const item = this.active();
    if (!range || !item) return;
    if ((action === 'context' && !this.canAddWithContext()) || (action === 'speak' && !this.canReadSentence())) return;
    const language = this.lookup().language ?? 'norsk';
    const sentence = action === 'context' || action === 'speak' ? sentenceAt(this.content().text, range.start, range.end, language) : '';
    if (action === 'rechoose') {
      const occurrence = this.rechooseOccurrence();
      if (!occurrence) return;
      this.editChoice.set(false);
      this.occurrence.set(occurrence);
      this.picker.set(true);
    } else if (action === 'edit') {
      const cards = this.selectionCards();
      if (cards.length === 1) this.editWord(cards[0]);
      else if (cards.length > 1) {
        const occurrence = this.rechooseOccurrence();
        if (!occurrence) return;
        this.occurrence.set(occurrence);
        this.editChoice.set(true);
        this.picker.set(true);
      }
    } else if (action === 'delete') {
      const cards = this.selectionCards();
      this.deleteWordError.set('');
      if (cards.length === 1) this.deleteWord(cards[0]);
      else if (cards.length > 1) this.deleteCandidates.set(cards);
    } else if (action === 'link') {
      const selection = this.selection();
      if (!selection) return;
      this.linkKey.set(this.selectedLink());
      this.linkSelection = { start: selection.start, end: selection.end, text: range.text, source: this.content().hash };
      this.linkWord.set(range.text);
      this.linkQuery.set(range.text);
      this.linkPicker.set(true);
    } else if (action === 'translate') {
      this.openTranslation(range.text, language);
    } else if (action === 'speak' || action === 'speak-selection') {
      this.notify(action === 'speak' ? 'Reading sentence…' : 'Reading selection…', 'info', 1800);
      this.audio.speak(action === 'speak' ? sentence : range.text, 'read-text', language);
    } else this.addWord.open('read', { word: range.text, sentence, language });
  }

  private openTranslation(text: string, language: Language): void {
    this.closeTranslation();
    const { source, target, label } = translationLanguages(language);
    const params = new URLSearchParams({ sl: source, tl: target, text, op: 'translate' });
    this.translation.set({ source: text, language, target: label, result: '', loading: true, error: '',
      aiResult: '', aiLoading: false, aiError: '',
      url: `https://translate.google.com/?${params}` });
    const controller = new AbortController();
    this.translationAbort = controller;
    const seq = ++this.translationSeq;
    this.translationTimeout = setTimeout(() => controller.abort(), 20000);
    translateText(text, language, controller.signal).then(result => {
      if (seq === this.translationSeq) this.translation.update(current => current ? { ...current, result, loading: false } : null);
    }).catch(error => {
      const message = controller.signal.aborted ? 'Google Translate timed out.'
        : error instanceof TypeError ? 'Could not connect to Google Translate.'
        : errorMessage(error, 'Google Translate is unavailable.');
      if (seq === this.translationSeq) this.translation.update(current => current ? { ...current, loading: false, error: message } : null);
    }).finally(() => {
      if (seq === this.translationSeq) {
        clearTimeout(this.translationTimeout);
        this.translationTimeout = undefined;
        this.translationAbort = undefined;
      }
    });
  }

  openGoogleTranslation(url: string): void {
    window.location.assign(url);
  }

  askAiTranslation(): void {
    const translation = this.translation();
    if (!translation || translation.aiLoading) return;
    const controller = new AbortController();
    this.translationAiAbort = controller;
    const seq = this.translationSeq;
    this.translation.update(current => current ? { ...current, aiResult: '', aiError: '', aiLoading: true } : null);
    this.translationAiTimeout = setTimeout(() => controller.abort(), 30000);
    firstValueFrom(this.app.data.translateWithGemini(translation.source, translation.language, controller.signal)).then(result => {
      if (seq === this.translationSeq) this.translation.update(current => current ? { ...current, aiResult: result, aiLoading: false } : null);
    }).catch(error => {
      if (seq === this.translationSeq) this.translation.update(current => current ? { ...current, aiLoading: false,
        aiError: controller.signal.aborted ? 'AI translation timed out.' : errorMessage(error, 'AI translation unavailable.') } : null);
    }).finally(() => {
      if (seq === this.translationSeq) {
        clearTimeout(this.translationAiTimeout);
        this.translationAiTimeout = undefined;
        this.translationAiAbort = undefined;
      }
    });
  }

  closeTranslation(): void {
    this.translationSeq++;
    this.translationAbort?.abort();
    this.translationAbort = undefined;
    this.translationAiAbort?.abort();
    this.translationAiAbort = undefined;
    clearTimeout(this.translationTimeout);
    this.translationTimeout = undefined;
    clearTimeout(this.translationAiTimeout);
    this.translationAiTimeout = undefined;
    this.translation.set(null);
  }

  linkCard(card: Card): void {
    const selection = this.linkSelection;
    const { hash } = this.content();
    if (!selection || !this.active() || hash !== selection.source) return;
    const { start, end } = selection;
    const token = this.passage().tokens[start];
    if (token?.type !== 'word') return;
    const choiceKey = `${hash}:${start}:${token.norm}`;
    const cardKey = `link:${card.sheet}:${card.row}${end === start ? '' : `:${end}`}`;
    const removeKeys = Object.entries(this.choices()).flatMap(([key, value]) => {
      const parts = key.split(':');
      const link = value.split(':');
      if (parts[0] !== hash || link[0] !== 'link' || (link.length !== 3 && link.length !== 4)) return [];
      const from = Number(parts[1]);
      const to = link.length === 4 ? Number(link[3]) : from;
      return Number.isSafeInteger(from) && Number.isSafeInteger(to) && from <= end && to >= start ? [key] : [];
    });
    this.app.data.choose(choiceKey, cardKey, removeKeys).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        this.choices.update(choices => {
          const updated = { ...choices };
          for (const key of removeKeys) delete updated[key];
          return { ...updated, [choiceKey]: cardKey };
        });
        this.linkPicker.set(false);
        this.linkSelection = null;
        this.notify(`Linked “${selection.text}” to ${card.norsk}.`, 'ok');
      },
      error: () => this.notify('Could not save word link.', 'err')
    });
  }

  unlinkWord(): void {
    const key = this.linkKey();
    const selection = this.linkSelection;
    if (!key || !selection || !this.active() || selection.source !== this.content().hash) return;
    this.app.data.unlink(key).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        this.choices.update(choices => {
          const updated = { ...choices };
          delete updated[key];
          return updated;
        });
        this.linkPicker.set(false);
        this.linkSelection = null;
        this.notify(`Unlinked “${selection.text}”.`, 'ok');
      },
      error: () => this.notify('Could not remove word link.', 'err')
    });
  }

  private range(): { start: number; end: number; text: string } | null {
    const selection = this.selection();
    if (!selection || !this.active()) return null;
    const first = this.passage().tokens[selection.start];
    const last = this.passage().tokens[selection.end];
    if (first?.type !== 'word' || last?.type !== 'word') return null;
    const end = last.offset + last.text.length;
    return { start: first.offset, end, text: this.content().text.slice(first.offset, end).replace(/\s+/g, ' ') };
  }

  pageChanged(): void {
    this.paragraph()?.reset();
    this.menu()?.close();
    this.selection.set(null);
  }

  restoreTab(): void {
    this.pages()?.restore();
  }

  edit(item?: SavedText): void {
    this.feedback.clear();
    this.editing.set({ item });
    this.app.setSheet('read', 'editor');
  }

  cancelEdit(): void {
    this.editing.set(null);
    this.app.setSheet('read', this.active() ? 'reader' : null);
  }

  textSaved(item: SavedText): void {
    const existing = !!this.editing()?.item;
    this.cancelEdit();
    this.upsert(item);
    if (existing) {
      this.changedId.set(item.id);
      this.notify('Text updated.', 'ok');
    } else this.open(item);
  }

  remove(item: SavedText): void {
    if (!window.confirm(`Delete "${this.title(item)}" from saved texts?`)) return;
    this.app.data.deleteText(item.id).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => {
        this.items.update(items => items.filter(saved => saved.id !== item.id));
        this.notify('Deleted saved text.', 'ok');
      },
      error: error => this.notify(errorMessage(error, 'Failed to delete text.'), 'err')
    });
  }

  private upsert(item: SavedText): void {
    this.items.update(items => [...items.filter(saved => saved.id !== item.id), item]
      .sort((a, b) => b.lastVisitedAtMs - a.lastVisitedAtMs || b.createdAtMs - a.createdAtMs));
  }

  private notify(message: string, type: StatusMessage['tone'] = 'info', duration = 2600): void {
    this.feedback.show(message, type, duration);
  }

  shortcut(event: KeyboardEvent): void {
    if (this.app.tab() !== 'read' || event.defaultPrevented || this.aiReview() || this.editingWord() ||
        this.addWord.drafts().read || this.menu()?.isOpen) return;
    if (event.key === 'Escape') {
      if (this.editing()) this.editor()?.cancel();
      else if (this.formatOpen()) { this.formatOpen.set(false); this.formatTrigger()?.nativeElement.focus(); }
      else if (this.translation()) this.closeTranslation();
      else if (this.deleteCandidates().length) { if (!this.deletingWord()) this.deleteCandidates.set([]); }
      else if (this.linkPicker()) this.linkPicker.set(false);
      else if (this.picker()) this.closePicker();
      else if (this.selectedIndex() !== null) this.closeReview();
      else if (this.active()) this.closeReader();
      else return;
    } else if (this.selectedIndex() !== null && !this.picker()) {
      if (event.target instanceof Element && event.target.closest('[role="tab"]')) return;
      if (event.code === 'Space' && !this.revealed()) this.flashcard()?.revealCard();
      else if (this.revealed() && event.key.toLowerCase() === 'r') this.flashcard()?.speak();
      else if (this.revealed() && /^[1-4]$/.test(event.key)) this.rate(Number(event.key) as Score);
      else return;
    } else return;
    event.preventDefault();
  }
}
