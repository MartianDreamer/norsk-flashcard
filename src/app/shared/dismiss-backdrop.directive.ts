import { Directive, ElementRef, inject } from '@angular/core';

@Directive({
  selector: 'dialog[appDismissBackdrop]',
  host: { '(click)': 'dismiss($event)' }
})
export class DismissBackdrop {
  private readonly dialog = inject<ElementRef<HTMLDialogElement>>(ElementRef).nativeElement;

  protected dismiss(event: MouseEvent): void {
    if (event.target === this.dialog) this.dialog.close();
  }
}
