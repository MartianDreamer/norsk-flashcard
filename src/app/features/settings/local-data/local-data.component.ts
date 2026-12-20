import { Component, DestroyRef, ElementRef, Injector, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, defer, finalize, map, switchMap, timer } from 'rxjs';
import { decodeBackup, encodeBackup, exportData, restoreData, validateBackup, workbookData } from '../../../../backend/backup.ts';
import { ReviewQueue } from '../../../data/review-queue.service';
import { errorMessage } from '../../../shared/errors';
import { StatusMessageView } from '../../../shared/status-message/status-message.component';
import { StatusMessages } from '../../../shared/status-message.service';
import { ReloadBlocker } from '../reload-blocker.directive';
import { SegmentedControl, type SegmentOption } from '../../../shared/segmented-control/segmented-control.component';
import { DriveSync } from '../drive-sync.service';

@Component({
  styleUrls: [
    '../../../shared/panel-card.css',
    '../settings-section.css',
    '../data-controls.css',
    '../mini-button.css',
    './local-data.component.css'
  ],
  selector: 'section[appLocalData]',
  providers: [StatusMessages],
  imports: [ReloadBlocker, StatusMessageView, SegmentedControl],
  templateUrl: './local-data.component.html'
})
export class LocalData {
  private readonly destroy = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly reviews = inject(ReviewQueue);
  protected readonly syncModes: readonly SegmentOption<'manual' | 'automatic'>[] = [
    { value: 'manual', label: 'Manual' },
    { value: 'automatic', label: 'Automatic' }
  ];
  readonly drive = inject(DriveSync);
  readonly busy = signal(false);
  protected readonly feedback = inject(StatusMessages);
  protected readonly downloadUrl = signal('');
  protected readonly downloadName = signal('');
  private readonly downloadLink = viewChild.required<ElementRef<HTMLAnchorElement>>('download');

  export(): void {
    if (this.busy()) return;
    this.busy.set(true);
    this.reviews.flush().pipe(
      switchMap(() => exportData()),
      switchMap(data => encodeBackup(data)),
      takeUntilDestroyed(this.destroy),
      finalize(() => this.busy.set(false))
    ).subscribe({
      next: file => {
        const url = URL.createObjectURL(file);
        this.downloadUrl.set(url);
        this.downloadName.set('norsk-flashkort-' + new Date().toISOString().slice(0, 10) + '.jsonl.gz');
        afterNextRender(() => {
          this.downloadLink().nativeElement.click();
          this.feedback.show('Backup exported.', 'ok');
        }, { injector: this.injector });
        timer(1000).subscribe(() => URL.revokeObjectURL(url));
      },
      error: error => this.feedback.show(errorMessage(error, 'Export failed.'), 'err')
    });
  }

  import(input: HTMLInputElement): void {
    const file = input.files?.[0];
    if (!file || this.busy()) return;
    this.busy.set(true);
    const name = file.name.toLowerCase();
    const backup = name.endsWith('.xlsx')
      ? defer(() => import('read-excel-file/universal-single-thread')).pipe(
        switchMap(module => module.default(file)), map(workbookData)
      )
      : name.endsWith('.gz') ? defer(() => decodeBackup(file)) : defer(() => file.text()).pipe(map(text => JSON.parse(text)));
    backup.pipe(
      switchMap(data => {
        validateBackup(data);
        if (!window.confirm('Importing replaces all local words, progress, texts and settings. Export a backup first if needed. Continue?')) {
          return EMPTY;
        }
        return this.reviews.flushBeforeWrite().pipe(switchMap(() => restoreData(data)));
      }),
      finalize(() => { this.busy.set(false); input.value = ''; })
    ).subscribe({
      next: () => window.location.reload(),
      error: error => this.feedback.show(errorMessage(error, 'Import failed.'), 'err')
    });
  }

  formatDate(date: string): string { return new Date(date).toLocaleString(); }
}
