import { Component, DestroyRef, ElementRef, afterRenderEffect, computed, inject, signal, untracked, viewChild } from '@angular/core';
import { AppState } from '../../data/app-state.service';
import { ScrollHint } from '../scroll-hint/scroll-hint.component';

type ChoiceValue = string | number;

export interface Choice<T extends ChoiceValue> {
  title: string;
  description?: string;
  options: readonly { value: T; label: string; fontFamily?: string }[];
}

interface OpenChoice<T extends ChoiceValue> extends Choice<T> {
  key: string;
  trigger: HTMLButtonElement;
  value: () => T;
  select: (value: T) => void;
  start?: Keyframe;
}

@Component({
  selector: 'div[appChoiceMenu]',
  imports: [ScrollHint],
  templateUrl: './choice-menu.component.html',
  styleUrl: './choice-menu.component.css',
  host: {
    class: 'choice-menu',
    role: 'menu',
    popover: 'manual',
    '[attr.aria-label]': 'opened()?.title',
    '[attr.aria-describedby]': 'opened()?.description ? descriptionId : null',
    '(keydown)': 'menuKeydown($event)',
    '(document:pointerdown)': 'dismissOutside($event)',
    '(window:resize)': 'reset()',
    '(toggle)': 'syncClosed()'
  }
})
export class ChoiceMenu<T extends ChoiceValue> {
  private readonly menu = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly body = viewChild.required<ElementRef<HTMLElement>>('body');
  private readonly app = inject(AppState);
  private readonly reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  protected readonly opened = signal<OpenChoice<T> | null>(null);
  private readonly closing = signal(false);
  private motion?: Animation;
  readonly openKey = computed(() => this.closing() ? null : this.opened()?.key ?? null);

  protected get descriptionId(): string { return this.menu.id + '-description'; }

  constructor() {
    inject(DestroyRef).onDestroy(() => this.motion?.cancel());
    afterRenderEffect(() => {
      const opened = this.opened();
      if (!opened || !this.menu.isConnected) return;
      this.motion?.cancel();
      this.motion = undefined;
      this.menu.inert = false;
      this.menu.style.maxHeight = '';
      if (!this.menu.matches(':popover-open')) this.menu.showPopover();
      this.positionMenu(opened.trigger);
      this.animate([opened.start ?? this.foldedFrame(.92, 0), { transform: 'none', opacity: 1 }],
        165, 'cubic-bezier(.19,.88,.32,1.08)');
      const body = this.body().nativeElement;
      const option = body.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? body.querySelector('button');
      if (option) {
        option.focus({ preventScroll: true });
        body.scrollTop = Math.max(0, option.offsetTop + option.offsetHeight - body.clientHeight);
      }
    });
  }

  toggle(choice: Omit<OpenChoice<T>, 'start'>): void {
    if (this.openKey() === choice.key) {
      this.close(true);
      return;
    }
    const start = this.closing() && this.opened()?.key === choice.key ? this.currentFrame() : undefined;
    this.closing.set(false);
    this.opened.set({ ...choice, start });
  }

  reset(): void {
    if (!this.opened()) return;
    this.motion?.cancel();
    this.motion = undefined;
    this.opened.set(null);
    this.closing.set(false);
    if (this.menu.matches(':popover-open')) this.menu.hidePopover();
    this.menu.inert = false;
  }

  protected syncClosed(): void {
    if (!this.menu.matches(':popover-open')) this.reset();
  }

  protected dismissOutside(event: PointerEvent): void {
    const opened = this.opened();
    if (!opened) return;
    const path = event.composedPath();
    if (!path.includes(opened.trigger) && !path.includes(this.menu)) this.close();
  }

  protected menuKeydown(event: KeyboardEvent): void {
    switch (event.key) {
      case 'Escape':
      case 'Tab':
        if (event.key === 'Escape') event.preventDefault();
        this.close(true);
        return;
      case 'ArrowDown':
      case 'ArrowUp':
      case 'Home':
      case 'End': {
        event.preventDefault();
        const buttons = [...this.body().nativeElement.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
        const index = buttons.findIndex(button => button === event.target);
        if (event.key === 'Home') buttons.at(0)?.focus();
        else if (event.key === 'End') buttons.at(-1)?.focus();
        else buttons[(index + buttons.length + (event.key === 'ArrowDown' ? 1 : -1)) % buttons.length]?.focus();
      }
    }
  }

  protected choose(value: T): void {
    if (this.closing()) return;
    this.opened()?.select(value);
    this.close(true);
  }

  private close(restoreFocus = false): void {
    const opened = this.opened();
    if (!opened || this.closing()) return;
    this.closing.set(true);
    if (restoreFocus) opened.trigger.focus({ preventScroll: true });
    if (!this.menu.matches(':popover-open')) {
      this.reset();
      return;
    }
    this.menu.inert = true;
    this.animate([this.currentFrame(), this.foldedFrame(.95, 0)],
      100, 'cubic-bezier(.4,0,.65,1)', () => this.reset());
  }

  private positionMenu(trigger: HTMLButtonElement): void {
    const margin = 8;
    const gap = 6;
    const viewport = window.visualViewport;
    const left = (viewport?.offsetLeft ?? 0) + margin;
    const top = (viewport?.offsetTop ?? 0) + margin;
    const right = left + (viewport?.width ?? document.documentElement.clientWidth) - 2 * margin;
    const bottom = top + (viewport?.height ?? document.documentElement.clientHeight) - 2 * margin;
    this.menu.style.maxWidth = Math.max(0, right - left) + 'px';

    const anchor = trigger.getBoundingClientRect();
    const size = this.menu.getBoundingClientRect();
    const belowEdge = Math.max(top, anchor.bottom + gap);
    const aboveEdge = Math.min(bottom, anchor.top - gap);
    const below = Math.max(0, bottom - belowEdge);
    const above = Math.max(0, aboveEdge - top);
    const placeBelow = size.height <= below || below >= above;
    const height = Math.min(size.height, placeBelow ? below : above);

    this.menu.style.maxHeight = height + 'px';
    this.menu.style.left = Math.max(left, Math.min(anchor.right - size.width, right - size.width)) + 'px';
    this.menu.style.top = (placeBelow ? belowEdge : aboveEdge - height) + 'px';
    this.menu.classList.toggle('opens-above', !placeBelow);
  }

  private foldedFrame(scale: number, opacity: number): Keyframe {
    const offset = this.menu.classList.contains('opens-above') ? 6 : -6;
    return { transform: `translateY(${offset}px) scale(${scale})`, opacity };
  }

  private currentFrame(): Keyframe {
    const { transform, opacity } = getComputedStyle(this.menu);
    return { transform, opacity };
  }

  private animate(frames: Keyframe[], duration: number, easing: string, finished?: () => void): void {
    this.motion?.cancel();
    if (this.reduceMotion.matches) {
      finished?.();
      return;
    }
    const motion = this.menu.animate(frames, { duration: duration * untracked(this.app.scale), easing, fill: 'both' });
    this.motion = motion;
    motion.onfinish = () => {
      if (this.motion !== motion) return;
      this.motion = undefined;
      motion.cancel();
      finished?.();
    };
  }
}
