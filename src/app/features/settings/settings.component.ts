import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { AppState } from '../../data/app-state.service';
import type { Settings } from '../../../backend/models';
import { SegmentedControl } from '../../shared/segmented-control/segmented-control.component';
import { ChoiceMenu, type Choice } from '../../shared/choice-menu/choice-menu.component';
import { ScrollHint } from '../../shared/scroll-hint/scroll-hint.component';
import { StudySession } from '../study/study-session.service';
import { Archives } from './archives/archives.component';
import { GeminiSettings } from './gemini-settings/gemini-settings.component';
import { LocalData } from './local-data/local-data.component';

const choices = {
  themeMode: {
    title: 'Theme',
    description: 'Follow system setting or choose manually',
    options: [
      { value: 'system', label: 'System' },
      { value: 'light', label: 'Light' },
      { value: 'dark', label: 'Dark' }
    ]
  },
  animSpeed: {
    title: 'Animation speed',
    description: 'Card and UI transition pacing',
    options: [
      { value: 'slow', label: 'Slow' },
      { value: 'default', label: 'Default' },
      { value: 'fast', label: 'Fast' }
    ]
  },
  readMaxPhraseLen: {
    title: 'Phrase length',
    description: 'Max words selected or matched together in Read mode',
    options: [
      { value: '1', label: '1' },
      { value: '2', label: '2' },
      { value: '3', label: '3' },
      { value: '4', label: '4' }
    ]
  },
  readLayout: {
    title: 'Reading layout',
    description: 'Scroll vertically or swipe between pages',
    options: [
      { value: 'continuous', label: 'Continuous' },
      { value: 'paginated', label: 'Paginated' }
    ]
  },
  readFont: {
    title: 'Font',
    description: 'System uses the same font as the rest of the app',
    options: [
      { value: 'system', label: 'System' },
      { value: 'serif', label: 'Serif', fontFamily: 'Georgia, serif' },
      { value: 'mono', label: 'Mono', fontFamily: 'ui-monospace, monospace' }
    ]
  },
  readFontSize: {
    title: 'Text size',
    description: 'Medium is the default. Larger sizes fit fewer words per page.',
    options: [
      { value: '15', label: 'Small' },
      { value: '17', label: 'Medium' },
      { value: '20', label: 'Large' },
      { value: '24', label: 'XL' }
    ]
  },
  readHoldSpeed: {
    title: 'Hold speed',
    description: 'How soon a hold opens word actions or closes a study card',
    options: [
      { value: 'fast', label: 'Fast' },
      { value: 'normal', label: 'Normal' },
      { value: 'slow', label: 'Slow' }
    ]
  },
  cardLimit: {
    title: 'Cards per session',
    description: 'Due cards loaded in each batch',
    options: [
      { value: '5', label: '5' },
      { value: '10', label: '10' },
      { value: '20', label: '20' },
      { value: '50', label: '50' },
      { value: '9999', label: 'All' }
    ]
  },
  revealTimer: {
    title: 'Auto-reveal timer',
    description: 'Automatically reveal card after countdown',
    options: [
      { value: '0', label: 'Off' },
      { value: '5', label: '5s' },
      { value: '10', label: '10s' },
      { value: '15', label: '15s' },
      { value: '20', label: '20s' }
    ]
  },
  norskFrontPercent: {
    title: 'Card front',
    description: 'Percentage of cards with Norwegian on the front. The remaining cards show English.',
    options: [
      { value: '0', label: '0%' },
      { value: '30', label: '30%' },
      { value: '50', label: '50%' },
      { value: '70', label: '70%' },
      { value: '100', label: '100%' }
    ]
  },
  dailyWordGoal: {
    title: 'New words to add',
    description: 'Reach both goals on the same day to extend your streak. Goal changes apply to today until it’s complete.',
    options: [
      { value: 3, label: '3' },
      { value: 4, label: '4' },
      { value: 5, label: '5' }
    ]
  },
  dailyReviewGoal: {
    title: 'Words to review',
    description: 'Each word counts once per day across Study and Read.',
    options: [
      { value: 10, label: '10' },
      { value: 15, label: '15' },
      { value: 20, label: '20' }
    ]
  }
} satisfies { [K in keyof Settings as Settings[K] extends string | number ? K : never]?: Choice<Extract<Settings[K], string | number>> };

type ChoiceKey = keyof typeof choices;
type ChoiceValue = Settings[ChoiceKey];

@Component({
  styleUrls: [
    '../../shared/route-view.css',
    '../../shared/panel.css',
    '../../shared/panel-card.css',
    './settings-section.css',
    '../../shared/choice-menu/choice-trigger.css',
    './settings.component.css'
  ],
  selector: 'app-settings',
  imports: [ChoiceMenu, ScrollHint, SegmentedControl, Archives, GeminiSettings, LocalData],
  templateUrl: './settings.component.html',
  host: {
    id: 'view-settings',
    class: 'app-view'
  }
})
export class SettingsView {
  readonly app = inject(AppState);
  private readonly study = inject(StudySession);
  protected readonly choiceMenu = viewChild.required<ChoiceMenu<ChoiceValue>>(ChoiceMenu);
  protected readonly choices = choices;
  protected readonly openKey = computed(() => this.choiceMenu().openKey());
  protected readonly ratePresets = [
    { value: 0.5, label: '0.5x' },
    { value: 0.75, label: '0.75x' },
    { value: 1, label: '1.0x' },
    { value: 1.25, label: '1.25x' },
    { value: 1.5, label: '1.5x' }
  ];
  readonly rate = signal(Number(this.app.settings().defaultRate));

  constructor() {
    effect(() => this.rate.set(Number(this.app.settings().defaultRate)));
  }

  protected selectedLabel(key: ChoiceKey): string {
    const value = this.app.settings()[key];
    return choices[key].options.find(option => option.value === value)?.label ?? '';
  }

  protected openChoice(key: ChoiceKey, event: MouseEvent): void {
    this.choiceMenu().toggle({
      ...choices[key],
      key,
      trigger: event.currentTarget as HTMLButtonElement,
      value: () => this.app.settings()[key],
      select: value => this.save(key, value)
    });
  }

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
