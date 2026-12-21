import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, Subject, of, throwError } from 'rxjs';
import type { GeneratedWord } from '../../../../backend/gemini';
import { describe, expect, it, vi } from 'vitest';
import { AppState } from '../../../data/app-state.service';
import { AiReview } from './ai-review.component';

const words = [
  { category: 'noun' as const, fields: ['book', 'ei bok'] },
  { category: 'verb' as const, fields: ['to read', 'å lese'] }
];

describe('AiReview', () => {
  it('unsubscribes when a pending review is closed', () => {
    const canceled = vi.fn();
    const app = { data: { similar: () => of([]), generateTextWords: () => new Observable(() => canceled) } };
    TestBed.configureTestingModule({ providers: [{ provide: AppState, useValue: app }] });
    const fixture = TestBed.createComponent(AiReview);
    fixture.componentRef.setInput('text', 'Ei bok');
    const closed = vi.fn();
    fixture.componentInstance.closed.subscribe(closed);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('button[aria-label="Close"]').click();
    expect(closed).toHaveBeenCalledOnce();
    fixture.destroy();
    expect(canceled).toHaveBeenCalledOnce();
  });

  it('keeps unsaved suggestions after a partial save failure', () => {
    const add = vi.fn().mockReturnValueOnce(of({ sheet: 'noun', row: 2 }))
      .mockReturnValueOnce(throwError(() => new Error('Storage unavailable')));
    const app = { data: { similar: () => of([]), generateTextWords: () => of(words), add }, vocabularyRevision: signal(0), activityRevision: signal(0) };
    TestBed.configureTestingModule({ providers: [{ provide: AppState, useValue: app }] });
    const fixture = TestBed.createComponent(AiReview);
    fixture.componentRef.setInput('text', 'Ei bok');
    const saved = vi.fn();
    fixture.componentInstance.saved.subscribe(saved);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('.ai-add').click();
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(add).toHaveBeenCalledTimes(2);
    expect(element.querySelector('.ai-save-status')?.textContent).toContain('Added 1 words. Storage unavailable');
    expect(element.querySelector('.ai-add')?.textContent).toContain('Add 1 selected');
    expect(saved).toHaveBeenCalledOnce();
    expect(app.vocabularyRevision()).toBe(1);
    expect(app.activityRevision()).toBe(1);
    fixture.destroy();
  });

  it('keeps partial results selectable during a retry and does not restore saved items', () => {
    const pending = new Subject<GeneratedWord[]>();
    let deliver: (results: GeneratedWord[]) => void = () => {};
    let retry: (seconds: number) => void = () => {};
    const generateTextWords = vi.fn((_text: string, _progress: unknown, results: typeof deliver, onRetry: typeof retry) => {
      deliver = results;
      retry = onRetry;
      return pending.asObservable();
    });
    const app = { data: { similar: () => of([]), generateTextWords, add: () => of({ sheet: 'noun', row: 2 }) },
      vocabularyRevision: signal(0), activityRevision: signal(0) };
    TestBed.configureTestingModule({ providers: [{ provide: AppState, useValue: app }] });
    const fixture = TestBed.createComponent(AiReview);
    fixture.componentRef.setInput('text', 'Ei bok');
    fixture.detectChanges();
    deliver([words[0]]);
    retry(30);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.querySelector('.ai-status')?.textContent).toContain('Retrying in 30s');
    expect(element.querySelector('.ai-spinner')).not.toBeNull();
    expect(element.querySelector<HTMLInputElement>('input[type="checkbox"]')?.disabled).toBe(false);
    element.querySelector<HTMLButtonElement>('.ai-add')?.click();
    fixture.detectChanges();
    expect(element.querySelector('.ai-save-status')?.textContent).toContain('Added 1 word');
    expect(element.querySelector('.ai-status')?.textContent).toContain('Retrying in 30s');
    deliver([words[1]]);
    pending.next(words);
    pending.complete();
    fixture.detectChanges();
    expect(element.querySelector('.ai-status')?.textContent).toContain('1 suggestion ready');
    expect(element.querySelector('.ai-add')?.textContent).toContain('Add 1 selected');
    expect(element.textContent).not.toContain('ei bok');
    fixture.destroy();
  });

  it('warns about possible duplicates before allowing them to be added', () => {
    const matches = [{ norsk: 'en bok', english: 'book', reason: 'Same base form' }];
    const app = { data: { generateTextWords: () => of([words[0]]), similar: () => of(matches) } };
    TestBed.configureTestingModule({ providers: [{ provide: AppState, useValue: app }] });
    const fixture = TestBed.createComponent(AiReview);
    fixture.componentRef.setInput('text', 'Ei bok');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).toContain('Possible duplicate');
    expect(element.textContent).toContain('en bok — book');
    expect(element.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);
    expect(element.querySelector<HTMLButtonElement>('.ai-add')?.disabled).toBe(true);
    fixture.destroy();
  });

  it('expands similar cards without changing the selection', () => {
    const matches = [
      { norsk: 'en bok', english: 'book', reason: 'Same base form' },
      { norsk: 'en bokhylle', english: 'bookshelf', reason: 'Shared word' }
    ];
    const app = { data: { generateTextWords: () => of([words[0]]), similar: () => of(matches) } };
    TestBed.configureTestingModule({ providers: [{ provide: AppState, useValue: app }] });
    const fixture = TestBed.createComponent(AiReview);
    fixture.componentRef.setInput('text', 'Ei bok');
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    expect(element.textContent).not.toContain('en bokhylle');
    element.querySelector<HTMLButtonElement>('.ai-more-matches')?.click();
    fixture.detectChanges();
    expect(element.textContent).toContain('en bokhylle');
    expect(element.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);
    expect(element.querySelector('.ai-more-matches')?.getAttribute('aria-expanded')).toBe('true');
    fixture.destroy();
  });

});
