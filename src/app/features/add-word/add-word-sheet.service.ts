import { Injectable, signal } from '@angular/core';
import type { Category, Language } from '../../../backend/models';

export interface WordDraft {
  word?: string;
  sentence?: string;
  language?: Language;
}

export type AddWordTab = 'read' | 'words';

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
  private readonly openDrafts = signal<Record<AddWordTab, WordDraft | null>>({ read: null, words: null });
  readonly drafts = this.openDrafts.asReadonly();
  readonly added = signal<{ tab: AddWordTab; message: string } | null>(null);
  readonly formDrafts: Partial<Record<AddWordTab, FormDraft>> = {};

  open(tab: AddWordTab, draft: WordDraft = {}): void {
    this.openDrafts.update(drafts => drafts[tab] ? drafts : { ...drafts, [tab]: draft });
  }

  close(tab: AddWordTab): void {
    this.openDrafts.update(drafts => ({ ...drafts, [tab]: null }));
  }
}
