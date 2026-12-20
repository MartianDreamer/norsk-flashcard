import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppState } from '../../data/app-state.service';
import type { Card } from '../../../backend/models';
import { AudioPlayer } from '../audio.service';
import { Flashcard } from './flashcard.component';

const card: Card = {
  sheet: 'noun', row: 2, english: 'city', norsk: 'en by', details: [
    { label: 'Definite Singular', value: 'byen' }, { label: 'Example', value: 'Jeg bor her.\nI live here.' }
  ],
  lastScore: 0, avgScore: 0, daysSinceVisit: 99999, isOverdue: false, customRate: 0.85
};

describe('Flashcard', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('binds the prompt, reveal, word forms and per-word audio speed', () => {
    const speak = vi.fn();
    const saveRate = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
    TestBed.configureTestingModule({
      providers: [
        { provide: AudioPlayer, useValue: { speak, playback: signal(null) } },
        { provide: AppState, useValue: {
          settings: signal({ defaultRate: '1', revealTimer: '0', swipeEnabled: true, autoSpeak: true }),
          data: { saveRate }, scale: signal(1)
        } }
      ]
    });
    const fixture = TestBed.createComponent(Flashcard);
    fixture.componentRef.setInput('card', card);
    fixture.componentRef.setInput('prompt', card.english);
    fixture.componentRef.setInput('answer', card.norsk);
    const revealed = vi.fn(() => fixture.componentRef.setInput('revealed', true));
    fixture.componentInstance.reveal.subscribe(revealed);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;
    const answer = element.querySelector('#answer-box');
    expect(element.querySelector('#english-word')?.textContent).toBe('city');
    expect(answer?.classList.contains('hidden')).toBe(true);
    element.querySelector<HTMLElement>('#flashcard')?.click();
    fixture.detectChanges();
    expect(revealed).toHaveBeenCalledOnce();
    expect(answer?.classList.contains('hidden')).toBe(false);
    expect(answer?.querySelector('.form-tile')?.textContent).toContain('byen');
    expect(answer?.querySelector('.example-translation')?.textContent).toBe('I live here.');
    expect(speak).toHaveBeenCalledWith('en by', 'flashcardprimary', 'norsk', 0.85);
    fixture.destroy();
  });
});
