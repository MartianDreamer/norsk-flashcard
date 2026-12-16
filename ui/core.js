/* Shared Application State */
let currentTab = 'study';
let deck = [];
let currentIndex = 0;
let isRevealed = false;
let isTransitioning = false;
const pendingQueue = [];
let isSyncing = false;
const flushCallbacks = [];
let prefetchedNextDeck = null;

const setPrefetchedNextDeck = (cards) => {
  prefetchedNextDeck = Array.isArray(cards) && cards.length > 0 ? cards : null;
};

const clearPrefetchedNextDeck = () => {
  prefetchedNextDeck = null;
};

let progressSummary = { activeReviews: 0, archives: [] };
let isAddSheetOpen = false;
let isWordDetailOpen = false;
let isReadStudyOpen = false;

const syncSheetOpenBodyClass = () => {
  document.body.classList.toggle(
    'sheet-open',
    isAddSheetOpen ||
    (currentTab === 'words' && isWordDetailOpen) ||
    (currentTab === 'read' && isReadStudyOpen)
  );
};

/* Shared Formatting & UI Helpers */
const escapeHtml = (str) => String(str || '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const parseExampleField = (raw) => {
  const lines = String(raw || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  return {
    norsk: lines[0] || '',
    translation: lines.slice(1).join(' ')
  };
};

const SAVED_DOT_MS = 1500;
const syncDotTimers = new Map();

/**
 * Shows save state as a dot on the nav tab where the save happened. `tab` is required.
 * The green "saved" dot flashes briefly and then hides itself.
 */
const setSyncBadge = (state, text, tab) => {
  if (!tab) return;
  const btn = document.getElementById(`tab-${tab}`);
  const dot = btn?.querySelector('.tab-sync-dot');
  if (!dot) return;
  clearTimeout(syncDotTimers.get(tab));
  syncDotTimers.delete(tab);
  dot.classList.remove('is-saved', 'is-syncing', 'is-error');
  if (state === 'syncing') dot.classList.add('is-syncing');
  else if (state === 'error') dot.classList.add('is-error');
  else if (state === 'saved') {
    dot.classList.add('is-saved');
    syncDotTimers.set(tab, setTimeout(() => {
      dot.classList.remove('is-saved');
      syncDotTimers.delete(tab);
    }, SAVED_DOT_MS));
  }
  if (text) btn.title = text;
};

const pulseButton = (el) => {
  if (!el) return;
  el.classList.add('is-pressed');
  setTimeout(() => el.classList.remove('is-pressed'), 130);
};

const formatRate = (val) => {
  let r = parseFloat(val);
  if (!isFinite(r) || r <= 0) r = 1.0;
  return `${r.toFixed(2)}x`;
};

/** Returns the card's per-word speech rate, or null when it uses the default. */
const customRateOf = (card) =>
  card?.customRate && isFinite(card.customRate) && card.customRate > 0
    ? Number(card.customRate)
    : null;

const CATEGORY_BADGE_CLASSES = new Map([
  ['noun', 'badge-noun'],
  ['verb', 'badge-verb'],
  ['adjective', 'badge-adjective'],
  ['misc', 'badge-misc']
]);

const getCategoryBadgeClass = (cat) =>
  CATEGORY_BADGE_CLASSES.get(String(cat || '').trim().toLowerCase()) ?? 'badge-type';

const CATEGORY_SHORT_LABELS = new Map([
  ['adjective', 'Adj'],
  ['noun', 'Noun'],
  ['verb', 'Verb'],
  ['misc', 'Misc']
]);

const getCategoryShortLabel = (cat) =>
  CATEGORY_SHORT_LABELS.get(String(cat || '').trim().toLowerCase()) ?? (cat || '');

const syncSegmentedControl = (containerId, val) => {
  const container = document.getElementById(containerId);
  if (!container) return;
  const target = val == null ? '' : String(val);
  for (const btn of container.querySelectorAll('.seg-btn')) {
    const isActive = btn.getAttribute('data-value') === target;
    btn.classList.toggle('active', isActive);
    btn.setAttribute('aria-checked', isActive ? 'true' : 'false');
  }
};

const setSegmentedValue = (inputId, val) => {
  const el = document.getElementById(inputId);
  if (!el) return;
  const target = val == null ? '' : String(val);
  el.value = target;
  syncSegmentedControl(`${inputId}-segmented`, target);
};

const updateSliderFill = (inputEl) => {
  if (!inputEl) return;
  const min = parseFloat(inputEl.min) || 0.5;
  const max = parseFloat(inputEl.max) || 1.5;
  let val = parseFloat(inputEl.value);
  if (!isFinite(val)) val = 1.0;
  const pct = Math.min(100, Math.max(0, ((val - min) / (max - min)) * 100));
  inputEl.style.setProperty('--fill', `${pct.toFixed(1)}%`);
};

/* Custom pointer-driven range slider that snaps to `step` */
class DraggableSlider {
  static THUMB_RADIUS = 9;

  #dragging = false;
  #el;
  #onLive;
  #onCommit;
  #min;
  #max;
  #step;

  constructor(inputEl, onLive, onCommit) {
    this.#el = inputEl;
    this.#onLive = onLive;
    this.#onCommit = onCommit;
    this.#min = parseFloat(inputEl.min) || 0.5;
    this.#max = parseFloat(inputEl.max) || 1.5;
    this.#step = parseFloat(inputEl.step) || 0.05;

    updateSliderFill(inputEl);
    inputEl.addEventListener('pointerdown', (e) => this.#onDown(e));
    inputEl.addEventListener('pointermove', (e) => this.#onMove(e));
    inputEl.addEventListener('pointerup', (e) => this.#end(e));
    inputEl.addEventListener('pointercancel', (e) => this.#end(e));
  }

  #valueFromClientX(clientX) {
    const rect = this.#el.getBoundingClientRect();
    const thumb = DraggableSlider.THUMB_RADIUS;
    const usable = Math.max(1, rect.width - thumb * 2);
    const ratio = Math.min(1, Math.max(0, (clientX - (rect.left + thumb)) / usable));
    const raw = this.#min + ratio * (this.#max - this.#min);
    const stepped = Math.round(raw / this.#step) * this.#step;
    return Math.min(this.#max, Math.max(this.#min, Math.round(stepped * 100) / 100));
  }

  #apply(val) {
    this.#el.value = String(val);
    updateSliderFill(this.#el);
    if (this.#onLive) this.#onLive(val);
  }

  #onDown(e) {
    e.stopPropagation();
    e.preventDefault();
    this.#dragging = true;
    try { this.#el.setPointerCapture(e.pointerId); } catch (_) {}
    this.#apply(this.#valueFromClientX(e.clientX));
  }

  #onMove(e) {
    if (!this.#dragging) return;
    e.stopPropagation();
    const val = this.#valueFromClientX(e.clientX);
    if (String(val) !== this.#el.value) this.#apply(val);
  }

  #end(e) {
    if (!this.#dragging) return;
    this.#dragging = false;
    e.stopPropagation();
    try { this.#el.releasePointerCapture(e.pointerId); } catch (_) {}
    updateSliderFill(this.#el);
    if (this.#onCommit) this.#onCommit(parseFloat(this.#el.value));
  }
}

const bindDraggableSlider = (inputEl, onLive, onCommit) => {
  if (inputEl) new DraggableSlider(inputEl, onLive, onCommit);
};

/* Shared Study-Card Helpers (used by both Study View and Read View) */
const animateCardFrontFlip = (cardEl, beforeTop) => {
  const frontEl = cardEl?.querySelector('.card-front');
  if (!frontEl || beforeTop === null) return;
  const deltaY = beforeTop - frontEl.getBoundingClientRect().top;
  if (Math.abs(deltaY) <= 1) return;
  frontEl.style.transition = 'none';
  frontEl.style.transform = `translate3d(0, ${deltaY.toFixed(1)}px, 0)`;
  frontEl.offsetHeight;
  frontEl.style.transition = 'transform calc(0.34s * var(--anim-scale, 1.55)) cubic-bezier(0.22, 1, 0.36, 1)';
  frontEl.style.transform = 'translate3d(0, 0, 0)';
  frontEl.addEventListener('transitionend', () => {
    frontEl.style.transition = '';
    frontEl.style.transform = '';
  }, { once: true });
};

const createRevealTimer = ({ pillId, textId, barId, fillId, canRun, onTimeout }) => {
  let intervalId = null;

  const clear = () => {
    if (intervalId) {
      clearInterval(intervalId);
      intervalId = null;
    }
    for (const id of [pillId, barId]) {
      const el = document.getElementById(id);
      if (el) {
        el.classList.add('hidden');
        el.classList.remove('is-urgent');
      }
    }
  };

  const start = () => {
    clear();
    const seconds = typeof getRevealTimerSeconds === 'function' ? getRevealTimerSeconds() : 0;
    if (seconds <= 0 || !canRun()) return;

    const totalMs = seconds * 1000;
    const deadline = Date.now() + totalMs;
    const pill = document.getElementById(pillId);
    const textEl = document.getElementById(textId);
    const bar = document.getElementById(barId);
    const fill = document.getElementById(fillId);

    const tick = () => {
      if (!canRun()) {
        clear();
        return;
      }
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) {
        clear();
        onTimeout();
        return;
      }
      const secsLeft = Math.ceil(remainingMs / 1000);
      const pct = Math.max(0, Math.min(100, (remainingMs / totalMs) * 100));
      const urgent = remainingMs <= 3000;

      if (textEl) textEl.innerText = `${secsLeft}s`;
      if (fill) fill.style.width = `${pct}%`;
      if (pill) {
        pill.classList.remove('hidden');
        pill.classList.toggle('is-urgent', urgent);
      }
      if (bar) {
        bar.classList.remove('hidden');
        bar.classList.toggle('is-urgent', urgent);
      }
    };

    tick();
    intervalId = setInterval(tick, 100);
  };

  return { start, clear };
};

const createWordRateController = ({ prefix, getCard, onChanged }) => {
  const sync = (cardOverride) => {
    const card = cardOverride ?? getCard();
    const bar = document.getElementById(`${prefix}-bar`);
    const badge = document.getElementById(`${prefix}-badge`);
    const resetBtn = document.getElementById(`${prefix}-reset`);
    if (!bar || !badge || !resetBtn) return;

    const custom = customRateOf(card);
    const effectiveRate = custom ?? getDefaultSpeechRate();
    if (custom !== null) {
      badge.innerText = formatRate(custom);
      bar.classList.add('is-custom');
      resetBtn.classList.remove('hidden');
    } else {
      badge.innerText = `Default (${formatRate(effectiveRate)})`;
      bar.classList.remove('is-custom');
      resetBtn.classList.add('hidden');
    }

    for (const btn of bar.querySelectorAll('.rate-preset-btn')) {
      const r = parseFloat(btn.getAttribute('data-rate'));
      btn.classList.toggle('active', Math.abs(r - effectiveRate) < 0.01);
    }
  };

  const toggleDrawer = (forceOpen) => {
    const bar = document.getElementById(`${prefix}-bar`);
    const drawer = document.getElementById(`${prefix}-drawer`);
    const toggle = document.getElementById(`${prefix}-toggle`);
    if (!bar || !drawer || !toggle) return;
    const willOpen = typeof forceOpen === 'boolean' ? forceOpen : drawer.classList.contains('hidden');
    drawer.classList.toggle('hidden', !willOpen);
    bar.classList.toggle('is-open', willOpen);
    toggle.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
  };

  const setRate = (val) => {
    const card = getCard();
    if (!card) return;
    const parsed = val == null ? NaN : parseFloat(val);
    card.customRate = Number.isFinite(parsed) && parsed > 0 ? Math.round(parsed * 100) / 100 : null;
    sync(card);
    if (onChanged) onChanged(card);
    invalidateWordsCache();

    const saveTab = currentTab || 'study';
    setSyncBadge('syncing', 'Saving', saveTab);
    AppApi.saveWordSpeechRate(card.sheet, card.row, card.customRate ? String(card.customRate) : '')
      .then(() => {
        setSyncBadge('saved', 'Saved', saveTab);
      })
      .catch(() => setSyncBadge('error', 'Save error', saveTab));
  };

  const step = (delta) => {
    const card = getCard();
    if (!card) return;
    const current = customRateOf(card) ?? getDefaultSpeechRate();
    const next = clamp(Math.round((current + delta) * 100) / 100, 0.5, 1.5);
    setRate(next);
  };

  const reset = () => setRate(null);

  return { sync, toggleDrawer, setRate, step, reset };
};

/* Shared Renderer for Word Forms, IPA, Category & Example Tiles */
const renderWordDetails = (details, { ipaEl, catEl, formsEl, examplesEl }) => {
  ipaEl?.classList.add('hidden');
  catEl?.classList.add('hidden');

  const forms = [];
  const examples = [];
  for (const d of details || []) {
    const lbl = String(d.label || '').toLowerCase();
    if (lbl.includes('pronunciation')) {
      if (ipaEl) {
        ipaEl.innerText = d.value;
        ipaEl.classList.remove('hidden');
      }
    } else if (lbl.includes('category')) {
      if (catEl) {
        catEl.innerText = d.value;
        catEl.classList.remove('hidden');
      }
    } else if (lbl.includes('example')) {
      examples.push(d);
    } else {
      forms.push(d);
    }
  }

  if (formsEl) {
    if (forms.length === 0) {
      formsEl.innerHTML = '';
      formsEl.classList.add('hidden');
    } else {
      formsEl.classList.remove('hidden');
      formsEl.innerHTML = forms.map((d, idx) => {
        const isNote = String(d.label || '').toLowerCase().includes('note');
        if (isNote) {
          return [
            '<div class="form-tile full-span note-tile">',
            `<div class="tile-label"><span>${escapeHtml(d.label)}</span></div>`,
            `<div class="tile-value">${escapeHtml(d.value)}</div>`,
            '</div>'
          ].join('');
        }
        const isFull = forms.length % 2 === 1 && idx === forms.length - 1;
        return [
          `<div class="form-tile${isFull ? ' full-span' : ''}" title="Tap to listen" data-text="${escapeHtml(d.value)}" onclick="event.stopPropagation(); speakTile(this);">`,
          `<div class="tile-label"><span>${escapeHtml(d.label)}</span><span class="tile-speak-icon" aria-hidden="true">${SMALL_SPEAKER_SVG}</span></div>`,
          `<div class="tile-value">${escapeHtml(d.value)}</div>`,
          '</div>'
        ].join('');
      }).join('');
    }
  }

  if (examplesEl) {
    if (examples.length === 0) {
      examplesEl.innerHTML = '';
      examplesEl.classList.add('hidden');
    } else {
      examplesEl.classList.remove('hidden');
      examplesEl.innerHTML = examples.map((d) => {
        const ex = parseExampleField(d.value);
        const transHtml = ex.translation
          ? `<div class="example-translation">${escapeHtml(ex.translation)}</div>`
          : '';
        return [
          `<div class="example-box" title="Tap to listen" data-text="${escapeHtml(ex.norsk)}" onclick="event.stopPropagation(); speakTile(this);">`,
          `<div class="tile-label"><span>${escapeHtml(d.label)}</span><span class="tile-speak-icon" aria-hidden="true">${SMALL_SPEAKER_SVG}</span></div>`,
          `<div class="tile-value">${escapeHtml(ex.norsk)}</div>`,
          transHtml,
          '</div>'
        ].join('');
      }).join('');
    }
  }
};

/* Drag-to-dismiss for slide-up sheets */
class SheetDismiss {
  static CLOSE_THRESHOLD_PX = 78;

  #header;
  #sheet;
  #onClose;
  #startY = 0;
  #dragging = false;
  #dy = 0;

  constructor(header, sheet, { onClose, preventHeaderTouchMove = false, bodyEl = null }) {
    this.#header = header;
    this.#sheet = sheet;
    this.#onClose = onClose;

    header.addEventListener('pointerdown', (e) => this.#down(e));
    header.addEventListener('pointermove', (e) => this.#move(e));
    if (preventHeaderTouchMove) {
      header.addEventListener('touchmove', (e) => {
        if (this.#dragging) e.preventDefault();
      }, { passive: false });
    }
    header.addEventListener('pointerup', (e) => this.#end(e));
    header.addEventListener('pointercancel', (e) => this.#end(e));

    if (bodyEl) this.#guardBodyScroll(bodyEl);
  }

  #down(e) {
    if (e.target?.closest?.('button')) return;
    this.#startY = e.clientY;
    this.#dy = 0;
    this.#dragging = true;
    this.#sheet.style.transition = 'none';
    try { this.#header.setPointerCapture(e.pointerId); } catch (_) {}
  }

  #move(e) {
    if (!this.#dragging) return;
    const dy = e.clientY - this.#startY;
    this.#dy = dy > 0 ? dy : 0;
    this.#sheet.style.transform = `translateY(${this.#dy}px)`;
  }

  #end(e) {
    if (!this.#dragging) return;
    this.#dragging = false;
    try {
      if (this.#header.hasPointerCapture(e.pointerId)) this.#header.releasePointerCapture(e.pointerId);
    } catch (_) {}

    if (this.#dy >= SheetDismiss.CLOSE_THRESHOLD_PX) {
      this.#sheet.style.transition = 'transform 0.16s ease-out';
      this.#sheet.style.transform = 'translateY(100%)';
      setTimeout(() => this.#onClose(), 155);
    } else {
      this.#sheet.style.transition = 'transform 0.18s cubic-bezier(0.22, 1, 0.36, 1)';
      this.#sheet.style.transform = 'translateY(0)';
      setTimeout(() => {
        this.#sheet.style.transition = '';
        this.#sheet.style.transform = '';
      }, 190);
    }
  }

  /** Stops the sheet body from scrolling past its edges, which would drag the sheet instead. */
  #guardBodyScroll(bodyEl) {
    let touchStartY = 0;
    bodyEl.addEventListener('touchstart', (e) => {
      if (e.touches?.length) touchStartY = e.touches[0].clientY;
    }, { passive: true });
    bodyEl.addEventListener('touchmove', (e) => {
      if (!e.touches?.length) return;
      const maxScroll = bodyEl.scrollHeight - bodyEl.clientHeight;
      if (maxScroll <= 1) {
        e.preventDefault();
        return;
      }
      const dy = e.touches[0].clientY - touchStartY;
      const atTop = bodyEl.scrollTop <= 0;
      const atBottom = bodyEl.scrollTop >= maxScroll - 1;
      if ((atTop && dy > 0) || (atBottom && dy < 0)) e.preventDefault();
    }, { passive: false });
  }
}

const bindSheetDragToDismiss = ({ headerId, sheetId, bodyId, preventHeaderTouchMove, onClose }) => {
  const header = document.getElementById(headerId);
  const sheet = document.getElementById(sheetId);
  if (!header || !sheet) return;
  const bodyEl = bodyId ? document.getElementById(bodyId) : null;
  new SheetDismiss(header, sheet, { onClose, preventHeaderTouchMove: Boolean(preventHeaderTouchMove), bodyEl });
};

/* Navigation & Bottom Dock */
const syncBottomDock = () => {
  const bottomNav = document.getElementById('bottom-nav');
  const ratingEl = document.getElementById('rating-buttons');
  const hideBtn = document.getElementById('hide-answer-btn');
  const appEl = document.getElementById('app');
  const showRatings = Boolean(
    currentTab === 'study' && isRevealed && appEl && !appEl.classList.contains('hidden')
  );
  bottomNav?.classList.toggle('hidden', showRatings);
  ratingEl?.classList.toggle('hidden', !showRatings);
  hideBtn?.classList.toggle('hidden', !showRatings);
};

const switchTab = (tab) => {
  currentTab = tab;
  const tabButtons = {
    study: document.getElementById('tab-study'),
    read: document.getElementById('tab-read'),
    words: document.getElementById('tab-words'),
    settings: document.getElementById('tab-settings')
  };
  for (const [name, btn] of Object.entries(tabButtons)) {
    if (!btn) continue;
    btn.classList.toggle('active', tab === name);
    btn.setAttribute('aria-selected', tab === name ? 'true' : 'false');
  }

  const bottomNav = document.getElementById('bottom-nav');
  if (bottomNav) {
    const tabIndices = { study: 0, read: 1, words: 2, settings: 3 };
    const tabIdx = tabIndices[tab] ?? 0;
    bottomNav.style.setProperty('--active-tab-index', String(tabIdx));
  }

  document.getElementById('view-study').classList.toggle('hidden', tab !== 'study');
  document.getElementById('view-read')?.classList.toggle('hidden', tab !== 'read');
  document.getElementById('view-words').classList.toggle('hidden', tab !== 'words');
  document.getElementById('view-settings').classList.toggle('hidden', tab !== 'settings');
  syncSheetOpenBodyClass();
  syncBottomDock();

  if (tab !== 'study') {
    clearRevealTimer();
  }

  if (tab === 'read') {
    if (typeof loadSavedReadTexts === 'function') loadSavedReadTexts(false);
  } else if (tab === 'words') {
    loadWordsPage(wordsCurrentPage, false);
    if (isAddSheetOpen && window.matchMedia?.('(hover: hover) and (pointer: fine)').matches) {
      document.getElementById('gemini-word-input')?.focus();
    }
  } else if (tab === 'settings') {
    refreshGeminiKeyStatus();
    renderArchiveUI();
    refreshProgressSummary();
  } else if (tab === 'study' && deck[currentIndex]) {
    if (!isRevealed) startRevealTimer();
  }
};

/* Scroll edge hints: a "scroll down" cue and up/down fade classes */
class ScrollHint {
  #wrap;
  #target;
  #rafId = 0;

  #update = () => {
    if (this.#rafId) return;
    this.#rafId = requestAnimationFrame(() => {
      this.#rafId = 0;
      const t = this.#target;
      const maxScroll = t.scrollHeight - t.clientHeight;
      this.#wrap.classList.toggle('can-scroll-up', maxScroll > 6 && t.scrollTop > 6);
      this.#wrap.classList.toggle('can-scroll-down', maxScroll > 6 && (maxScroll - t.scrollTop) > 6);
    });
  };

  constructor(wrap, target) {
    this.#wrap = wrap;
    this.#target = target;
    wrap.appendChild(this.#createCue());

    target.addEventListener('scroll', this.#update, { passive: true });
    window.addEventListener('resize', this.#update);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(this.#update).observe(target);
    }
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(this.#update).observe(target, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['class', 'style']
      });
    }
    this.#update();
  }

  #createCue() {
    const cue = document.createElement('button');
    cue.type = 'button';
    cue.className = 'scroll-down-cue';
    cue.setAttribute('aria-label', 'Scroll down');
    cue.title = 'Scroll down';
    cue.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">' +
      '<polyline points="6 9 12 15 18 9"></polyline></svg>';
    cue.addEventListener('click', (e) => {
      e.stopPropagation();
      this.#target.scrollBy({ top: Math.max(120, Math.round(this.#target.clientHeight * 0.65)), behavior: 'smooth' });
    });
    return cue;
  }
}

const initScrollHints = () => {
  for (const wrap of document.querySelectorAll('.scroll-wrap')) {
    const target = wrap.firstElementChild;
    if (target) new ScrollHint(wrap, target);
  }
};

/* Global Lifecycle & Keyboard Shortcuts */
const initApp = () => {
  bindDraggableSlider(document.getElementById('default-rate'), onDefaultRateInput, onDefaultRateChange);
  initCardSwipe();
  initWordsPageSwipe();

  showLoadingSkeleton();
  setSyncBadge('syncing', 'Loading...', 'study');
  AppApi.getInitialState()
    .then((state) => {
      setSyncBadge('saved', 'Synced', 'study');
      if (!state) {
        loadDeck();
        return;
      }
      if (state.settings) applySettingsToUI(state.settings);
      if (state.progressSummary) progressSummary = state.progressSummary;
      renderArchiveUI();
      renderLoadedDeck(state.cards, 0);
    })
    .catch(error => {
      setSyncBadge('error', 'Unable to open local data', 'study');
      document.getElementById('loading').textContent = error.message;
    });
};

window.addEventListener('beforeunload', (e) => {
  if (pendingQueue.length > 0 || isSyncing) {
    flushQueue();
    e.preventDefault();
    e.returnValue = '';
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && isAddSheetOpen) {
    e.preventDefault();
    closeAddWordSheet();
    return;
  }
  if (currentTab === 'words' && isWordDetailOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeWordDetail();
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      speakWordDetailPrimary();
    }
    return;
  }
  if (currentTab === 'read' && typeof isReadMatchPickerOpen !== 'undefined' && isReadMatchPickerOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeReadMatchPicker();
    }
    return;
  }
  if (currentTab === 'read' && isReadStudyOpen) {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeReadStudySheet();
    } else if (e.code === 'Space' && !isReadStudyRevealed) {
      e.preventDefault();
      revealReadStudyAnswer();
    } else if (isReadStudyRevealed && (e.key === 'r' || e.key === 'R')) {
      e.preventDefault();
      speakReadStudyPrimary();
    } else if (isReadStudyRevealed && ['1', '2', '3', '4'].includes(e.key)) {
      e.preventDefault();
      rateReadStudyCard(Number(e.key));
    }
    return;
  }
  if (currentTab !== 'study' || document.getElementById('app').classList.contains('hidden')) return;

  if (e.key === 'Escape' && isRevealed) {
    e.preventDefault();
    hideAnswer();
  } else if (e.code === 'Space' && !isRevealed) {
    e.preventDefault();
    revealAnswer();
  } else if (isRevealed && (e.key === 'r' || e.key === 'R')) {
    e.preventDefault();
    speakPrimaryWord();
  } else if (isRevealed && ['1', '2', '3', '4'].includes(e.key)) {
    rateCard(Number(e.key));
  }
});
