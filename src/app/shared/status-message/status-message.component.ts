import { Component, input } from '@angular/core';
import type { StatusMessage } from '../status-message.service';

@Component({
  selector: 'div[appStatusMessage]',
  template: '{{ appStatusMessage()?.text }}',
  styleUrl: './status-message.component.css',
  host: {
    class: 'toast',
    role: 'status',
    '[class.hidden]': '!appStatusMessage()?.text',
    '[class.toast-ok]': "appStatusMessage()?.tone === 'ok'",
    '[class.toast-err]': "appStatusMessage()?.tone === 'err'"
  }
})
export class StatusMessageView {
  readonly appStatusMessage = input.required<StatusMessage | null>();
}
