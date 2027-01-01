import { Component, DestroyRef, ElementRef, type OnInit, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { concatMap, defer, finalize, from, tap } from 'rxjs';
import type { GeneratedWord } from '../../../../backend/gemini';
import type { Category } from '../../../../backend/models';
import { AppState } from '../../../data/app-state.service';
import { errorMessage } from '../../../shared/errors';
import { CloseButton } from '../../../shared/close-button/close-button.component';
import { ScrollHint } from '../../../shared/scroll-hint/scroll-hint.component';

type SimilarWord = { norsk: string; english: string; reason: string };
interface Suggestion extends GeneratedWord { id: number; selected: boolean; checking: boolean; checkFailed: boolean; expanded: boolean; matches: SimilarWord[] }

@Component({
  selector: 'app-ai-review',
  imports: [CloseButton, ScrollHint],
  templateUrl: './ai-review.component.html',
  styleUrls: ['../../../../app/shared/primary-button.css', './ai-review.component.css']
})
export class AiReview implements OnInit {
  readonly text = input.required<string>();
  readonly closed = output<void>();
  readonly saved = output<void>();
  protected readonly app = inject(AppState);
  private readonly destroy = inject(DestroyRef);
  protected readonly categories: { id: Category; label: string }[] = [
    { id: 'noun', label: 'Nouns' }, { id: 'verb', label: 'Verbs' },
    { id: 'adjective', label: 'Adjectives' }, { id: 'misc', label: 'Misc' }
  ];
  protected readonly active = signal<Category>('noun');
  protected readonly items = signal<Suggestion[]>([]);
  protected readonly processing = signal(true);
  protected readonly saving = signal(false);
  protected readonly status = signal('Reading your text with Gemini…');
  protected readonly saveStatus = signal('');
  private readonly seen = new Set<string>();
  private nextId = 0;
  protected readonly selected = computed(() => this.items().filter(item => item.selected).length);
  protected readonly checking = computed(() => this.items().some(item => item.checking));
  protected readonly duplicates = computed(() => this.items().filter(item => item.matches.length).length);
  protected readonly current = computed(() => this.items().filter(item => item.category === this.active()));
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');

  constructor() { afterNextRender(() => this.dialog()?.nativeElement.focus({ preventScroll: true })); }

  ngOnInit(): void {
    this.app.data.generateTextWords(this.text(), (part, total) => {
      this.status.set(`Reading your text with Gemini… ${part} of ${total}`);
    }, words => this.appendWords(words), seconds => {
      this.status.set(`AI request failed. Retrying in ${seconds}s…`);
    }).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.processing.set(false))).subscribe({
      next: words => {
        this.appendWords(words);
        const remaining = this.items().length;
        this.status.set(remaining ? `Analysis complete · ${remaining} ${remaining === 1 ? 'suggestion' : 'suggestions'} ready to review` :
          words.length ? 'Analysis complete. No remaining suggestions.' : 'No new words found.');
      },
      error: error => this.status.set(errorMessage(error, 'Could not process this text.'))
    });
  }

  private appendWords(words: GeneratedWord[]): void {
    const added = words.filter(word => {
      const normalized = word.fields[1].toLowerCase().replace(/^(en|ei|et|å)\s+/i, '').replace(/\s+/g, ' ').trim();
      const key = `${word.category}:${normalized}`;
      if (this.seen.has(key)) return false;
      this.seen.add(key);
      return true;
    });
    if (!added.length) return;
    if (!this.items().length && this.nextId === 0) this.active.set(added[0].category);
    const suggestions = added.map(word => ({ ...word, id: this.nextId++, selected: false, checking: true, checkFailed: false, expanded: false, matches: [] as SimilarWord[] }));
    this.items.update(items => [...items, ...suggestions]);
    for (const item of suggestions) {
      this.app.data.similar(item.category, item.fields).pipe(takeUntilDestroyed(this.destroy)).subscribe({
        next: matches => this.items.update(items => items.map(current => current.id === item.id
          ? { ...current, checking: false, matches, selected: matches.length === 0 } : current)),
        error: () => this.items.update(items => items.map(current => current.id === item.id
          ? { ...current, checking: false, checkFailed: true } : current))
      });
    }
  }

  protected detail(item: Suggestion): string { return item.fields.slice(2).filter(Boolean).join(' · '); }
  protected count(category: Category): number { return this.items().filter(item => item.category === category).length; }
  protected select(id: number, checked: boolean): void {
    this.items.update(items => items.map(item => item.id === id ? { ...item, selected: checked } : item));
  }
  protected toggleMatches(id: number): void {
    this.items.update(items => items.map(item => item.id === id ? { ...item, expanded: !item.expanded } : item));
  }
  protected toggleAll(): void {
    const selected = this.selected() !== this.items().length;
    this.items.update(items => items.map(item => ({ ...item, selected: item.checking ? false : selected })));
  }
  protected close(): void { if (!this.saving()) this.closed.emit(); }
  protected key(event: KeyboardEvent): void {
    if (event.key === 'Escape') { event.stopPropagation(); this.close(); return; }
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    const target = event.target as HTMLElement;
    if (target.getAttribute('role') !== 'tab') return;
    event.preventDefault();
    const index = this.categories.findIndex(category => category.id === this.active());
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? this.categories.length - 1 :
      (index + (event.key === 'ArrowRight' ? 1 : -1) + this.categories.length) % this.categories.length;
    this.active.set(this.categories[next].id);
    target.parentElement?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
  }
  protected add(): void {
    if (this.saving() || this.checking() || !this.selected()) return;
    const selected = this.items().filter(item => item.selected);
    this.saving.set(true);
    this.saveStatus.set('');
    let saved = 0;
    from(selected).pipe(
      concatMap(word => defer(() => {
        this.saveStatus.set(`Adding words… ${saved + 1} of ${selected.length}`);
        return this.app.data.add(word.category, word.fields, word.imperative ?? '');
      }).pipe(tap(() => {
        this.items.update(items => items.filter(item => item.id !== word.id));
        saved++;
      }))),
      takeUntilDestroyed(this.destroy),
      finalize(() => {
        if (saved) {
          this.app.vocabularyRevision.update(n => n + 1);
          this.app.activityRevision.update(n => n + 1);
          this.saved.emit();
        }
        this.saving.set(false);
      })
    ).subscribe({
      complete: () => this.saveStatus.set(`Added ${saved} ${saved === 1 ? 'word' : 'words'} to your deck.`),
      error: error => this.saveStatus.set(`Added ${saved} words. ${errorMessage(error, 'Could not save the remaining words.')}`)
    });
  }
}
