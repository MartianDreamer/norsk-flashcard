import { Component, effect, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { finalize, map, switchMap, type Observable } from 'rxjs';
import { AppState } from '../../../data/app-state.service';
import { ReviewQueue } from '../../../data/review-queue.service';
import type { Progress } from '../../../../backend/models';
import { errorMessage } from '../../../shared/errors';
import { StatusMessageView } from '../../../shared/status-message/status-message.component';
import { StatusMessages } from '../../../shared/status-message.service';
import { ReloadBlocker } from '../reload-blocker.directive';
import { StudySession } from '../../study/study-session.service';

@Component({
  styleUrls: [
    '../../../shared/panel-card.css',
    '../settings-section.css',
    '../data-controls.css',
    '../mini-button.css',
    './archives.component.css'
  ],
  selector: 'section[appArchives]',
  providers: [StatusMessages],
  imports: [ReloadBlocker, StatusMessageView, ReactiveFormsModule],
  templateUrl: './archives.component.html'
})
export class Archives {
  private readonly app = inject(AppState);
  private readonly study = inject(StudySession);
  private readonly reviews = inject(ReviewQueue);
  readonly progress = signal<Progress>({ activeReviews: 0, archives: [] });
  readonly label = new FormControl('', { nonNullable: true });
  protected readonly draft = toSignal(this.label.valueChanges, { initialValue: '' });
  readonly busy = signal(false);
  protected readonly feedback = inject(StatusMessages);
  readonly confirmations = signal<Record<string, 'restore' | 'delete'>>({});

  constructor() {
    effect(onCleanup => {
      this.app.activityRevision();
      const load = this.app.data.progress().subscribe({
        next: progress => this.progress.set(progress),
        error: () => this.app.badge('settings', 'error', 'Load error')
      });
      onCleanup(() => load.unsubscribe());
    });
  }

  confirm(name: string, mode?: 'restore' | 'delete'): void {
    this.confirmations.update(previous => {
      const next = { ...previous };
      if (mode) next[name] = mode;
      else delete next[name];
      return next;
    });
  }

  archive(): void {
    this.run(this.app.data.archive(this.label.value.trim()).pipe(map(result => {
      this.label.reset();
      this.confirmations.set({});
      this.reviewDeck(result.cards);
      this.progress.set(result.summary);
      return `Archived ${result.archivedCount} reviews to "${result.archiveName}".`;
    })));
  }

  restore(name: string, mode: 'merge' | 'replace'): void {
    this.run(this.app.data.restoreArchive(name, mode).pipe(map(result => {
      this.confirm(name);
      this.reviewDeck(result.cards);
      this.progress.set(result.summary);
      return `${mode === 'merge' ? 'Merged' : 'Restored'} ${result.restoredCount} reviews from "${name}".`;
    })));
  }

  remove(name: string): void {
    this.run(this.app.data.deleteArchive(name).pipe(map(result => {
      this.progress.set(result.summary);
      this.confirm(name);
      return `Deleted archive "${name}".`;
    })));
  }

  private reviewDeck(cards: Parameters<StudySession['setDeck']>[0]): void {
    this.study.setDeck(cards);
    this.app.vocabularyRevision.update(n => n + 1);
  }

  private run(work: Observable<string>): void {
    if (this.busy()) return;
    this.feedback.clear();
    this.busy.set(true);
    this.reviews.flushBeforeWrite().pipe(
      switchMap(() => work),
      finalize(() => this.busy.set(false))
    ).subscribe({
      next: message => {
        this.feedback.show(message, 'ok');
        this.app.badge('settings', 'saved', 'Saved');
      },
      error: error => {
        this.feedback.show(errorMessage(error, 'Progress could not be saved.'), 'err');
      }
    });
  }
}
