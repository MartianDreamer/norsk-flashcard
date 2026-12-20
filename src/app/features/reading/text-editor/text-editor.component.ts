import { Component, type OnInit, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { finalize, of, switchMap } from 'rxjs';
import { AppState } from '../../../data/app-state.service';
import type { SavedText } from '../../../../backend/models';
import { errorMessage } from '../../../shared/errors';
import { EditorSheetHeader } from '../../../shared/editor-sheet-header/editor-sheet-header.component';
import { emptyLookup, findOccurrences } from '../../../../backend/passage';

@Component({
  styleUrls: [
    '../../../shared/primary-button.css',
    '../../../shared/editor-sheet.css',
    './text-editor.component.css'
  ],
  selector: 'app-text-editor',
  imports: [ReactiveFormsModule, EditorSheetHeader],
  templateUrl: './text-editor.component.html'
})
export class TextEditor implements OnInit {
  readonly item = input<SavedText>();
  readonly saved = output<SavedText>();
  readonly canceled = output<void>();
  private readonly app = inject(AppState);
  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true }),
    text: new FormControl('', { nonNullable: true })
  });
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  ngOnInit(): void {
    const item = this.item();
    this.form.setValue({ title: item?.title ?? '', text: item?.text ?? '' });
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
    const id = this.item()?.id;
    this.error.set('');
    this.saving.set(true);
    this.app.badge('read', 'syncing', 'Saving');
    const lookup = id ? this.app.data.lookup(text, Number(this.app.settings().readMaxPhraseLen)) : of(emptyLookup);
    lookup.pipe(
      switchMap(result => {
        const { matchedWords, uniqueWords } = findOccurrences(text, result);
        return this.app.data.saveText({ id, text, title, matchedWords, uniqueWords });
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
