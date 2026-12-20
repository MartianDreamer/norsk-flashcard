import { Component, output } from '@angular/core';
import type { Score } from '../../../backend/models';

@Component({
  styleUrl: './rating-buttons.component.css',
  selector: 'div[appRatingButtons]',
  host: { class: 'rating-grid', role: 'group', 'aria-label': 'Rate your recall' },
  templateUrl: './rating-buttons.component.html'
})
export class RatingButtons {
  readonly rating = output<Score>();
}
