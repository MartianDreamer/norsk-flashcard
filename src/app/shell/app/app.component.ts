import { Component, computed, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { fromEvent, map } from 'rxjs';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { AppState, type Tab } from '../../data/app-state.service';
import { ReviewQueue } from '../../data/review-queue.service';
import type { Score } from '../../../backend/models';
import { AddWord } from '../../features/add-word/add-word.component';
import { AddWordSheet } from '../../features/add-word/add-word-sheet.service';
import { DriveSync } from '../../features/settings/drive-sync.service';
import { StudySession } from '../../features/study/study-session.service';
import { AudioPlayer } from '../../shared/audio.service';
import { RatingButtons } from '../../shared/rating-buttons/rating-buttons.component';
import { PwaUpdates } from '../pwa-updates.service';

const tabs: Tab[] = ['study', 'read', 'words', 'achievements', 'settings'];

@Component({
  styleUrls: [
    './app.component.css',
    '../../shared/primary-button.css'
  ],
  selector: 'app-root',
  imports: [RouterLink, RouterOutlet, AddWord, RatingButtons],
  templateUrl: './app.component.html',
  host: {
    '[inert]': 'drive.restoring()',
    '[attr.data-theme]': 'theme()',
    '[attr.data-theme-mode]': 'app.settings().themeMode',
    '[style.--anim-scale]': 'app.scale()',
    '[class.standalone-web]': 'standaloneWeb',
    '[class.sheet-open]': 'sheetOpen()',
    '[class.reading-text]': "app.sheet() === 'reader'",
    '(window:beforeunload)': 'beforeUnload($event)'
  }
})
export class App {
  readonly app = inject(AppState);
  readonly addWord = inject(AddWordSheet);
  readonly drive = inject(DriveSync);
  readonly updates = inject(PwaUpdates);
  private readonly study = inject(StudySession);
  private readonly audio = inject(AudioPlayer);
  private readonly reviews = inject(ReviewQueue);
  private readonly colorScheme = matchMedia('(prefers-color-scheme: dark)');
  private readonly prefersDark = toSignal(
    fromEvent<MediaQueryListEvent>(this.colorScheme, 'change').pipe(map(event => event.matches)),
    { initialValue: this.colorScheme.matches }
  );
  protected readonly theme = computed(() => {
    const mode = this.app.settings().themeMode;
    return mode === 'system' ? (this.prefersDark() ? 'dark' : 'light') : mode;
  });
  protected readonly standaloneWeb = !matchMedia('(display-mode: standalone)').matches &&
    !(navigator as Navigator & { standalone?: boolean }).standalone;
  protected readonly sheetOpen = computed(() => !!this.app.sheet() && this.app.sheet() !== 'reader');
  readonly tabIndex = computed(() => tabs.indexOf(this.app.tab()));
  readonly showRatings = computed(() => this.app.tab() === 'study' && (this.study.revealed() || this.study.exit() !== null));

  constructor() {
    inject(Router).events.pipe(takeUntilDestroyed()).subscribe(event => {
      if (!(event instanceof NavigationEnd)) return;
      const tab = tabs.find(tab => event.urlAfterRedirects.split(/[?;]/)[0] === '/' + tab) ?? 'study';
      if (this.app.tab() !== tab) {
        this.audio.stop();
        if (this.addWord.draft()) this.addWord.close();
        this.app.sheet.set(null);
        this.app.tab.set(tab);
      }
    });
  }

  rate(score: Score): void {
    this.audio.stop();
    this.study.rate(score);
  }

  beforeUnload(event: BeforeUnloadEvent): void {
    if (!this.reviews.saving()) return;
    this.reviews.flush().subscribe();
    event.preventDefault();
    event.returnValue = '';
  }
}
