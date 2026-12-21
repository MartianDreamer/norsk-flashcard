import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable, of, throwError } from 'rxjs';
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
    const app = { data: { generateTextWords: () => new Observable(() => canceled) } };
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
    const app = { data: { generateTextWords: () => of(words), add }, vocabularyRevision: signal(0), activityRevision: signal(0) };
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
    expect(element.querySelector('.ai-status')?.textContent).toContain('Added 1 words. Storage unavailable');
    expect(element.querySelector('.ai-add')?.textContent).toContain('Add 1 selected');
    expect(saved).toHaveBeenCalledOnce();
    expect(app.vocabularyRevision()).toBe(1);
    expect(app.activityRevision()).toBe(1);
    fixture.destroy();
  });
});
