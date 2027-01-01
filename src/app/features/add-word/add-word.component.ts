import { NgTemplateOutlet } from '@angular/common';
import { Component, DestroyRef, ElementRef, Injector, afterNextRender, computed, inject, input, output, signal, viewChild, type OnInit } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, finalize, of, switchMap, timer, type ObservedValueOf, type Subscription } from 'rxjs';
import { FormArray, FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { categories, fields as categoryFields, isCategory } from '../../../backend/config.ts';
import type { GeneratedWord } from '../../../backend/gemini.ts';
import { bokmalImperatives, imperativeColumn } from '../../../backend/imperative.ts';
import { AppState } from '../../data/app-state.service';
import type { Card, Category, Word } from '../../../backend/models';
import { AudioPlayer } from '../../shared/audio.service';
import { ChoiceMenu, type Choice } from '../../shared/choice-menu/choice-menu.component';
import { errorMessage } from '../../shared/errors';
import { EditorSheetHeader } from '../../shared/editor-sheet-header/editor-sheet-header.component';
import { ScrollHint } from '../../shared/scroll-hint/scroll-hint.component';
import { Speaker } from '../../shared/speaker/speaker.component';
import { StudySession } from '../study/study-session.service';
import { AddWordSheet, type AddWordTab } from './add-word-sheet.service';
import { CATEGORY_LAYOUTS } from './category-layout';

const control = () => new FormControl('', { nonNullable: true });

@Component({
  styleUrls: [
    '../../shared/badges.css',
    '../../shared/primary-button.css',
    '../../shared/editor-sheet.css',
    '../../shared/choice-menu/choice-trigger.css',
    './add-word.component.css'
  ],
  selector: 'app-add-word',
  imports: [NgTemplateOutlet, ReactiveFormsModule, ChoiceMenu, EditorSheetHeader, ScrollHint, Speaker],
  templateUrl: './add-word.component.html',
  host: { '(document:keydown.escape)': 'escape($event)' }
})
export class AddWord implements OnInit {
  readonly editWord = input<Word>();
  readonly addTab = input<AddWordTab>();
  readonly edited = output<Card>();
  readonly canceled = output<void>();
  private readonly destroy = inject(DestroyRef);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly sheet = inject(AddWordSheet);
  private readonly app = inject(AppState);
  private readonly study = inject(StudySession);
  readonly audio = inject(AudioPlayer);
  readonly category = signal<Category>('noun');
  protected readonly categoryLabels: Record<Category, string> = { noun: 'Noun', verb: 'Verb', adjective: 'Adjective', misc: 'Misc' };
  protected readonly categoryMenu = viewChild<ChoiceMenu<Category>>(ChoiceMenu);
  private readonly categoryChoice: Choice<Category> = {
    title: 'Word type',
    options: categories.map(value => ({ value, label: this.categoryLabels[value] }))
  };
  readonly layout = computed(() => CATEGORY_LAYOUTS[this.category()]);
  readonly query = control();
  readonly fields = Array.from({ length: 7 }, control);
  readonly imperative = control();
  readonly legacyLabels = signal<string[]>([]);
  readonly legacy = computed(() => this.category() === this.editWord()?.sheet && this.legacyLabels().length > 0);
  readonly legacyFields = new FormArray<FormControl<string>>([]);
  readonly legacyImperative = signal(false);
  readonly legacyImperativeValue = control();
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
  private readonly sheetForm = viewChild<ElementRef<HTMLFormElement>>('sheetForm');
  private readonly similarBox = viewChild<ElementRef<HTMLElement>>('similarBox');
  private calculated = '';
  private initialExample = '';
  private initialExampleNo = '';
  private initialExampleEn = '';
  private destroyed = false;
  private filledTimer?: Subscription;

  constructor() {
    this.destroy.onDestroy(() => {
      this.destroyed = true;
      const tab = this.addTab();
      if (tab) this.sheet.formDrafts[tab] = { ...this.form.getRawValue(), category: this.category(), calculated: this.calculated };
    });
  }

  ngOnInit(): void {
    afterNextRender(() => this.sheetForm()?.nativeElement.focus({ preventScroll: true }), { injector: this.injector });
    const word = this.editWord();
    if (word) {
      this.category.set(word.sheet);
      this.query.setValue(word.values[1] ?? '');
      const labels = word.labels ?? categoryFields[word.sheet];
      const standard = word.values.length <= categoryFields[word.sheet].length && labels.length <= categoryFields[word.sheet].length &&
        labels.every((label, i) => !label || label.trim().toLowerCase() === categoryFields[word.sheet][i]?.toLowerCase());
      if (!standard) {
        const length = Math.max(word.values.length, labels.length, 2);
        const column = imperativeColumn(word);
        this.legacyLabels.set(Array.from({ length }, (_, i) => labels[i] || categoryFields[word.sheet][i] || (i === column ? 'Imperative' : `Field ${i + 1}`)));
        for (let i = 0; i < length; i++) this.legacyFields.push(new FormControl(word.values[i] ?? '', { nonNullable: true }));
        this.legacyImperative.set(word.sheet === 'verb' && (column < 0 || column >= length || !!word.imperative));
        this.legacyImperativeValue.setValue(word.imperative ?? '');
      }
      for (let i = 0; i < this.fields.length; i++) this.fields[i].setValue(word.values[i] ?? '');
      this.initialExample = word.values[this.layout().exampleIndex] ?? '';
      const [norsk, ...english] = this.initialExample.split(/\r?\n/);
      this.initialExampleNo = norsk;
      this.initialExampleEn = english.join('\n');
      this.exampleNo.setValue(this.initialExampleNo);
      this.exampleEn.setValue(this.initialExampleEn);
      this.imperative.setValue(word.imperative ?? '');
      return;
    }
    const tab = this.addTab();
    const draft = tab ? this.sheet.drafts()[tab] : null;
    const saved = tab ? this.sheet.formDrafts[tab] : undefined;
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
  }

  escape(event: Event): void {
    if (!event.defaultPrevented && this.element.isConnected && !this.element.closest('[inert]')) this.close();
  }

  close(): void {
    if (!this.saving()) {
      if (this.editWord()) this.canceled.emit();
      else {
        const tab = this.addTab();
        if (tab) this.sheet.close(tab);
      }
    }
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

  selectCategory(category: string): void {
    if (this.busy() || !isCategory(category) || this.category() === category) return;
    const original = this.editWord();
    const legacy = this.legacy();
    const [english, norsk] = legacy ? this.legacyFields.getRawValue() : this.fields.map(field => field.value);
    const ipa = legacy ? this.legacyField('Pronunciation')?.value ?? '' : this.fields[this.layout().ipaIndex].value;
    const [exampleNo, ...exampleEn] = legacy
      ? (this.legacyField('Example')?.value ?? '').split(/\r?\n/)
      : [this.exampleNo.value, this.exampleEn.value];
    this.resetFields();
    this.category.set(category);
    if (this.legacy()) {
      this.legacyFields.controls[0].setValue(english);
      this.legacyFields.controls[1].setValue(norsk);
      this.legacyField('Pronunciation')?.setValue(ipa);
      this.legacyField('Example')?.setValue([exampleNo, exampleEn.join('\n')].filter(Boolean).join('\n'));
      return;
    }
    this.fields[0].setValue(english);
    this.fields[1].setValue(norsk);
    if (original) {
      this.fields[this.layout().ipaIndex].setValue(ipa);
      this.exampleNo.setValue(exampleNo);
      this.exampleEn.setValue(exampleEn.join('\n'));
    }
    this.updateImperative(1);
  }

  private legacyField(label: string): FormControl<string> | undefined {
    const index = this.legacyLabels().findIndex(candidate => candidate.trim().toLowerCase() === label.toLowerCase());
    return this.legacyFields.controls[index];
  }

  protected openCategoryMenu(event: MouseEvent): void {
    this.categoryMenu()?.toggle({
      ...this.categoryChoice,
      key: 'word-type',
      trigger: event.currentTarget as HTMLButtonElement,
      value: this.category,
      select: category => this.selectCategory(category)
    });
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
        const original = this.editWord();
        this.category.set(word.category);
        if (original && this.legacy()) this.fillLegacyFields(original, word);
        else this.fillStandardFields(word);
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

  private fillStandardFields(word: GeneratedWord): void {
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
  }

  private fillLegacyFields(original: Word, word: GeneratedWord): void {
    const labels = categoryFields[word.category].map(label => label.toLowerCase());
    const imperativeIndex = imperativeColumn(original);
    this.legacyFields.controls.forEach((field, index) => {
      const label = this.legacyLabels()[index].trim().toLowerCase();
      const sourceIndex = index < 2 ? index : labels.indexOf(label);
      const value = index === imperativeIndex
        ? word.imperative || bokmalImperatives(word.fields[1]).join(' / ')
        : word.fields[sourceIndex];
      if (value?.trim()) field.setValue(value);
    });
    if (this.legacyImperative() && word.imperative?.trim()) this.legacyImperativeValue.setValue(word.imperative);
  }

  save(force = false): void {
    if (this.busy()) return;
    this.attempted.set(true);
    const original = this.editWord();
    if (original && this.legacy()) {
      this.saveChanges(original, this.legacyFields.getRawValue(), this.legacyImperative() ? this.legacyImperativeValue.value : undefined);
      return;
    }
    const values = this.fields.slice(0, this.layout().fieldCount).map(field => field.value.trim());
    if (!values[0] || !values[1]) {
      this.success.set(false);
      this.feedback.set('Enter both English and Norwegian.');
      return;
    }

    const category = this.category();
    values[this.layout().exampleIndex] = [this.exampleNo.value.trim(), this.exampleEn.value.trim()].filter(Boolean).join('\n');
    if (original) {
      const editedValues = this.fields.slice(0, this.layout().fieldCount).map(field => field.value);
      editedValues[this.layout().exampleIndex] = this.exampleNo.value === this.initialExampleNo && this.exampleEn.value === this.initialExampleEn
        ? this.initialExample : [this.exampleNo.value, this.exampleEn.value].filter(Boolean).join('\n');
      this.saveChanges(original, editedValues, category === 'verb' ? this.imperative.value : undefined);
      return;
    }
    const tab = this.addTab();
    if (!tab) return;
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
        if (tab === 'read' && !this.destroyed) this.sheet.close(tab);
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

  private saveChanges(original: Word, values: string[], imperative?: string): void {
    if (!values[0]?.trim() || !values[1]?.trim()) {
      this.success.set(false);
      this.feedback.set('Enter both English and Norwegian.');
      return;
    }
    this.saving.set(true);
    this.feedback.set('');
    const tab = this.app.tab() === 'read' ? 'read' : 'words';
    this.app.badge(tab, 'syncing', 'Saving');
    const category = this.category();
    const destination = category === original.sheet ? undefined : {
      category,
      sourceValues: this.legacyLabels().length ? this.legacyFields.getRawValue() : undefined
    };
    const update = () => this.app.data.updateWord(original.sheet, original.row, values, imperative, destination);
    const save = destination ? this.study.reviews.moveCard(original, update) : update();
    save.pipe(finalize(() => this.saving.set(false))).subscribe({
        next: card => {
          this.study.wordEdited(original, card);
          this.app.vocabularyRevision.update(n => n + 1);
          this.app.badge(tab, 'saved', 'Saved');
          this.edited.emit(card);
        },
        error: error => {
          this.app.badge(tab, 'error', 'Save error');
          this.success.set(false);
          this.feedback.set(errorMessage(error, 'Could not save the word.'));
        }
      });
  }
}
