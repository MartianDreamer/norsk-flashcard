import { Injectable, inject, signal } from '@angular/core';
import { AppState } from '../../data/app-state.service';
import type { Category, Language } from '../../../backend/models';

export interface WordDraft {
  word?: string;
  sentence?: string;
  language?: Language;
}

interface FormDraft {
  category: Category;
  query: string;
  fields: string[];
  imperative: string;
  calculated: string;
  exampleNo: string;
  exampleEn: string;
}

@Injectable({ providedIn: 'root' })
export class AddWordSheet {
  private readonly app = inject(AppState);
  readonly draft = signal<WordDraft | null>(null);
  readonly added = signal<{ tab: 'read' | 'words'; message: string } | null>(null);
  formDraft?: FormDraft;
  private returnTo: 'reader' | null = null;

  open(draft: WordDraft = {}): void {
    this.returnTo = this.app.sheet() === 'reader' ? 'reader' : null;
    this.draft.set(draft);
    this.app.sheet.set('add');
  }

  close(): void {
    this.draft.set(null);
    if (this.app.sheet() === 'add') this.app.sheet.set(this.returnTo);
  }
}
