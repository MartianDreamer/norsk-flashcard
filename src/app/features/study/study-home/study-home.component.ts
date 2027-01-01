import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { localDay } from '../../../../backend/achievements.ts';
import type { AchievementData } from '../../../../backend/models.ts';
import { AppState } from '../../../data/app-state.service';
import { PageVisibility } from '../../../shared/page-visibility.service';
import { ScrollHint } from '../../../shared/scroll-hint/scroll-hint.component';
import { StudySession } from '../study-session.service';

@Component({
  selector: 'app-study-home',
  imports: [DatePipe, RouterLink, ScrollHint],
  templateUrl: './study-home.component.html',
  styleUrl: './study-home.component.css',
  host: { '(window:focus)': 'refreshDay()' }
})
export class StudyHome {
  readonly session = inject(StudySession);
  private readonly app = inject(AppState);
  private readonly visibility = inject(PageVisibility);
  readonly overdueCount = computed(() => this.session.deck().filter(card => card.isOverdue).length);
  readonly start = output<void>();
  readonly addWord = output<void>();
  readonly today = signal(localDay());
  readonly activity = signal<AchievementData | null>(null);

  constructor() {
    effect(() => {
      if (!this.visibility.hidden()) this.refreshDay();
    });
    effect(onCleanup => {
      this.today();
      this.app.activityRevision();
      const request = this.app.data.achievements().subscribe({
        next: activity => this.activity.set(activity),
        error: () => this.activity.set(null)
      });
      onCleanup(() => request.unsubscribe());
    });
  }

  protected refreshDay(): void { this.today.set(localDay()); }
}
