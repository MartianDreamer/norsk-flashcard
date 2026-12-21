import { Component, ElementRef, type OnInit, afterNextRender, computed, inject, input, output, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { GeneratedWord } from '../../../../backend/gemini';
import type { Category } from '../../../../backend/models';
import { AppState } from '../../../data/app-state.service';
import { errorMessage } from '../../../shared/errors';
import { CloseButton } from '../../../shared/close-button/close-button.component';

interface Suggestion extends GeneratedWord { id: number; selected: boolean }

@Component({
  selector: 'app-ai-review',
  imports: [CloseButton],
  templateUrl: './ai-review.component.html',
  styleUrls: ['../../../../app/shared/primary-button.css', './ai-review.component.css']
})
export class AiReview implements OnInit {
  readonly text = input.required<string>();
  readonly closed = output<void>();
  readonly saved = output<void>();
  protected readonly app = inject(AppState);
  protected readonly categories: { id: Category; label: string }[] = [
    { id: 'noun', label: 'Nouns' }, { id: 'verb', label: 'Verbs' },
    { id: 'adjective', label: 'Adjectives' }, { id: 'misc', label: 'Misc' }
  ];
  protected readonly active = signal<Category>('noun');
  protected readonly items = signal<Suggestion[]>([]);
  protected readonly busy = signal(true);
  protected readonly status = signal('Reading your text with Gemini…');
  protected readonly selected = computed(() => this.items().filter(item => item.selected).length);
  protected readonly current = computed(() => this.items().filter(item => item.category === this.active()));
  private readonly dialog = viewChild<ElementRef<HTMLElement>>('dialog');

  constructor() { afterNextRender(() => this.dialog()?.nativeElement.focus({ preventScroll: true })); }

  async ngOnInit(): Promise<void> {
    try {
      const words = await firstValueFrom(this.app.data.generateTextWords(this.text(), (part, total) => {
        this.status.set(`Reading your text with Gemini… ${part} of ${total}`);
      }));
      this.items.set(words.map((word, id) => ({ ...word, id, selected: true })));
      if (words.length) this.active.set(words[0].category);
      this.status.set(words.length ? `${words.length} suggestions ready to review` : 'No new words found.');
    } catch (error) {
      this.status.set(errorMessage(error, 'Could not process this text.'));
    } finally { this.busy.set(false); }
  }

  protected detail(item: Suggestion): string { return item.fields.slice(2).filter(Boolean).join(' · '); }
  protected count(category: Category): number { return this.items().filter(item => item.category === category).length; }
  protected select(id: number, checked: boolean): void {
    this.items.update(items => items.map(item => item.id === id ? { ...item, selected: checked } : item));
  }
  protected toggleAll(): void {
    const selected = this.selected() !== this.items().length;
    this.items.update(items => items.map(item => ({ ...item, selected })));
  }
  protected close(): void { if (!this.busy()) this.closed.emit(); }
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
  protected async add(): Promise<void> {
    if (this.busy() || !this.selected()) return;
    const selected = this.items().filter(item => item.selected);
    this.busy.set(true);
    let saved = 0;
    try {
      for (const word of selected) {
        this.status.set(`Adding words… ${saved + 1} of ${selected.length}`);
        await firstValueFrom(this.app.data.add(word.category, word.fields, word.imperative ?? ''));
        this.items.update(items => items.filter(item => item.id !== word.id));
        saved++;
      }
      this.status.set(`Added ${saved} ${saved === 1 ? 'word' : 'words'} to your deck.`);
    } catch (error) {
      this.status.set(`Added ${saved} words. ${errorMessage(error, 'Could not save the remaining words.')}`);
    } finally {
      if (saved) {
        this.app.vocabularyRevision.update(n => n + 1);
        this.app.activityRevision.update(n => n + 1);
        this.saved.emit();
      }
      this.busy.set(false);
    }
  }
}
