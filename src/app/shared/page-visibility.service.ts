import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { fromEvent, map } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class PageVisibility {
  private readonly page = inject(DOCUMENT);
  readonly hidden = toSignal(fromEvent(this.page, 'visibilitychange').pipe(map(() => this.page.hidden)), {
    initialValue: this.page.hidden
  });
}
