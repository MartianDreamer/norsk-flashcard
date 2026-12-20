import { Component, effect, inject, signal } from '@angular/core';
import { AppState } from '../../data/app-state.service';
import type { Settings } from '../../../backend/models';
import { SegmentedControl, type SegmentOption } from '../../shared/segmented-control/segmented-control.component';
import { ScrollHint } from '../../shared/scroll-hint/scroll-hint.component';
import { StudySession } from '../study/study-session.service';
import { Archives } from './archives/archives.component';
import { GeminiSettings } from './gemini-settings/gemini-settings.component';
import { LocalData } from './local-data/local-data.component';

const options = {
  themeMode: [
    { value: 'system', label: 'System' },
    { value: 'light', label: 'Light' },
    { value: 'dark', label: 'Dark' }
  ],
  animSpeed: [
    { value: 'slow', label: 'Slow' },
    { value: 'default', label: 'Default' },
    { value: 'fast', label: 'Fast' }
  ],
  readMaxPhraseLen: [
    { value: '1', label: '1' },
    { value: '2', label: '2' },
    { value: '3', label: '3' },
    { value: '4', label: '4' }
  ],
  readLayout: [
    { value: 'continuous', label: 'Continuous' },
    { value: 'paginated', label: 'Paginated' }
  ],
  readFont: [
    { value: 'system', label: 'System' },
    { value: 'serif', label: 'Serif' },
    { value: 'mono', label: 'Mono' }
  ],
  readFontSize: [
    { value: '15', label: 'Small' },
    { value: '17', label: 'Medium' },
    { value: '20', label: 'Large' },
    { value: '24', label: 'XL' }
  ],
  readHoldSpeed: [
    { value: 'fast', label: 'Fast' },
    { value: 'normal', label: 'Normal' },
    { value: 'slow', label: 'Slow' }
  ],
  cardLimit: [
    { value: '5', label: '5' },
    { value: '10', label: '10' },
    { value: '20', label: '20' },
    { value: '50', label: '50' },
    { value: '9999', label: 'All' }
  ],
  revealTimer: [
    { value: '0', label: 'Off' },
    { value: '5', label: '5s' },
    { value: '10', label: '10s' },
    { value: '15', label: '15s' },
    { value: '20', label: '20s' }
  ],
  norskFrontPercent: [
    { value: '0', label: '0%' },
    { value: '30', label: '30%' },
    { value: '50', label: '50%' },
    { value: '70', label: '70%' },
    { value: '100', label: '100%' }
  ],
  dailyWordGoal: [
    { value: 3, label: '3' },
    { value: 4, label: '4' },
    { value: 5, label: '5' }
  ],
  dailyReviewGoal: [
    { value: 10, label: '10' },
    { value: 15, label: '15' },
    { value: 20, label: '20' }
  ]
} satisfies { [K in keyof Settings]?: SegmentOption<Settings[K]>[] };

@Component({
  styleUrls: [
    '../../shared/route-view.css',
    '../../shared/panel.css',
    '../../shared/panel-card.css',
    './settings-section.css',
    './settings.component.css'
  ],
  selector: 'app-settings',
  imports: [ScrollHint, SegmentedControl, Archives, GeminiSettings, LocalData],
  templateUrl: './settings.component.html',
  host: { id: 'view-settings', class: 'app-view' }
})
export class SettingsView {
  readonly app = inject(AppState);
  private readonly study = inject(StudySession);
  protected readonly options = options;
  protected readonly switchOptions: readonly SegmentOption<boolean>[] = [
    { value: false, label: 'Off', dataValue: 'off' },
    { value: true, label: 'On', dataValue: 'on' }
  ];
  readonly rate = signal(Number(this.app.settings().defaultRate));

  constructor() { effect(() => this.rate.set(Number(this.app.settings().defaultRate))); }

  save<K extends keyof Settings>(name: K, value: Settings[K]): void {
    if (this.app.settings()[name] === value) return;
    this.app.save({ [name]: value }).subscribe(() => {
      if (name === 'cardLimit') this.study.refreshQueue();
    });
  }

  setRate(rate: number): void {
    this.rate.set(rate);
    this.save('defaultRate', String(rate));
  }
}
