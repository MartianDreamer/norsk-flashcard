import { Component, ElementRef, type OnInit, afterNextRender, inject, input, output, signal, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { finalize, of, switchMap } from 'rxjs';
import { AppState } from '../../../data/app-state.service';
import type { SavedText } from '../../../../backend/models';
import { errorMessage } from '../../../shared/errors';
import { EditorSheetHeader } from '../../../shared/editor-sheet-header/editor-sheet-header.component';
import { ScrollHint } from '../../../shared/scroll-hint/scroll-hint.component';
import { emptyLookup, findOccurrences } from '../../../../backend/passage';
import { ReadingContent, usesMarkdown } from '../reading-content.service';

@Component({
  styleUrls: [
    '../../../shared/primary-button.css',
    '../../../shared/editor-sheet.css',
    './text-editor.component.css'
  ],
  selector: 'app-text-editor',
  imports: [ReactiveFormsModule, EditorSheetHeader, ScrollHint],
  templateUrl: './text-editor.component.html'
})
export class TextEditor implements OnInit {
  readonly item = input<SavedText>();
  readonly saved = output<SavedText>();
  readonly canceled = output<void>();
  private readonly app = inject(AppState);
  private readonly readingContent = inject(ReadingContent);
  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true }),
    text: new FormControl('', { nonNullable: true })
  });
  protected readonly saving = signal(false);
  protected readonly error = signal('');
  protected readonly markdown = signal(false);
  private readonly editor = viewChild.required<ElementRef<HTMLFormElement>>('editor');

  constructor() {
    afterNextRender(() => this.editor().nativeElement.focus({ preventScroll: true }));
  }

  protected pasteText(event: ClipboardEvent): void {
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (/(?:^|\n)\s{0,3}(?:#{1,6}\s|[-*+]\s|\d+\.\s|>\s|```|~~~)/m.test(text) ||
        /(?:\*\*[^*\n]+\*\*|__[^_\n]+__|`[^`\n]+`|\[[^\]\n]+\]\([^)]+\))/.test(text)) {
      this.markdown.set(true);
    }
  }

  ngOnInit(): void {
    const item = this.item();
    this.form.setValue({ title: item?.title ?? '', text: item?.text ?? '' });
    this.markdown.set(item?.format === 'markdown');
  }

  protected async importMarkdown(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    if (!/\.(md|markdown)$/i.test(file.name)) {
      this.error.set('Choose a Markdown (.md) file.');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      this.error.set('Markdown files must be smaller than 2 MB.');
      return;
    }
    try {
      const text = await file.text();
      if (!text.trim()) throw new Error('The Markdown file is empty.');
      this.form.controls.text.setValue(text);
      this.markdown.set(true);
      this.error.set('');
    } catch (error) {
      this.error.set(errorMessage(error, 'Could not read the Markdown file.'));
    }
  }

  cancel(): void {
    if (!this.saving()) this.canceled.emit();
  }

  protected save(): void {
    if (this.saving()) return;
    const { title, text } = this.form.getRawValue();
    if (!text.trim()) {
      this.error.set('Enter some text to save.');
      return;
    }
    const item = this.item();
    const id = item?.id;
    const format = this.markdown() ? 'markdown' : undefined;
    const content = this.readingContent.parse(text, usesMarkdown({ format, viewFormat: item?.viewFormat }));
    this.error.set('');
    this.saving.set(true);
    this.app.badge('read', 'syncing', 'Saving');
    const lookup = id ? this.app.data.lookup(content.text, Number(this.app.settings().readMaxPhraseLen)) : of(emptyLookup);
    lookup.pipe(
      switchMap(result => {
        const { matchedWords, uniqueWords } = findOccurrences(content.text, result);
        return this.app.data.saveText({ id, text, title, format, matchedWords, uniqueWords });
      }),
      finalize(() => this.saving.set(false))
    ).subscribe({
      next: ({ item }) => {
        this.app.badge('read', 'saved', 'Saved');
        this.saved.emit(item);
      },
      error: error => {
        this.app.badge('read', 'error', 'Save error');
        this.error.set(errorMessage(error, 'Failed to save text.'));
      }
    });
  }
}
