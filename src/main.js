import { AppApi } from './api.js';
import { initBackupControls } from './backup.js';
import { initDriveControls } from './drive-controls.js';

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
initDriveControls({
  reviewsSaved: () => !isSyncing && pendingQueue.length === 0,
  inSettings: () => currentTab === 'settings'
});
