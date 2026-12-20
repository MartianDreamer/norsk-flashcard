import { Component, computed, inject, input } from '@angular/core';
import { AudioPlayer } from '../audio.service';

@Component({
  styleUrl: './speaker.component.css',
  selector: 'span[appSpeaker]',
  host: { '[class.is-loading]': "state() === 'loading'", '[class.is-speaking]': "state() === 'speaking'", 'aria-hidden': 'true' },
  template: `
    @if (state() === 'speaking') {
      <span class="equalizer"><i></i><i></i><i></i></span>
    } @else {
      <svg [attr.width]="small() ? 12 : 14" [attr.height]="small() ? 12 : 14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
        <path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path>
        @if (!small()) { <path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path> }
      </svg>
    }
  `
})
export class Speaker {
  readonly appSpeaker = input.required<string>();
  readonly small = input(false);
  private readonly audio = inject(AudioPlayer);
  readonly state = computed(() => {
    const playback = this.audio.playback();
    return playback && playback.id === this.appSpeaker() ? playback.state : null;
  });
}
