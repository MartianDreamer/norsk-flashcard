import { Component, inject, input, output } from '@angular/core';
import { CloseButton } from '../close-button/close-button.component';
import { SheetDrag } from '../sheet-drag';

@Component({
  selector: '[appEditorSheetHeader]',
  exportAs: 'editorSheetHeader',
  styleUrl: './editor-sheet-header.component.css',
  templateUrl: './editor-sheet-header.component.html',
  imports: [CloseButton],
  hostDirectives: [SheetDrag],
  host: { class: 'add-sheet-header' }
})
export class EditorSheetHeader {
  readonly subtitle = input.required<string>();
  readonly closeLabel = input.required<string>();
  readonly closeId = input<string>();
  readonly dismissed = output<void>();
  private readonly drag = inject(SheetDrag);
  readonly transform = this.drag.transform;
  readonly transition = this.drag.transition;

  constructor() { this.drag.dismiss.subscribe(() => this.dismissed.emit()); }
}
