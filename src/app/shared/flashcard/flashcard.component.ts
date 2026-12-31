import { Component, ElementRef, Injector, afterNextRender, computed, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { AppState } from '../../data/app-state.service';
import type { Card, Score } from '../../../backend/models';
import { AudioPlayer } from '../audio.service';
import { CardSwipe } from '../card-swipe';
import { Countdown } from '../countdown';
import { RatingButtons } from '../rating-buttons/rating-buttons.component';
import { ScrollHint } from '../scroll-hint/scroll-hint.component';
import { Speaker } from '../speaker/speaker.component';

const stampLabels = { 1: '↓ Again', 2: '← Hard', 3: '→ Good', 4: '↑ Easy' };
const exits = { 1: 'card-exit-down', 2: 'card-exit-left', 3: 'card-exit-right', 4: 'card-exit-up' };

@Component({
  styleUrl: './flashcard.component.css',
  selector: 'div[appFlashcard]',
  imports: [CardSwipe, Countdown, RatingButtons, ScrollHint, Speaker],
  templateUrl: './flashcard.component.html',
  host: {
    class: 'card-stage',
    '[class.in-overlay]': "mode() !== 'study'",
    '[class.in-reader]': "mode() === 'read'",
    '[class.has-next]': 'remaining() >= 1',
    '[class.has-more]': 'remaining() >= 2',
    '[class.is-dragging-card]': 'gesture()?.drag() !== null && !!gesture()'
  }
})
export class Flashcard {
  readonly card = input.required<Card>();
  readonly mode = input<'study' | 'read' | 'word'>('study');
  readonly prompt = input.required<string>();
  readonly answer = input.required<string>();
  readonly revealed = input(false);
  readonly exit = input<Score | null>(null);
  readonly remaining = input(0);
  readonly holdMs = input(0);
  readonly reveal = output<void>();
  readonly rating = output<Score>();
  readonly held = output<void>();
  readonly speedChange = output<number | null>();
  private readonly injector = inject(Injector);
  readonly app = inject(AppState);
  readonly audio = inject(AudioPlayer);
  readonly gesture = viewChild(CardSwipe);
  private readonly face = viewChild<ElementRef<HTMLDivElement>>('face');
  private readonly front = viewChild<ElementRef<HTMLDivElement>>('front');
  readonly id = computed(() => ({ study: 'flashcard', read: 'read-study-card', word: 'word-detail-card' })[this.mode()]);
  readonly promptId = computed(() => ({ study: 'english-word', read: 'read-study-prompt', word: 'word-detail-en' })[this.mode()]);
  readonly answerId = computed(() => ({ study: 'norsk-word', read: 'read-study-no', word: 'word-detail-no' })[this.mode()]);
  readonly answerBoxId = computed(() => ({ study: 'answer-box', read: 'read-study-answer', word: 'word-detail-answer' })[this.mode()]);
  readonly countdown = computed(() => Number(this.app.settings().revealTimer));
  readonly className = computed(() => this.exit() ? exits[this.exit()!] : '');
  readonly stamp = computed(() => {
    const drag = this.gesture()?.drag();
    return drag?.score ? { label: stampLabels[drag.score], score: drag.score, opacity: Math.min(1, drag.progress * 1.15) } : null;
  });
  readonly nextTransform = computed(() => {
    const stamp = this.stamp();
    if (!stamp) return null;
    const offset = 6 * (1 - stamp.opacity * 0.65);
    return `translate3d(0, ${offset}px, 0) scale(${0.965 + 0.025 * stamp.opacity})`;
  });
  readonly forms = computed(() => this.card().details.filter(detail => !/pronunciation|category|example/i.test(detail.label)));
  readonly ipa = computed(() => this.card().details.find(detail => /pronunciation/i.test(detail.label))?.value);
  readonly category = computed(() => this.card().details.find(detail => /category/i.test(detail.label))?.value);
  readonly examples = computed(() => this.card().details.filter(detail => /example/i.test(detail.label)).map(detail => {
    const [text, ...translation] = detail.value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    return { label: detail.label, text, translation: translation.join(' ') };
  }));
  readonly speedOpen = signal(false);
  readonly customSpeed = signal<number | null>(null);
  readonly speed = computed(() => this.customSpeed() ?? Number(this.app.settings().defaultRate));
  readonly presets = [0.75, 0.85, 1, 1.25];

  constructor() {
    effect(() => this.customSpeed.set(this.card().customRate));
    afterNextRender(() => this.animateIn());
  }

  revealCard(): void {
    if (this.revealed() || this.exit()) return;
    const front = this.front()?.nativeElement;
    const top = front?.getBoundingClientRect().top;
    this.reveal.emit();
    afterNextRender(() => {
      if (!front?.isConnected || top === undefined || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const displacement = top - front.getBoundingClientRect().top;
      front.animate([{ transform: `translateY(${displacement}px)` }, { transform: 'translateY(0)' }],
        { duration: 210 * this.app.scale(), easing: 'cubic-bezier(.22,1,.36,1)' });
    }, { injector: this.injector });
    if (this.app.settings().autoSpeak) this.speak();
  }

  speak(text = this.card().norsk, id = 'primary'): void {
    this.audio.speak(text, this.id() + id, 'norsk', this.speed());
  }

  setSpeed(speed: number | null): void {
    const original = this.customSpeed();
    const value = speed === null ? null : Math.min(1.5, Math.max(0.5, Math.round(speed * 100) / 100));
    this.customSpeed.set(value);
    const card = this.card();
    this.app.data.saveRate(card, value).subscribe({
      next: () => this.speedChange.emit(value),
      error: () => {
        if (this.card() === card) this.customSpeed.set(original);
        this.app.badge(this.app.tab(), 'error', 'Could not save word speed');
      }
    });
  }

  private animateIn(): void {
    if (this.mode() !== 'study' || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.face()?.nativeElement.animate([{ opacity: 0, transform: 'translateY(10px) scale(.985)' },
      { opacity: 1, transform: 'translateY(0) scale(1)' }], { duration: 200 * this.app.scale(), easing: 'ease-out' });
  }
}
