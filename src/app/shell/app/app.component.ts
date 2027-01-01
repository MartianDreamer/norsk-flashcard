import { Component, computed, effect, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { fromEvent, map } from 'rxjs';
import { Meta } from '@angular/platform-browser';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { AppState, type Tab } from '../../data/app-state.service';
import { ReviewQueue } from '../../data/review-queue.service';
import { AddWord } from '../../features/add-word/add-word.component';
import { AddWordSheet } from '../../features/add-word/add-word-sheet.service';
import { DriveSync } from '../../features/settings/drive-sync.service';
import { AudioPlayer } from '../../shared/audio.service';
import { PwaUpdates } from '../pwa-updates.service';

const tabs: Tab[] = ['study', 'read', 'words', 'achievements', 'settings'];

@Component({
  styleUrls: [
    './app.component.css',
    '../../shared/primary-button.css'
  ],
  selector: 'app-root',
  imports: [RouterLink, RouterOutlet, AddWord],
  templateUrl: './app.component.html',
  host: {
    '[inert]': 'drive.restoring()',
    '[attr.data-theme]': 'theme()',
    '[attr.data-theme-mode]': 'app.settings().themeMode',
    '[style.--anim-scale]': 'app.scale()',
    '[class.sheet-open]': 'sheetOpen()',
    '(window:beforeunload)': 'beforeUnload($event)'
  }
})
export class App {
  readonly app = inject(AppState);
  readonly addWord = inject(AddWordSheet);
  readonly drive = inject(DriveSync);
  readonly updates = inject(PwaUpdates);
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
  protected readonly sheetOpen = computed(() => {
    const sheet = this.app.sheet();
    return !!sheet && sheet !== 'reader' && sheet !== 'reading-card';
  });
  readonly tabIndex = computed(() => tabs.indexOf(this.app.tab()));

  constructor() {
    const meta = inject(Meta);
    effect(() => meta.updateTag({ name: 'theme-color', content: this.theme() === 'dark' ? '#101114' : '#f5f5f8' }));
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

  beforeUnload(event: BeforeUnloadEvent): void {
    if (!this.reviews.saving()) return;
    this.reviews.flush().subscribe();
    event.preventDefault();
    event.returnValue = '';
  }
}
