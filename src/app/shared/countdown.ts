import { Directive, effect, input, output, signal } from '@angular/core';
import { interval, map, takeWhile } from 'rxjs';

@Directive({ selector: '[appCountdown]', exportAs: 'countdown' })
export class Countdown {
  readonly appCountdown = input.required<number>();
  readonly counting = input.required<boolean>();
  readonly elapsed = output<void>();
  readonly remaining = signal(0);
  readonly percent = signal(100);

  constructor() {
    effect(onCleanup => {
      const duration = this.appCountdown();
      if (!this.counting() || !duration) {
        this.remaining.set(0);
        return;
      }
      const start = performance.now();
      this.remaining.set(duration);
      this.percent.set(100);
      const timer = interval(50).pipe(
        map(() => Math.max(0, duration - (performance.now() - start) / 1000)),
        takeWhile(left => left > 0, true)
      ).subscribe(left => {
        this.remaining.set(Math.ceil(left));
        this.percent.set(left / duration * 100);
        if (!left) this.elapsed.emit();
      });
      onCleanup(() => timer.unsubscribe());
    });
  }
}
