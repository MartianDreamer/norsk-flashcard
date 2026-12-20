import { Component, DestroyRef, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { AppState } from '../../../data/app-state.service';
import { errorMessage } from '../../../shared/errors';
import { StatusMessageView } from '../../../shared/status-message/status-message.component';
import { StatusMessages } from '../../../shared/status-message.service';
import { ReloadBlocker } from '../reload-blocker.directive';

@Component({
  styleUrls: [
    '../../../shared/panel-card.css',
    '../settings-section.css',
    '../data-controls.css',
    './gemini-settings.component.css'
  ],
  selector: 'section[appGeminiSettings]',
  providers: [StatusMessages],
  imports: [ReloadBlocker, StatusMessageView, ReactiveFormsModule],
  templateUrl: './gemini-settings.component.html'
})
export class GeminiSettings {
  private readonly destroy = inject(DestroyRef);
  private readonly app = inject(AppState);
  readonly key = new FormControl('', { nonNullable: true });
  protected readonly draft = toSignal(this.key.valueChanges, { initialValue: '' });
  readonly busy = signal(false);
  readonly status = signal({ state: 'checking', label: 'Checking API key' });
  protected readonly feedback = inject(StatusMessages);

  constructor() {
    this.refresh();
  }

  private refresh(): void {
    this.app.data.geminiStatus().pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: status => {
        if (this.busy()) return;
        this.status.set(status.configured
          ? { state: status.valid ? 'valid' : 'invalid', label: `${status.valid ? 'Valid' : 'Invalid'} key (${status.masked})` }
          : { state: 'none', label: 'No key configured' });
      },
      error: () => {
        if (!this.busy()) this.status.set({ state: 'invalid', label: 'Unable to check key status' });
      }
    });
  }

  submit(): void {
    const key = this.key.value.trim();
    if (this.busy()) return;
    if (!key) {
      this.feedback.show('Enter a Gemini API key first.', 'err');
      return;
    }
    this.feedback.clear();
    this.busy.set(true);
    this.status.set({ state: 'checking', label: 'Validating API key' });
    this.app.data.rotateGeminiKey(key).pipe(
      takeUntilDestroyed(this.destroy),
      finalize(() => this.busy.set(false))
    ).subscribe({
      next: result => {
        this.status.set({ state: 'valid', label: `Valid key (${result.masked})` });
        this.app.badge('settings', 'saved', 'Saved');
        this.feedback.show('Gemini API key saved.', 'ok');
        this.key.reset();
      },
      error: error => {
        this.app.badge('settings', 'error', 'Save error');
        this.feedback.show(errorMessage(error, 'Failed to save API key.'), 'err');
        this.busy.set(false);
        this.refresh();
      }
    });
  }
}
