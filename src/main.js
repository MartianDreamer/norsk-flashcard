import { AppApi } from './api.js';
import { initBackupControls } from './backup.js';
import { hasPendingWrites } from './db.js';
import { initDriveControls } from './drive-controls.js';
import { initPwaUpdates } from './pwa-updates.js';

// The existing view scripts and their inline event handlers share the browser scope.
window.AppApi = AppApi;
initTheme();
initVoice();
initApp();
initScrollHints();
initWordSheetsDragToDismiss();
initWordsStudyCardSwipe();
initReadView();
initBackupControls();
const reviewsSaved = () => !isSyncing && pendingQueue.length === 0;
initDriveControls({ reviewsSaved, inSettings: () => currentTab === 'settings' });
initPwaUpdates({
  hasActiveReview: () => isReadStudyOpen || (hasStartedStudySession && currentIndex < deck.length),
  reloadBlocker() {
    if (!reviewsSaved()) {
      flushQueue();
      return 'Saving reviews. Try again shortly.';
    }
    if (hasPendingWrites() || archiveBusy || document.getElementById('data-file').files.length ||
        document.getElementById('sync-drive').hasAttribute('aria-busy')) {
      return 'Wait for saving or syncing to finish.';
    }
    if (isAddSheetOpen || isReadEditorOpen || document.getElementById('gemini-key-input').value ||
        document.getElementById('archive-label-input').value) {
      return 'Finish editing before updating.';
    }
    return '';
  }
});
