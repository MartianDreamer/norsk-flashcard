import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, map, of, shareReplay, switchMap, tap, timer, type Observable, type Subscription } from 'rxjs';
import { SettingsStore } from '../../backend/settings.ts';
import { LearningData } from '../../backend/learning-data.service';
import type { Category, Settings } from '../../backend/models';
import { errorMessage } from '../shared/errors';

export const animationScales: Record<string, number> = { fast: 1, default: 1.55, slow: 2.35 };
export type Tab = 'study' | 'read' | 'words' | 'achievements' | 'settings';
export type WordsFilter = 'all' | Category;
type TabSheet = 'reader' | 'word' | 'reading-card' | 'editor' | 'ai-review';

@Injectable({ providedIn: 'root' })
export class AppState {
  private readonly destroy = inject(DestroyRef);
  readonly data = inject(LearningData);
  readonly settings = signal<Settings>(SettingsStore.normalize());
  readonly scale = computed(() => animationScales[this.settings().animSpeed] ?? 1.55);
  readonly vocabularyRevision = signal(0);
  readonly activityRevision = signal(0);
  private readonly reloadBlockers = signal<Record<string, string>>({});
  readonly reloadMessage = computed(() => Object.values(this.reloadBlockers()).find(Boolean) ?? '');
  readonly tab = signal<Tab>('study');
  readonly wordsView = signal<{ query: string; category: WordsFilter; page: number }>({
    query: '', category: 'all', page: 1
  });
  private readonly tabSheets = signal<Partial<Record<Tab, TabSheet | null>>>({});
  readonly sheet = computed(() => this.tabSheets()[this.tab()] ?? null);
  readonly status = signal<Partial<Record<Tab, { state: string; message: string }>>>({});
  readonly initial = this.data.initial().pipe(
    tap(result => this.settings.set(result.settings)),
    shareReplay(1)
  );
  private readonly badgeTimers = new Map<Tab, Subscription>();

  setSheet(tab: Tab, sheet: TabSheet | null): void {
    this.tabSheets.update(sheets => ({ ...sheets, [tab]: sheet }));
  }

  hasSheet(sheet: TabSheet): boolean {
    return Object.values(this.tabSheets()).includes(sheet);
  }

  blockReload(source: string, message: string): void {
    this.reloadBlockers.update(previous => {
      const next = { ...previous };
      if (message) next[source] = message;
      else delete next[source];
      return next;
    });
  }

  badge(tab: Tab, state: string, message: string): void {
    this.badgeTimers.get(tab)?.unsubscribe();
    this.badgeTimers.delete(tab);
    this.status.update(badges => ({ ...badges, [tab]: { state, message } }));
    if (state === 'saved') {
      this.badgeTimers.set(tab, timer(1500).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
        this.badgeTimers.delete(tab);
        this.status.update(badges => ({ ...badges, [tab]: { state: 'idle', message } }));
      }));
    }
  }

  save(patch: Partial<Settings>): Observable<void> {
    return this.initial.pipe(
      switchMap(() => {
        this.settings.update(settings => ({ ...settings, ...patch }));
        return this.data.saveSettings(patch);
      }),
      tap(() => {
        if (patch.dailyReviewGoal || patch.dailyWordGoal) this.activityRevision.update(n => n + 1);
        this.badge('settings', 'saved', 'Saved');
      }),
      map(() => undefined),
      catchError(error => {
        this.badge('settings', 'error', errorMessage(error, 'Settings could not be saved'));
        return of(undefined);
      })
    );
  }
}
