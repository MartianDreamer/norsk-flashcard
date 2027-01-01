import { Component, DestroyRef, ElementRef, type OnInit, inject, input, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import type { Card, Word } from '../../../../backend/models';
import { AppState } from '../../../data/app-state.service';
import { errorMessage } from '../../../shared/errors';
import { EditorSheetHeader } from '../../../shared/editor-sheet-header/editor-sheet-header.component';
import { AddWord } from '../../add-word/add-word.component';

@Component({
  selector: 'app-word-editor',
  imports: [EditorSheetHeader, AddWord],
  styleUrls: ['../../../shared/editor-sheet.css'],
  templateUrl: './word-editor.component.html'
})
export class WordEditor implements OnInit {
  readonly card = input.required<Card>();
  readonly saved = output<Card>();
  readonly canceled = output<void>();
  private readonly app = inject(AppState);
  private readonly destroy = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  readonly word = signal<Word | undefined>(undefined);
  readonly loading = signal(true);
  readonly error = signal('');

  escape(event: Event): void {
    if (!event.defaultPrevented && this.element.isConnected && !this.element.closest('[inert]')) this.canceled.emit();
  }

  ngOnInit(): void {
    const { sheet, row } = this.card();
    this.app.data.word(sheet, row).pipe(takeUntilDestroyed(this.destroy), finalize(() => this.loading.set(false))).subscribe({
      next: word => this.word.set(word),
      error: error => this.error.set(errorMessage(error, 'Could not load this word.'))
    });
  }
}
