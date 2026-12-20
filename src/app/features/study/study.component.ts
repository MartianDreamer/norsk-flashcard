import { Component, computed, inject, viewChild } from '@angular/core';
import { Router } from '@angular/router';
import { defer } from 'rxjs';
import { AppState } from '../../data/app-state.service';
import type { Score } from '../../../backend/models';
import { AudioPlayer } from '../../shared/audio.service';
import { Flashcard } from '../../shared/flashcard/flashcard.component';
import { AddWordSheet } from '../add-word/add-word-sheet.service';
import { StudySession } from './study-session.service';

@Component({
  styleUrls: [
    '../../shared/route-view.css',
    '../../shared/skeleton.css',
    '../../shared/badges.css',
    '../../shared/review-header.css',
    './study.component.css'
  ],
  selector: 'app-study',
  imports: [Flashcard],
  templateUrl: './study.component.html',
  host: { id: 'view-study', class: 'app-view', '(document:keydown)': 'shortcut($event)' }
})
export class Study {
  readonly session = inject(StudySession);
  private readonly app = inject(AppState);
  private readonly audio = inject(AudioPlayer);
  private readonly router = inject(Router);
  private readonly addWord = inject(AddWordSheet);
  private readonly card = viewChild(Flashcard);
  readonly startMessage = computed(() => {
    const deck = this.session.deck();
    const overdue = deck.filter(card => card.isOverdue).length;
    return `${deck.length} ${deck.length === 1 ? 'card' : 'cards'} ready${overdue ? ' · ' + overdue + ' overdue' : ''}`;
  });

  startStudySession(): void {
    this.audio.unlock();
    this.session.started.set(true);
  }

  hideAnswer(): void {
    if (this.session.exit()) return;
    this.audio.stop();
    this.session.revealed.set(false);
  }

  rate(score: Score): void {
    this.audio.stop();
    this.session.rate(score);
  }

  addFromEmpty(): void {
    defer(() => this.router.navigateByUrl('/words')).subscribe({
      next: navigated => { if (navigated) this.addWord.open(); },
      error: () => this.app.badge('study', 'error', 'Could not open words')
    });
  }

  shortcut(event: KeyboardEvent): void {
    if (!this.session.active() || this.app.sheet() || event.defaultPrevented ||
        (event.target instanceof Element && event.target.closest('input, textarea, button, select, a'))) return;
    if (event.key === 'Escape' && this.session.revealed()) this.hideAnswer();
    else if (event.code === 'Space' && !this.session.revealed()) this.card()?.revealCard();
    else if (event.key.toLowerCase() === 'r' && this.session.revealed()) this.card()?.speak();
    else if (/^[1-4]$/.test(event.key) && this.session.revealed()) this.rate(Number(event.key) as Score);
    else return;
    event.preventDefault();
  }
}
