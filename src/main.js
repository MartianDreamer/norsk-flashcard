import { AppApi } from './api.js';
import { initBackupControls } from './backup.js';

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
