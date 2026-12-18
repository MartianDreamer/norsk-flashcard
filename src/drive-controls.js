import { driveScope, getDriveSyncState, syncDrive } from './drive-sync.js';

const autoSyncKey = 'norsk_flashkort_drive_auto_sync';
const autoInterval = 120_000;
const authorizeMessage = 'Tap Sync now to connect Google Drive.';
const messages = {
  empty: 'There is no data to sync yet.',
  uploaded: 'Saved to Google Drive.',
  changed: 'The earlier copy was synced. Tap Sync now again to save newer edits.',
  current: 'This device and Google Drive are up to date.',
  'restore-pending': 'A Drive copy is ready to restore. It will sync while you’re in Settings, or you can tap Sync now.',
  stale: 'The available copies changed. Tap Sync now to check again.'
};

function requestToken(clientId) {
  const oauth = globalThis.google.accounts.oauth2;
  let timeout;
  return new Promise((resolve, reject) => {
    timeout = setTimeout(() => reject(new Error('Google sign-in timed out. Try again.')), 120_000);
    const client = oauth.initTokenClient({
      client_id: clientId,
      scope: driveScope,
      include_granted_scopes: false,
      callback(response) {
        if (!response.access_token || !oauth.hasGrantedAllScopes(response, driveScope)) {
          reject(new Error('Google Drive access was not granted.'));
          return;
        }
        resolve({ value: response.access_token, expires: Date.now() + Number(response.expires_in) * 1000 });
      },
      error_callback(error) {
        reject(new Error(error.type === 'popup_failed_to_open'
          ? 'Allow the Google sign-in popup and try again.' : 'Google sign-in did not finish. Try again.'));
      }
    });
    client.requestAccessToken({ prompt: 'select_account' });
  }).finally(() => clearTimeout(timeout));
}

export function initDriveControls({ reviewsSaved, inSettings }) {
  const clientId = import.meta.env.VITE_GOOGLE_DRIVE_CLIENT_ID?.trim();
  const syncButton = document.getElementById('sync-drive');
  const modeInput = document.getElementById('drive-sync-mode');
  const modeGroup = document.getElementById('drive-sync-mode-segmented');
  const modeButtons = [...modeGroup.querySelectorAll('.seg-btn')];
  const conflictControls = document.getElementById('drive-conflict');
  const copySelect = document.getElementById('drive-copy');
  const applyButton = document.getElementById('apply-drive-copy');
  const status = document.getElementById('drive-status');
  let token;
  let conflict;
  let running = false;
  let autoTimer;
  let nextCheck = 0;

  if (!clientId) {
    status.textContent = 'Google Drive sync has not been configured for this site.';
    return;
  }

  function selectMode(mode) {
    setSegmentedValue(modeInput.id, mode);
    for (const button of modeButtons) button.tabIndex = button.dataset.value === mode ? 0 : -1;
  }

  const setModeDisabled = disabled => modeButtons.forEach(button => { button.disabled = disabled; });
  const automaticEnabled = () => modeInput.value === 'automatic';
  selectMode(localStorage.getItem(autoSyncKey) === 'true' ? 'automatic' : 'manual');
  const hasToken = () => token && token.expires - Date.now() >= 60_000;
  const canCheck = () => automaticEnabled() && !conflict && !running && !document.hidden && navigator.onLine;
  const canRestoreAutomatically = () => inSettings() && reviewsSaved() && !document.hidden && automaticEnabled() &&
    !document.body.classList.contains('sheet-open') &&
    !document.activeElement?.matches('input[type="text"], input[type="password"], textarea, [contenteditable="true"]');

  function scheduleAutoCheck() {
    clearTimeout(autoTimer);
    if (!canCheck() || !hasToken()) return;
    const untilTokenRefresh = token.expires - 60_000 - Date.now();
    autoTimer = setTimeout(() => {
      if (!canCheck()) return;
      if (!hasToken()) { status.textContent = authorizeMessage; return; }
      if (reviewsSaved()) run({ automatic: true });
      else {
        nextCheck = Date.now() + 5000;
        scheduleAutoCheck();
      }
    }, Math.max(0, Math.min(nextCheck - Date.now(), untilTokenRefresh + 1)));
  }

  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.referrerPolicy = 'strict-origin-when-cross-origin';
  script.async = true;
  script.onload = () => {
    syncButton.disabled = false;
    setModeDisabled(false);
    if (automaticEnabled() && !hasToken()) status.textContent = authorizeMessage;
  };
  script.onerror = () => { status.textContent = 'Google sign-in could not load. Check your connection and reload.'; };
  document.head.append(script);

  getDriveSyncState().then(state => {
    if (state && !status.textContent) status.textContent = `Last synced ${new Date(state.time).toLocaleString()}.`;
  }).catch(() => {});

  async function run({ automatic = false, resolution } = {}) {
    if (running) return;
    if (!reviewsSaved() || (!automatic && !inSettings())) {
      status.textContent = 'Wait for your study results to save, then try again from Settings.';
      return;
    }
    running = true;
    clearTimeout(autoTimer);
    syncButton.disabled = true;
    syncButton.classList.add('is-syncing');
    syncButton.setAttribute('aria-busy', 'true');
    setModeDisabled(true);
    applyButton.disabled = true;
    copySelect.disabled = true;
    status.textContent = 'Syncing with Google Drive…';
    try {
      if (!hasToken() && !automatic) token = await requestToken(clientId);
      const canRestoreNow = automatic ? canRestoreAutomatically : () => inSettings() && reviewsSaved();
      const action = () => {
        if (automatic && (!automaticEnabled() || document.hidden || !navigator.onLine)) return { status: 'paused' };
        if (!hasToken()) return { status: 'authorize' };
        if (!reviewsSaved()) return { status: 'pending-reviews' };
        return syncDrive(token.value, {
          resolution,
          canRestoreNow,
          async applyRestore(restore) {
            if (!canRestoreNow()) return { status: 'restore-pending' };
            document.body.inert = true;
            try { return await restore(); }
            finally { document.body.inert = false; }
          }
        });
      };
      const result = navigator.locks ? await navigator.locks.request('norsk-flashkort-drive-sync', action) : await action();
      if (result.status === 'restored') {
        window.location.reload();
      } else if (result.status === 'authorize') {
        status.textContent = authorizeMessage;
      } else if (result.status === 'pending-reviews') {
        status.textContent = 'Waiting for study results to save.';
      } else if (result.status === 'paused') {
        status.textContent = 'Automatic sync paused.';
      } else if (result.status === 'conflict') {
        conflict = result;
        conflictControls.hidden = false;
        copySelect.replaceChildren(
          new Option('Choose a copy', ''), new Option('This device', 'local'),
          ...result.heads.map(copy => new Option(`Drive · ${new Date(copy.date).toLocaleString()}`, copy.id))
        );
        status.textContent = 'Different copies were found. Choose the copy to use on all devices.';
      } else {
        conflictControls.hidden = true;
        conflict = undefined;
        status.textContent = result.status === 'changed' && automaticEnabled()
          ? 'Saved to Google Drive. Newer edits will sync on the next check.' : messages[result.status];
      }
    } catch (error) {
      if (error.cause === 401 || error.cause === 'account') token = undefined;
      status.textContent = error.message || 'Google Drive sync failed. Try again.';
    } finally {
      running = false;
      nextCheck = Date.now() + autoInterval;
      syncButton.disabled = false;
      syncButton.classList.remove('is-syncing');
      syncButton.removeAttribute('aria-busy');
      setModeDisabled(false);
      copySelect.disabled = false;
      applyButton.disabled = !copySelect.value;
      scheduleAutoCheck();
    }
  }

  syncButton.addEventListener('click', () => run());
  for (const button of modeButtons) {
    button.addEventListener('click', () => {
      if (modeInput.value === button.dataset.value) return;
      selectMode(button.dataset.value);
      localStorage.setItem(autoSyncKey, String(automaticEnabled()));
      if (!conflict && automaticEnabled() && !hasToken()) status.textContent = authorizeMessage;
      else if (status.textContent === authorizeMessage) status.textContent = '';
      scheduleAutoCheck();
    });
  }
  modeGroup.addEventListener('keydown', event => {
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
    const next = modeButtons.find(button => button !== event.target);
    if (!next || next.disabled) return;
    event.preventDefault();
    next.focus();
    next.click();
  });
  document.addEventListener('visibilitychange', scheduleAutoCheck);
  window.addEventListener('online', scheduleAutoCheck);
  window.addEventListener('offline', scheduleAutoCheck);
  window.addEventListener('storage', event => {
    if (event.key !== autoSyncKey) return;
    selectMode(event.newValue === 'true' ? 'automatic' : 'manual');
    scheduleAutoCheck();
  });
  copySelect.addEventListener('change', () => { applyButton.disabled = !copySelect.value; });
  applyButton.addEventListener('click', () => {
    if (!conflict || !copySelect.value) return;
    if (copySelect.value !== 'local' && !window.confirm('Replace the data on this device with the selected Drive copy?')) return;
    run({ resolution: { key: conflict.key, copy: copySelect.value } });
  });
}
