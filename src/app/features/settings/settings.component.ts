import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { AppState } from '../../data/app-state.service';
import type { Settings } from '../../../backend/models';
import { SegmentedControl, type SegmentOption } from '../../shared/segmented-control/segmented-control.component';
import { ScrollHint } from '../../shared/scroll-hint/scroll-hint.component';
import { StudySession } from '../study/study-session.service';
import { Archives } from './archives/archives.component';
import { GeminiSettings } from './gemini-settings/gemini-settings.component';
import { LocalData } from './local-data/local-data.component';

interface Choice<T extends string | number> {
  title: string;
  description: string;
  options: readonly (SegmentOption<T> & { fontFamily?: string })[];
}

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
    './settings.component.css'
  ],
  selector: 'app-settings',
  imports: [ScrollHint, SegmentedControl, Archives, GeminiSettings, LocalData],
  templateUrl: './settings.component.html',
  host: {
    id: 'view-settings',
    class: 'app-view',
    '(window:resize)': 'resetChoice()',
    '(document:pointerdown)': 'dismissOutside($event)'
  }
})
export class SettingsView {
  readonly app = inject(AppState);
  private readonly study = inject(StudySession);
  private readonly choiceMenu = viewChild.required<ScrollHint, ElementRef<HTMLElement>>('choiceMenu', { read: ElementRef });
  private readonly choiceBody = viewChild.required<ElementRef<HTMLElement>>('choiceBody');
  private readonly opened = signal<{ key: ChoiceKey; trigger: HTMLButtonElement; start?: Keyframe } | null>(null);
  private readonly closing = signal(false);
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private motion?: Animation;
  protected readonly choices = choices;
  protected readonly openKey = computed(() => this.closing() ? null : this.opened()?.key ?? null);
  protected readonly activeChoice = computed<(Choice<ChoiceValue> & { value: ChoiceValue }) | null>(() => {
    const key = this.opened()?.key;
    return key ? { ...choices[key], value: this.app.settings()[key] } : null;
  });
  protected readonly ratePresets = [
    { value: 0.5, label: '0.5x' },
    { value: 0.75, label: '0.75x' },
    { value: 1, label: '1.0x' },
    { value: 1.25, label: '1.25x' },
    { value: 1.5, label: '1.5x' }
  ];
  readonly rate = signal(Number(this.app.settings().defaultRate));

  constructor() {
    inject(DestroyRef).onDestroy(() => this.motion?.cancel());
    effect(() => this.rate.set(Number(this.app.settings().defaultRate)));
    afterRenderEffect(() => {
      const opened = this.opened();
      if (!opened) return;
      const menu = this.choiceMenu().nativeElement;
      this.motion?.cancel();
      this.motion = undefined;
      menu.inert = false;
      menu.style.maxHeight = '';
      if (!menu.matches(':popover-open')) menu.showPopover();
      this.positionMenu(menu, opened.trigger);
      this.animateChoice(menu, [opened.start ?? this.foldedFrame(menu, .92, 0), { transform: 'none', opacity: 1 }],
        165, 'cubic-bezier(.19,.88,.32,1.08)');
      const option = menu.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? menu.querySelector('button');
      if (option) {
        option.focus({ preventScroll: true });
        const body = this.choiceBody().nativeElement;
        body.scrollTop = Math.max(0, option.offsetTop + option.offsetHeight - body.clientHeight);
      }
    });
  }

  protected selectedLabel(key: ChoiceKey): string {
    const value = this.app.settings()[key];
    return choices[key].options.find(option => option.value === value)?.label ?? '';
  }

  protected openChoice(key: ChoiceKey, event: MouseEvent): void {
    if (this.openKey() === key) {
      this.closeChoice(true);
      return;
    }
    const start = this.closing() && this.opened()?.key === key ? this.currentFrame(this.choiceMenu().nativeElement) : undefined;
    this.closing.set(false);
    this.opened.set({ key, trigger: event.currentTarget as HTMLButtonElement, start });
  }

  protected closeChoice(restoreFocus = false): void {
    const opened = this.opened();
    if (!opened || this.closing()) return;
    const menu = this.choiceMenu().nativeElement;
    this.closing.set(true);
    if (restoreFocus) opened.trigger.focus({ preventScroll: true });
    if (!menu.matches(':popover-open')) {
      this.resetChoice();
      return;
    }
    menu.inert = true;
    this.animateChoice(menu, [this.currentFrame(menu), this.foldedFrame(menu, .95, 0)],
      100, 'cubic-bezier(.4,0,.65,1)', () => this.resetChoice());
  }

  protected resetChoice(): void {
    if (!this.opened()) return;
    const menu = this.choiceMenu().nativeElement;
    this.motion?.cancel();
    this.motion = undefined;
    this.opened.set(null);
    this.closing.set(false);
    if (menu.matches(':popover-open')) menu.hidePopover();
    menu.inert = false;
  }

  protected dismissOutside(event: PointerEvent): void {
    const opened = this.opened();
    if (!opened) return;
    const path = event.composedPath();
    if (!path.includes(opened.trigger) && !path.includes(this.choiceMenu().nativeElement)) this.closeChoice();
  }

  protected menuKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape':
      case 'Tab':
        if (event.key === 'Escape') event.preventDefault();
        this.closeChoice(true);
        return;
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End': {
        event.preventDefault();
        const buttons = [...this.choiceBody().nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
        const index = buttons.findIndex(button => button === event.target);
        if (event.key === 'Home') buttons.at(0)?.focus();
        else if (event.key === 'End') buttons.at(-1)?.focus();
        else buttons[(index + buttons.length + (event.key === 'ArrowDown' ? 1 : -1)) % buttons.length]?.focus();
      }
    }
  }

  protected choose(value: ChoiceValue): void {
    const key = this.openKey();
    if (!key) return;
    this.save(key, value);
    this.closeChoice(true);
  }

  private positionMenu(menu: HTMLElement, trigger: HTMLButtonElement): void {
    const margin = 8;
    const gap = 6;
    const viewport = window.visualViewport;
    const left = (viewport?.offsetLeft ?? 0) + margin;
    const top = (viewport?.offsetTop ?? 0) + margin;
    const right = left + (viewport?.width ?? document.documentElement.clientWidth) - 2 * margin;
    const bottom = top + (viewport?.height ?? document.documentElement.clientHeight) - 2 * margin;
    menu.style.maxWidth = Math.max(0, right - left) + 'px';

    const anchor = trigger.getBoundingClientRect();
    const size = menu.getBoundingClientRect();
    const belowEdge = Math.max(top, anchor.bottom + gap);
    const aboveEdge = Math.min(bottom, anchor.top - gap);
    const below = Math.max(0, bottom - belowEdge);
    const above = Math.max(0, aboveEdge - top);
    const placeBelow = size.height <= below || below >= above;
    const height = Math.min(size.height, placeBelow ? below : above);

    menu.style.maxHeight = height + 'px';
    menu.style.left = Math.max(left, Math.min(anchor.right - size.width, right - size.width)) + 'px';
    menu.style.top = (placeBelow ? belowEdge : aboveEdge - height) + 'px';
    menu.classList.toggle('opens-above', !placeBelow);
  }

  private foldedFrame(menu: HTMLElement, scale: number, opacity: number): Keyframe {
    const offset = menu.classList.contains('opens-above') ? 6 : -6;
    return { transform: `translateY(${offset}px) scale(${scale})`, opacity };
  }

  private currentFrame(menu: HTMLElement): Keyframe {
    const { transform, opacity } = getComputedStyle(menu);
    return { transform, opacity };
  }

  private animateChoice(menu: HTMLElement, frames: Keyframe[], duration: number, easing: string, finished?: () => void): void {
    this.motion?.cancel();
    if (this.reduceMotion.matches) {
      finished?.();
      return;
    }
    const motion = menu.animate(frames, { duration: duration * untracked(this.app.scale), easing, fill: 'both' });
    this.motion = motion;
    motion.onfinish = () => {
      if (this.motion !== motion) return;
      this.motion = undefined;
      motion.cancel();
      finished?.();
    };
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
