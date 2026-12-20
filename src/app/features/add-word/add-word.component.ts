import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, finalize, of, switchMap, timer, type ObservedValueOf, type Subscription } from 'rxjs';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { bokmalImperatives } from '../../../backend/imperative.ts';
import { AppState } from '../../data/app-state.service';
import type { Category } from '../../../backend/models';
import { AudioPlayer } from '../../shared/audio.service';
import { errorMessage } from '../../shared/errors';
import { ScrollHint } from '../../shared/scroll-hint/scroll-hint.component';
import { EditorSheetHeader } from '../../shared/editor-sheet-header/editor-sheet-header.component';
import { Speaker } from '../../shared/speaker/speaker.component';
import { StudySession } from '../study/study-session.service';
import { AddWordSheet } from './add-word-sheet.service';
import { CATEGORY_LAYOUTS } from './category-layout';

const control = () => new FormControl('', { nonNullable: true });

@Component({
  styleUrls: [
    '../../shared/badges.css',
    '../../shared/primary-button.css',
    '../../shared/editor-sheet.css',
    './add-word.component.css'
  ],
  selector: 'app-add-word',
  imports: [NgTemplateOutlet, ReactiveFormsModule, ScrollHint, EditorSheetHeader, Speaker],
  templateUrl: './add-word.component.html',
  host: { '(document:keydown.escape)': 'close()' }
})
export class AddWord {
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly sheet = inject(AddWordSheet);
  private readonly app = inject(AppState);
  private readonly study = inject(StudySession);
  readonly audio = inject(AudioPlayer);
  readonly category = signal<Category>('noun');
  readonly layout = computed(() => CATEGORY_LAYOUTS[this.category()]);
  readonly query = control();
  readonly fields = Array.from({ length: 7 }, control);
  readonly imperative = control();
  readonly exampleNo = control();
  readonly exampleEn = control();
  readonly form = new FormGroup({
    query: this.query,
    fields: new FormArray(this.fields),
    imperative: this.imperative,
    exampleNo: this.exampleNo,
    exampleEn: this.exampleEn
  });
  readonly similar = signal<ObservedValueOf<ReturnType<AppState['data']['similar']>>>([]);
  readonly filling = signal(false);
  readonly saving = signal(false);
  readonly busy = computed(() => this.filling() || this.saving());
  readonly attempted = signal(false);
  readonly feedback = signal('');
  readonly success = signal(false);
  readonly autofilled = signal(false);
  private readonly queryBox = viewChild<ElementRef<HTMLInputElement>>('queryBox');
  private readonly similarBox = viewChild<ElementRef<HTMLElement>>('similarBox');
  private calculated = '';
  private destroyed = false;
  private filledTimer?: Subscription;

  constructor() {
    const draft = this.sheet.draft();
    const saved = this.sheet.formDraft;
    if (draft?.word) {
      const english = draft.language === 'english';
      this.query.setValue(draft.sentence ? `the word "${draft.word}" in the sentence "${draft.sentence}". Use this sentence as the example.` : draft.word);
      this.fields[english ? 0 : 1].setValue(draft.word);
      (english ? this.exampleEn : this.exampleNo).setValue(draft.sentence ?? '');
    } else if (saved) {
      this.category.set(saved.category);
      this.form.setValue({ query: saved.query, fields: saved.fields, imperative: saved.imperative,
        exampleNo: saved.exampleNo, exampleEn: saved.exampleEn });
      this.calculated = saved.calculated;
    }
    afterNextRender(() => {
      if (matchMedia('(hover: hover) and (pointer: fine)').matches) this.queryBox()?.nativeElement.focus();
    });
    this.destroy.onDestroy(() => {
      this.destroyed = true;
      this.sheet.formDraft = { ...this.form.getRawValue(), category: this.category(), calculated: this.calculated };
    });
  }

  close(): void {
    if (!this.saving()) this.sheet.close();
  }

  clear(keepFeedback = false): void {
    this.query.reset();
    this.resetFields();
    if (!keepFeedback) this.feedback.set('');
  }

  private resetFields(): void {
    for (const field of [...this.fields, this.imperative, this.exampleNo, this.exampleEn]) field.reset();
    this.calculated = '';
    this.attempted.set(false);
    this.similar.set([]);
  }

  selectCategory(category: Category): void {
    if (this.category() === category) return;
    const [english, norsk] = this.fields.map(field => field.value);
    this.resetFields();
    this.category.set(category);
    this.fields[0].setValue(english);
    this.fields[1].setValue(norsk);
    this.updateImperative(1);
  }

  updateImperative(index: number): void {
    if (index !== 1 || this.category() !== 'verb') return;
    const calculated = bokmalImperatives(this.fields[1].value).join(' / ');
    if (!this.imperative.value.trim() || this.imperative.value === this.calculated) this.imperative.setValue(calculated);
    this.calculated = calculated;
  }

  fill(): void {
    if (this.busy()) return;
    this.filling.set(true);
    this.feedback.set('');
    this.app.data.generateWord(this.query.value).pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.filling.set(false))
    ).subscribe({
      next: word => {
        this.category.set(word.category);
        this.resetFields();
        const config = this.layout();
        for (const [index, value] of word.fields.entries()) {
          if (index === config.exampleIndex) {
            const [norsk, ...english] = value.split(/\r?\n/);
            this.exampleNo.setValue(norsk);
            this.exampleEn.setValue(english.join(' '));
          } else this.fields[index]?.setValue(value);
        }
        this.imperative.setValue(word.imperative ?? '');
        this.updateImperative(1);
        this.autofilled.set(true);
        this.filledTimer?.unsubscribe();
        this.filledTimer = timer(900).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => this.autofilled.set(false));
        this.success.set(true);
        this.feedback.set('Fields filled. Review them before saving.');
      },
      error: error => {
        this.success.set(false);
        this.feedback.set(errorMessage(error, 'Could not fill the word.'));
      }
    });
  }

  save(force = false): void {
    if (this.busy()) return;
    this.attempted.set(true);
    const values = this.fields.slice(0, this.layout().fieldCount).map(field => field.value.trim());
    if (!values[0] || !values[1]) {
      this.success.set(false);
      this.feedback.set('Enter both English and Norwegian.');
      return;
    }

    const category = this.category();
    const tab = this.app.tab() === 'read' ? 'read' : 'words';
    values[this.layout().exampleIndex] = [this.exampleNo.value.trim(), this.exampleEn.value.trim()].filter(Boolean).join('\n');
    this.saving.set(true);
    this.feedback.set('');
    const matches = force ? of([]) : this.app.data.similar(category, values);
    matches.pipe(
      switchMap(results => {
        if (!results.length) return this.app.data.add(category, values, this.imperative.value);
        this.similar.set(results);
        if (!this.destroyed) afterNextRender(() => this.similarBox()?.nativeElement.scrollIntoView({
          behavior: 'smooth', block: 'nearest'
        }), { injector: this.injector });
        return EMPTY;
      }),
      finalize(() => this.saving.set(false))
    ).subscribe({
      next: () => {
        const message = `Added "${values[0]} → ${values[1]}" to ${category}!`;
        this.app.badge(tab, 'saved', 'Saved');
        this.sheet.added.set({ tab, message });
        this.app.vocabularyRevision.update(n => n + 1);
        this.app.activityRevision.update(n => n + 1);
        this.study.vocabularyChanged();
        this.clear(true);
        if (tab === 'read' && !this.destroyed) this.sheet.close();
        else {
          this.success.set(true);
          this.feedback.set(message);
        }
      },
      error: error => {
        this.app.badge(tab, 'error', 'Save error');
        this.success.set(false);
        this.feedback.set(errorMessage(error, 'Could not save the word.'));
      }
    });
  }
}
