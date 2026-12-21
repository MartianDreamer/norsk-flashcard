import { Component, input } from '@angular/core';

@Component({
  selector: 'button[appAddButton]',
  styleUrl: './add-button.component.css',
  template: `
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="2.6" stroke-linecap="round" aria-hidden="true">
      <path d="M12 5v14M5 12h14"></path>
    </svg>
    @if (!iconOnly()) { <span>Add</span> }
  `,
  host: { type: 'button', class: 'btn-add-word', '[class.icon-only]': 'iconOnly()' }
})
export class AddButton {
  readonly iconOnly = input(false);
}
