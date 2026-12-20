import { Component } from '@angular/core';

@Component({
  selector: 'button[appCloseButton]',
  styleUrl: './close-button.component.css',
  template: `
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
         stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
      <path d="m6 6 12 12M18 6 6 18"></path>
    </svg>
  `,
  host: { type: 'button', title: 'Close', class: 'btn-sheet-close' }
})
export class CloseButton {}
