import { Pipe, type PipeTransform } from '@angular/core';
import type { Score } from '../../backend/models';
import { ratings } from '../../backend/passage';

@Pipe({ name: 'ratingLabel' })
export class RatingLabelPipe implements PipeTransform {
  transform(score: number | null): string {
    return ratings[score as Score] ?? '';
  }
}
