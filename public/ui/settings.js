/* Study & Audio Settings */
const ANIM_SPEED_SCALES = Object.freeze({ fast: 1, default: 1.55, slow: 2.35 });
const REVEAL_TIMER_PRESETS = ['0', '5', '10', '15', '20'];
const THEME_STORAGE_KEY = 'norsk_flashcard_theme_mode';
const normalizeThemeMode = (mode) => {
  const m = String(mode || 'system').trim().toLowerCase();
  return (m === 'light' || m === 'dark' || m === 'system') ? m : 'system';
};
let currentThemeMode = 'system';
let systemThemeMql = null;

const resolveTheme = (mode) => {
  const next = normalizeThemeMode(mode);
  if (next === 'light' || next === 'dark') return next;
  const prefersDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  return prefersDark ? 'dark' : 'light';
};

const applyThemeMode = (mode, persistLocal = true) => {
  currentThemeMode = normalizeThemeMode(mode);
  const resolved = resolveTheme(currentThemeMode);
  document.documentElement.dataset.themeMode = currentThemeMode;
  document.documentElement.dataset.theme = resolved;
  if (persistLocal) {
    try { localStorage.setItem(THEME_STORAGE_KEY, currentThemeMode); } catch (_) {}
  }
  const hiddenEl = document.getElementById('theme-mode');
  if (hiddenEl) hiddenEl.value = currentThemeMode;
  if (typeof syncSegmentedControl === 'function') {
    syncSegmentedControl('theme-mode-segmented', currentThemeMode);
  }
};

const initTheme = () => {
  let saved = 'system';
  try {
    saved = localStorage.getItem(THEME_STORAGE_KEY) || document.documentElement.dataset.themeMode || 'system';
  } catch (_) {}
  applyThemeMode(saved, false);

  if (window.matchMedia) {
    systemThemeMql = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemChange = () => {
      if (currentThemeMode === 'system') {
        document.documentElement.dataset.theme = resolveTheme('system');
      }
    };
    if (typeof systemThemeMql.addEventListener === 'function') {
      systemThemeMql.addEventListener('change', handleSystemChange);
    } else if (typeof systemThemeMql.addListener === 'function') {
      systemThemeMql.addListener(handleSystemChange);
    }
  }
};

const selectThemeMode = (mode) => {
  const next = normalizeThemeMode(mode);
  const el = document.getElementById('theme-mode');
  if (el && el.value === next && currentThemeMode === next) return;
  applyThemeMode(next, true);
  saveSettings();
};
const isValidAnimSpeed = (speed) => speed === 'fast' || speed === 'slow' || speed === 'default';
const normalizeAnimSpeed = (speed) => (isValidAnimSpeed(speed) ? speed : 'default');

let currentAnimSpeed = 'default';
let geminiKeyBusy = false;
let geminiToastTimer;
let archiveBusy = false;
/** sheetName -> 'restore' | 'delete' (pending inline confirmation) */
const archiveConfirmState = new Map();

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const showSettingsToast = (toastId, msg, isError) => {
  const toast = document.getElementById(toastId);
  if (!toast) return;
  if (toastId === 'gemini-key-toast') clearTimeout(geminiToastTimer);
  toast.className = `toast ${isError ? 'toast-err' : 'toast-ok'}`;
  toast.innerText = msg;
  toast.classList.remove('hidden');
  if (toastId === 'gemini-key-toast' && !isError) {
    geminiToastTimer = setTimeout(() => {
      toast.classList.add('is-fading');
      geminiToastTimer = setTimeout(() => toast.classList.add('hidden'), 300);
    }, 3000);
  }
};

const isToggleOn = id => document.getElementById(id).value === 'on';

const selectToggle = (id, value) => {
  setSegmentedValue(id, value);
  if (id === 'swipe-enabled') onSwipeSettingChange();
  else saveSettings();
};

const isSwipeSoundEnabled = () => isToggleOn('swipe-sound');
const isSwipeEnabled = () => isToggleOn('swipe-enabled');
const normalizeCardFrontMode = (mode) => (mode === 'norwegian' || mode === 'mixed' ? mode : 'english');
const normalizeMixedNorskPercent = (pct) => {
  const s = String(pct || '30').trim();
  return s === '50' || s === '70' ? s : '30';
};
const getCardFrontMode = () => normalizeCardFrontMode(document.getElementById('card-front-mode')?.value);
const isNorskFrontEnabled = () => getCardFrontMode() !== 'english';
const getNorskFrontPercent = () => {
  const mode = getCardFrontMode();
  if (mode === 'norwegian') return 100;
  if (mode === 'mixed') return parseInt(normalizeMixedNorskPercent(document.getElementById('norsk-front-percent')?.value), 10);
  return 0;
};

const updateCardFrontUI = () => {
  const mode = getCardFrontMode();
  const pct = normalizeMixedNorskPercent(document.getElementById('norsk-front-percent')?.value);
  syncSegmentedControl('card-front-mode-segmented', mode);
  syncSegmentedControl('norsk-front-percent-segmented', pct);
  document.getElementById('card-front-mixed-row')?.classList.toggle('hidden', mode !== 'mixed');
};

const syncSwipeSoundRowState = () => {
  document.getElementById('swipe-sound-row')?.classList.toggle('is-muted', !isSwipeEnabled());
};

const getDefaultSpeechRate = () => {
  const el = document.getElementById('default-rate');
  const rate = el ? parseFloat(el.value) : 1.0;
  return isFinite(rate) && rate > 0 ? rate : 1.0;
};

const getEffectiveSpeechRate = () => {
  if (currentTab === 'read' && typeof activeReadStudyCard !== 'undefined' && activeReadStudyCard) {
    return customRateOf(activeReadStudyCard) ?? getDefaultSpeechRate();
  }
  return customRateOf(deck[currentIndex]) ?? getDefaultSpeechRate();
};

const syncDefaultRateTicks = (rate) => {
  const ticksWrap = document.getElementById('default-rate-ticks');
  if (!ticksWrap) return;
  const rNum = parseFloat(rate);
  for (const btn of ticksWrap.querySelectorAll('.rate-tick-btn')) {
    const t = parseFloat(btn.getAttribute('data-rate'));
    btn.classList.toggle('active', isFinite(rNum) && Math.abs(t - rNum) < 0.01);
  }
};

const setDefaultRatePreset = (rate) => {
  const defSlider = document.getElementById('default-rate');
  if (defSlider) defSlider.value = String(rate);
  onDefaultRateChange(rate);
};

const updateDefaultRateUI = () => {
  const defSlider = document.getElementById('default-rate');
  const defRate = getDefaultSpeechRate();
  const badge = document.getElementById('default-rate-badge');
  if (badge) badge.innerText = formatRate(defRate);
  if (defSlider) updateSliderFill(defSlider);
  syncDefaultRateTicks(defRate);
  if (deck[currentIndex]) syncWordRateUI(deck[currentIndex]);
};

const applyAnimSpeed = (speed) => {
  currentAnimSpeed = normalizeAnimSpeed(speed);
  document.documentElement.style.setProperty('--anim-scale', String(ANIM_SPEED_SCALES[currentAnimSpeed]));
};

const getRevealTimerSeconds = () => {
  const val = String(document.getElementById('reveal-timer')?.value ?? '0').trim();
  return REVEAL_TIMER_PRESETS.includes(val) ? parseInt(val, 10) : 0;
};

const applyRevealTimerToUI = (val) => {
  const raw = String(val || '0').trim();
  const secStr = REVEAL_TIMER_PRESETS.includes(raw) ? raw : '0';
  const hiddenEl = document.getElementById('reveal-timer');
  if (hiddenEl) hiddenEl.value = secStr;
  syncSegmentedControl('reveal-timer-segmented', secStr);
};

const applySettingsToUI = (settings) => {
  if (!settings) return;
  for (const [key, id] of Object.entries({
    autoSpeak: 'auto-speak', browserTts: 'browser-tts',
    swipeEnabled: 'swipe-enabled', swipeSound: 'swipe-sound'
  })) {
    setSegmentedValue(id, settings[key] ? 'on' : 'off');
  }
  if (settings.defaultRate) {
    const r = parseFloat(settings.defaultRate);
    if (isFinite(r) && r >= 0.5 && r <= 1.5) {
      document.getElementById('default-rate').value = String(r);
    }
  }
  if (settings.cardLimit) {
    setSegmentedValue('card-limit', settings.cardLimit);
  }
  if (settings.animSpeed) {
    setSegmentedValue('anim-speed', settings.animSpeed);
    applyAnimSpeed(settings.animSpeed);
  }
  if (typeof settings.revealTimer !== 'undefined') {
    applyRevealTimerToUI(settings.revealTimer);
  }
  if (typeof settings.cardFrontMode === 'string') {
    const modeEl = document.getElementById('card-front-mode');
    if (modeEl) modeEl.value = normalizeCardFrontMode(settings.cardFrontMode);
  }
  if (typeof settings.norskFrontPercent !== 'undefined') {
    const pctEl = document.getElementById('norsk-front-percent');
    if (pctEl) pctEl.value = normalizeMixedNorskPercent(settings.norskFrontPercent);
  }
  if (typeof settings.themeMode === 'string') {
    applyThemeMode(settings.themeMode, true);
  }
  if (typeof settings.readMaxPhraseLen !== 'undefined') {
    setSegmentedValue('read-max-phrase-len', normalizeReadMaxPhraseLen(settings.readMaxPhraseLen));
  }
  setSegmentedValue('read-hold-speed', settings.readHoldSpeed ?? 'normal');
  setSegmentedValue('read-layout', settings.readLayout ?? 'continuous');
  setSegmentedValue('read-font', settings.readFont ?? 'system');
  setSegmentedValue('read-font-size', settings.readFontSize ?? '17');
  setSegmentedValue('daily-word-goal', settings.dailyWordGoal);
  setSegmentedValue('daily-review-goal', settings.dailyReviewGoal);
  syncSwipeSoundRowState();
  updateDefaultRateUI();
  updateCardFrontUI();
};

const selectRevealTimer = (val) => {
  const hiddenEl = document.getElementById('reveal-timer');
  const next = REVEAL_TIMER_PRESETS.includes(String(val)) ? String(val) : '0';
  syncSegmentedControl('reveal-timer-segmented', next);
  if (hiddenEl && hiddenEl.value === next) return;
  if (hiddenEl) hiddenEl.value = next;
  saveSettings();
};

const selectCardLimit = (val) => {
  const el = document.getElementById('card-limit');
  const next = String(val);
  if (el && el.value === next) return;
  if (el) el.value = next;
  syncSegmentedControl('card-limit-segmented', next);
  onLimitChange();
};

const selectAnimSpeed = (speed) => {
  const el = document.getElementById('anim-speed');
  const next = normalizeAnimSpeed(speed);
  if (el && el.value === next) return;
  if (el) el.value = next;
  syncSegmentedControl('anim-speed-segmented', next);
  onAnimSpeedChange();
};

const saveSettings = (patch) => {
  setSyncBadge('syncing', 'Saving', 'settings');
  AppApi.saveAppSettings(patch ?? {
    autoSpeak: isToggleOn('auto-speak'),
    browserTts: isToggleOn('browser-tts'),
    swipeEnabled: isSwipeEnabled(),
    swipeSound: isSwipeSoundEnabled(),
    defaultRate: document.getElementById('default-rate').value,
    cardLimit: document.getElementById('card-limit').value,
    animSpeed: document.getElementById('anim-speed').value,
    revealTimer: String(getRevealTimerSeconds()),
    cardFrontMode: getCardFrontMode(),
    norskFrontPercent: normalizeMixedNorskPercent(document.getElementById('norsk-front-percent')?.value),
    themeMode: normalizeThemeMode(document.getElementById('theme-mode')?.value || currentThemeMode),
    readMaxPhraseLen: normalizeReadMaxPhraseLen(document.getElementById('read-max-phrase-len')?.value),
    readHoldSpeed: document.getElementById('read-hold-speed').value,
    readLayout: document.getElementById('read-layout').value,
    readFont: document.getElementById('read-font').value,
    readFontSize: document.getElementById('read-font-size').value
  })
    .then(() => {
      setSyncBadge('saved', 'Saved', 'settings');
      if (patch) refreshAchievements();
    })
    .catch(() => setSyncBadge('error', 'Setting error', 'settings'));
};

const selectDailyGoal = (id, goal) => {
  setSegmentedValue(id, goal);
  const key = id === 'daily-word-goal' ? 'dailyWordGoal' : 'dailyReviewGoal';
  saveSettings({ [key]: goal });
};

const normalizeReadMaxPhraseLen = (val) => {
  const n = parseInt(String(val ?? '3').trim(), 10);
  return (Number.isFinite(n) && n >= 1 && n <= 4) ? String(n) : '3';
};

const getReadMaxPhraseLen = () => {
  return parseInt(normalizeReadMaxPhraseLen(document.getElementById('read-max-phrase-len')?.value), 10);
};

const selectReadMaxPhraseLen = (val) => {
  const next = normalizeReadMaxPhraseLen(val);
  const hiddenEl = document.getElementById('read-max-phrase-len');
  if (hiddenEl && hiddenEl.value === next) return;
  setSegmentedValue('read-max-phrase-len', next);
  saveSettings();
  if (typeof onReadMaxPhraseLenChanged === 'function') {
    onReadMaxPhraseLenChanged();
  }
};

const selectReadOption = (id, value) => {
  if (document.getElementById(id).value === value) return;
  setSegmentedValue(id, value);
  saveSettings();
};

const selectReadHoldSpeed = (speed) => {
  setSegmentedValue('read-hold-speed', speed);
  saveSettings();
};

const selectCardFrontMode = (mode) => {
  const next = normalizeCardFrontMode(mode);
  const el = document.getElementById('card-front-mode');
  if (el && el.value === next) return;
  if (el) el.value = next;
  updateCardFrontUI();
  if (typeof reassignRemainingDeckFrontLang === 'function') {
    reassignRemainingDeckFrontLang();
  }
  saveSettings();
};

const selectMixedNorskPercent = (pct) => {
  const next = normalizeMixedNorskPercent(pct);
  const el = document.getElementById('norsk-front-percent');
  if (el && el.value === next) return;
  if (el) el.value = next;
  updateCardFrontUI();
  if (typeof reassignRemainingDeckFrontLang === 'function') {
    reassignRemainingDeckFrontLang();
  }
  saveSettings();
};

const onSwipeSettingChange = () => {
  const cardEl = document.getElementById('flashcard');
  cardEl?.classList.toggle('swipe-ready', isRevealed && isSwipeEnabled());
  syncSwipeSoundRowState();
  saveSettings();
};

const onAnimSpeedChange = () => {
  applyAnimSpeed(document.getElementById('anim-speed').value);
  saveSettings();
};

const onDefaultRateInput = (val) => {
  const defSlider = document.getElementById('default-rate');
  const badge = document.getElementById('default-rate-badge');
  if (badge) badge.innerText = formatRate(val);
  if (defSlider) updateSliderFill(defSlider);
  syncDefaultRateTicks(val);
  if (deck[currentIndex] && !deck[currentIndex].customRate) {
    syncWordRateUI(deck[currentIndex]);
  }
};

const onDefaultRateChange = (val) => {
  onDefaultRateInput(val);
  saveSettings();
};

const onLimitChange = () => {
  clearPrefetchedNextDeck();
  saveSettings();
  loadDeck();
};

/* Gemini API Key Management */
const setGeminiKeyStatusDot = (state, label) => {
  const dot = document.getElementById('gemini-key-status-dot');
  if (!dot) return;
  dot.className = `api-status-dot ${state}`;
  dot.setAttribute('aria-label', label);
  dot.setAttribute('title', label);
};

const refreshGeminiKeyStatus = () => {
  setGeminiKeyStatusDot('checking', 'Checking API key');
  AppApi.getGeminiApiKeyStatus()
    .then((status) => {
      if (status?.configured && status.valid) {
        setGeminiKeyStatusDot('valid', `Valid key (${status.masked})`);
      } else if (status?.configured) {
        setGeminiKeyStatusDot('invalid', `Invalid key (${status.masked})`);
      } else {
        setGeminiKeyStatusDot('none', 'No key configured');
      }
    })
    .catch(() => setGeminiKeyStatusDot('invalid', 'Unable to check key status'));
};

const handleRotateGeminiKey = () => {
  if (geminiKeyBusy) return;
  const input = document.getElementById('gemini-key-input');
  const btn = document.getElementById('gemini-key-btn');
  const toast = document.getElementById('gemini-key-toast');
  const newKey = input ? input.value.trim() : '';

  if (!newKey) {
    showSettingsToast('gemini-key-toast', 'Enter a Gemini API key first.', true);
    input?.focus();
    return;
  }

  clearTimeout(geminiToastTimer);
  toast?.classList.add('hidden');
  geminiKeyBusy = true;
  setGeminiKeyStatusDot('checking', 'Validating API key');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Saving...';
  }

  setSyncBadge('syncing', 'Saving', 'settings');
  AppApi.rotateGeminiApiKey(newKey)
    .then((res) => {
      geminiKeyBusy = false;
      setSyncBadge('saved', 'Saved', 'settings');
      if (btn) {
        btn.disabled = false;
        btn.innerText = 'Submit';
      }
      if (input) input.value = '';
      setGeminiKeyStatusDot('valid', `Valid key${res?.masked ? ` (${res.masked})` : ''}`);
      showSettingsToast('gemini-key-toast', 'Gemini API key saved.', false);
    })
    .catch((err) => {
      geminiKeyBusy = false;
      setSyncBadge('error', 'Save error', 'settings');
      if (btn) {
        btn.disabled = false;
        btn.innerText = 'Submit';
      }
      refreshGeminiKeyStatus();
      showSettingsToast('gemini-key-toast', err?.message || 'Failed to save API key.', true);
    });
};

/* Progress Archive UI & Actions */
const archiveActionButton = (sheetName, cls, handler, label) => [
  `<button type="button" class="btn-mini ${cls}" ${archiveBusy ? 'disabled' : ''}`,
  ` data-sheet="${escapeHtml(sheetName)}" onclick="${handler}">${label}</button>`
].join('');

const archiveActionsHtml = (sheetName, mode) => {
  const sheetArg = "this.getAttribute('data-sheet')";
  const cancel = archiveActionButton(sheetName, 'btn-mini-neutral', `setArchiveConfirm(${sheetArg}, null)`, 'Cancel');

  if (mode === 'restore') {
    return [
      archiveActionButton(sheetName, 'btn-mini-restore', `confirmRestoreArchive(${sheetArg}, 'replace')`, 'Replace Current'),
      archiveActionButton(sheetName, 'btn-mini-merge', `confirmRestoreArchive(${sheetArg}, 'merge')`, 'Merge'),
      cancel
    ].join('');
  }
  if (mode === 'delete') {
    return [
      archiveActionButton(sheetName, 'btn-mini-danger-solid', `confirmDeleteArchive(${sheetArg})`, 'Confirm Delete'),
      cancel
    ].join('');
  }
  return [
    archiveActionButton(sheetName, 'btn-mini-restore', `setArchiveConfirm(${sheetArg}, 'restore')`, 'Restore'),
    archiveActionButton(sheetName, 'btn-mini-delete', `setArchiveConfirm(${sheetArg}, 'delete')`, 'Delete')
  ].join('');
};

const renderArchiveUI = () => {
  const descEl = document.getElementById('active-progress-desc');
  const listEl = document.getElementById('archive-list');
  const archiveBtn = document.getElementById('archive-btn');
  if (!descEl || !listEl) return;

  const count = Number(progressSummary.activeReviews) || 0;
  descEl.innerText = `Active progress: ${count}${count === 1 ? ' review' : ' reviews'}`;
  if (archiveBtn) {
    archiveBtn.disabled = archiveBusy || count === 0;
  }

  const archives = Array.isArray(progressSummary.archives) ? progressSummary.archives : [];
  if (archives.length === 0) {
    listEl.innerHTML = '<div class="archive-empty">No archived progress yet.</div>';
    return;
  }

  listEl.innerHTML = archives.map((item) => {
    const sName = item.sheetName;
    const mode = archiveConfirmState.get(sName) ?? null;
    const reviewWord = item.reviewCount === 1 ? ' review' : ' reviews';
    return [
      '<div class="archive-item">',
      '<div class="archive-item-top">',
      '<div>',
      `<div class="archive-name">${escapeHtml(item.label || sName)}</div>`,
      `<div class="archive-meta">${escapeHtml(sName)} · ${item.reviewCount}${reviewWord}</div>`,
      '</div>',
      '</div>',
      `<div class="archive-actions">${archiveActionsHtml(sName, mode)}</div>`,
      '</div>'
    ].join('');
  }).join('');
};

const setArchiveConfirm = (sheetName, state) => {
  if (!sheetName) return;
  if (state) {
    archiveConfirmState.set(sheetName, state);
  } else {
    archiveConfirmState.delete(sheetName);
  }
  renderArchiveUI();
};

const refreshProgressSummary = () => {
  setSyncBadge('syncing', 'Loading...', 'settings');
  AppApi.getProgressSummary()
    .then((summary) => {
      setSyncBadge('saved', 'Synced', 'settings');
      if (summary) {
        progressSummary = summary;
        renderArchiveUI();
      }
    })
    .catch(() => setSyncBadge('error', 'Load error', 'settings'));
};

const handleArchiveProgress = () => {
  if (archiveBusy) return;
  const labelInput = document.getElementById('archive-label-input');
  const customLabel = labelInput ? labelInput.value.trim() : '';
  const btn = document.getElementById('archive-btn');
  const toast = document.getElementById('archive-toast');
  toast?.classList.add('hidden');

  archiveBusy = true;
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span class="spinner"></span> Archiving...';
  }
  renderArchiveUI();
  setSyncBadge('syncing', 'Archiving...', 'settings');

  const runArchive = () => {
    AppApi.archiveProgress(customLabel)
      .then((res) => {
        archiveBusy = false;
        if (btn) btn.innerText = 'Archive';
        if (labelInput) labelInput.value = '';
        archiveConfirmState.clear();
        clearPrefetchedNextDeck();
        invalidateWordsCache();

        if (res?.summary) progressSummary = res.summary;
        renderArchiveUI();

        if (Array.isArray(res?.cards)) renderLoadedDeck(res.cards);
        setSyncBadge('saved', 'Saved', 'settings');
        updateSyncUI();
        showSettingsToast(
          'archive-toast',
          `Archived ${res ? res.archivedCount : 0} reviews to "${res ? res.archiveName : ''}".`,
          false
        );
      })
      .catch((err) => {
        archiveBusy = false;
        if (btn) btn.innerText = 'Archive';
        renderArchiveUI();
        updateSyncUI();
        showSettingsToast('archive-toast', err?.message || 'Failed to archive progress.', true);
      });
  };

  if (pendingQueue.length > 0 || isSyncing) {
    flushQueue(runArchive);
  } else {
    runArchive();
  }
};

const confirmRestoreArchive = (sheetName, mode) => {
  if (archiveBusy || !sheetName) return;
  document.getElementById('archive-toast')?.classList.add('hidden');

  archiveBusy = true;
  renderArchiveUI();
  setSyncBadge('syncing', 'Restoring...', 'settings');

  AppApi.restoreProgressArchive(sheetName, mode)
    .then((res) => {
      archiveBusy = false;
      archiveConfirmState.delete(sheetName);
      clearPrefetchedNextDeck();
      invalidateWordsCache();

      if (res?.summary) progressSummary = res.summary;
      renderArchiveUI();

      if (Array.isArray(res?.cards)) renderLoadedDeck(res.cards);
      setSyncBadge('saved', 'Saved', 'settings');
      updateSyncUI();
      const actionWord = mode === 'merge' ? 'Merged' : 'Restored';
      showSettingsToast(
        'archive-toast',
        `${actionWord} ${res ? res.restoredCount : 0} reviews from "${sheetName}".`,
        false
      );
    })
    .catch((err) => {
      archiveBusy = false;
      renderArchiveUI();
      updateSyncUI();
      showSettingsToast('archive-toast', err?.message || 'Failed to restore archive.', true);
    });
};

const confirmDeleteArchive = (sheetName) => {
  if (archiveBusy || !sheetName) return;
  document.getElementById('archive-toast')?.classList.add('hidden');

  archiveBusy = true;
  renderArchiveUI();
  setSyncBadge('syncing', 'Deleting...', 'settings');

  AppApi.deleteProgressArchive(sheetName)
    .then((res) => {
      archiveBusy = false;
      archiveConfirmState.delete(sheetName);
      if (res?.summary) progressSummary = res.summary;
      renderArchiveUI();
      setSyncBadge('saved', 'Saved', 'settings');
      updateSyncUI();
      showSettingsToast('archive-toast', `Deleted archive "${sheetName}".`, false);
    })
    .catch((err) => {
      archiveBusy = false;
      renderArchiveUI();
      updateSyncUI();
      showSettingsToast('archive-toast', err?.message || 'Failed to delete archive.', true);
    });
};
