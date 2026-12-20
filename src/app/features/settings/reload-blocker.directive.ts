import { Directive, effect, inject, input } from '@angular/core';
import { AppState } from '../../data/app-state.service';

@Directive({ selector: '[appReloadBlocker]' })
export class ReloadBlocker {
  readonly appReloadBlocker = input.required<string>();
  readonly saving = input(false);
  readonly hasDraft = input(false);
  private readonly app = inject(AppState);

  constructor() {
    effect(onCleanup => {
      const source = this.appReloadBlocker();
      const message = this.saving() ? 'Wait for saving or syncing to finish.' :
        this.hasDraft() ? 'Finish editing before updating.' : '';
      if (!message) return;
      this.app.blockReload(source, message);
      onCleanup(() => this.app.blockReload(source, ''));
    });
  }
}
