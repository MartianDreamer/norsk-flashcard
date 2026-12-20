import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { timer, type Subscription } from 'rxjs';

export interface StatusMessage {
  text: string;
  tone: 'ok' | 'err' | 'info';
}

@Injectable()
export class StatusMessages {
  private readonly destroy = inject(DestroyRef);
  private readonly current = signal<StatusMessage | null>(null);
  private expiry?: Subscription;
  readonly message = this.current.asReadonly();

  constructor() { this.destroy.onDestroy(() => this.expiry?.unsubscribe()); }

  show(text: string, tone: StatusMessage['tone'], duration = tone === 'err' ? 0 : 4000): void {
    if (this.destroy.destroyed) return;
    this.expiry?.unsubscribe();
    this.current.set({ text, tone });
    this.expiry = duration > 0 ? timer(duration).subscribe(() => this.current.set(null)) : undefined;
  }

  clear(): void {
    this.expiry?.unsubscribe();
    this.current.set(null);
  }
}
