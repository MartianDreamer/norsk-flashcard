/* Paginated All Words Browser & Word Detail Overlay */
const WORDS_PAGE_SIZE = 20;
const wordsPageCache = new Map();
const wordsPrefetchInFlight = new Set();
const WORDS_NAV_FAST_MS = 1200;   // page changes closer than this count as "fast" paging
const WORDS_NAV_MAX_STREAK = 3;   // window = 2^streak pages: 1, 2, 4, 8
let wordsNavStreak = 0;
let wordsLastNavAt = 0;
const lookaheadWindowSize = () => 2 ** wordsNavStreak;
let wordsCacheEpoch = 0;
let currentWordsPageItems = [];
let activeWordDetailItem = null;
let isWordDetailRevealed = false;
let isWordDetailTransitioning = false;
let wordsCategoryFilter = 'all';
let wordsCurrentPage = 1;
let wordsTotalPages = 1;
let wordsSearchTimer = null;
let wordsRequestSeq = 0;

const invalidateWordsCache = () => {
  wordsPageCache.clear();
  wordsPrefetchInFlight.clear();
  wordsCacheEpoch++;
};

const updateWordsSearchClearBtn = () => {
  const input = document.getElementById('words-search-input');
  const clearBtn = document.getElementById('words-search-clear');
  if (!clearBtn) return;
  clearBtn.classList.toggle('hidden', !(input && input.value.length > 0));
};

const clearWordsSearch = () => {
  const input = document.getElementById('words-search-input');
  if (input) {
    input.value = '';
    input.focus();
  }
  updateWordsSearchClearBtn();
  if (wordsSearchTimer) {
    clearTimeout(wordsSearchTimer);
    wordsSearchTimer = null;
  }
  loadWordsPage(1, false);
};

const resetWordsFilters = () => {
  const input = document.getElementById('words-search-input');
  if (input) input.value = '';
  updateWordsSearchClearBtn();
  setWordsCategoryFilter('all');
};

const refreshWordsList = () => {
  const btn = document.getElementById('words-refresh-btn');
  if (btn) {
    btn.classList.remove('is-spinning');
    void btn.offsetWidth;
    btn.classList.add('is-spinning');
  }
  loadWordsPage(wordsCurrentPage, true);
};

const onWordsSearchInput = () => {
  updateWordsSearchClearBtn();
  if (wordsSearchTimer) clearTimeout(wordsSearchTimer);
  wordsSearchTimer = setTimeout(() => {
    wordsSearchTimer = null;
    loadWordsPage(1, false);
  }, 280);
};

const getScorePillHtml = (avgScore) => {
  const s = Number(avgScore) || 0;
  if (s <= 0) {
    return '<span class="word-score-pill word-score-new">New</span>';
  }
  let cls = 'word-score-hard';
  if (s >= 3.2) cls = 'word-score-high';
  else if (s >= 2.2) cls = 'word-score-mid';
  else if (s >= 1.5) cls = 'word-score-low';
  return `<span class="word-score-pill ${cls}">★ ${s.toFixed(1)}</span>`;
};

const speakWordFromList = (event, itemIdx, btnEl) => {
  event?.stopPropagation();
  const item = currentWordsPageItems[itemIdx];
  if (!item?.norsk) return;
  speakText(item.norsk, btnEl);
};

const setWordsCategoryFilter = (cat) => {
  wordsCategoryFilter = cat;
  for (const btn of document.querySelectorAll('#words-filter-bar button')) {
    const btnCat = btn.getAttribute('data-cat');
    const isMatch = btnCat === cat;
    btn.className = `words-filter-pill${isMatch ? ` filter-chip-${btnCat}` : ''}`;
    btn.setAttribute('aria-selected', isMatch ? 'true' : 'false');
  }
  loadWordsPage(1, false);
};

const changeWordsPage = (delta) => {
  const target = wordsCurrentPage + delta;
  if (target < 1 || target > wordsTotalPages) return;

  const now = Date.now();
  const isFast = now - wordsLastNavAt < WORDS_NAV_FAST_MS;
  wordsNavStreak = isFast ? Math.min(wordsNavStreak + 1, WORDS_NAV_MAX_STREAK) : 0;
  wordsLastNavAt = now;

  loadWordsPage(target, false, delta > 0 ? 1 : -1);
};

const emptyWordsStateHtml = (hasFilter) => [
  '<div class="words-empty-state">',
  '<div class="words-empty-icon">',
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">',
  '<circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>',
  '</svg>',
  '</div>',
  '<div class="words-empty-title">No words found</div>',
  '<div class="words-empty-desc">',
  hasFilter
    ? 'Try a different search term or switch categories.'
    : 'Add your first Norwegian word to start building your deck.',
  '</div>',
  hasFilter
    ? '<button type="button" class="words-empty-btn" onclick="resetWordsFilters()">Clear filters</button>'
    : '<button type="button" class="words-empty-btn" onclick="openAddWordSheet()">+ Add Word</button>',
  '</div>'
].join('');

const wordRowHtml = (w, idx, animate = false) => [
  `<div class="word-row-card${animate ? ' is-entering' : ''}"${animate ? ` style="--row-i:${Math.min(idx, 10)}"` : ''} onclick="openWordDetail(${idx})">`,
  '<div class="word-row-main">',
  `<div class="word-row-en">${escapeHtml(w.english)}</div>`,
  `<div class="word-row-no">${escapeHtml(w.norsk)}</div>`,
  '<div class="word-row-meta">',
  `<span class="word-cat-pill ${getCategoryBadgeClass(w.sheet)}">${escapeHtml(getCategoryShortLabel(w.sheet))}</span>`,
  getScorePillHtml(w.avgScore),
  w.isOverdue ? '<span class="word-due-pill">Due</span>' : '',
  '</div>',
  '</div>',
  '<div class="word-row-actions">',
  `<button type="button" class="btn-word-speak" onclick="speakWordFromList(event, ${idx}, this)" aria-label="Listen to ${escapeHtml(w.norsk)}" title="Listen">`,
  SPEAKER_SVG,
  '</button>',
  '<span class="word-row-chevron" aria-hidden="true">',
  '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">',
  '<polyline points="9 18 15 12 9 6"></polyline>',
  '</svg>',
  '</span>',
  '</div>',
  '</div>'
].join('');

const animateWordsPageInfo = (pageInfoEl, navDirection) => {
  if (!navDirection || !pageInfoEl) return;
  pageInfoEl.classList.remove('is-bumping');
  void pageInfoEl.offsetWidth;
  pageInfoEl.classList.add('is-bumping');
  pageInfoEl.addEventListener('animationend', () => {
    pageInfoEl.classList.remove('is-bumping');
  }, { once: true });
};

const applyWordsPageResponse = (res, navDirection = 0) => {
  const listEl = document.getElementById('all-words-list');
  const countEl = document.getElementById('words-count-label');
  const pagerEl = document.getElementById('words-pager');
  const pageInfoEl = document.getElementById('words-page-info');
  const prevBtn = document.getElementById('words-prev-btn');
  const nextBtn = document.getElementById('words-next-btn');

  wordsCurrentPage = res.page || 1;
  wordsTotalPages = res.totalPages || 1;
  currentWordsPageItems = Array.isArray(res.items) ? res.items : [];

  const total = res.totalItems || 0;
  if (countEl) {
    if (total === 0) {
      countEl.innerText = '0 words';
    } else if (wordsTotalPages <= 1) {
      countEl.innerText = `${total}${total === 1 ? ' word' : ' words'}`;
    } else {
      const startNum = (wordsCurrentPage - 1) * (res.pageSize || WORDS_PAGE_SIZE) + 1;
      const endNum = startNum + currentWordsPageItems.length - 1;
      countEl.innerText = `${startNum}–${endNum} of ${total} words`;
    }
  }

  if (pagerEl) pagerEl.classList.toggle('hidden', wordsTotalPages <= 1);
  if (pageInfoEl) pageInfoEl.innerText = `${wordsCurrentPage} / ${wordsTotalPages}`;
  if (prevBtn) prevBtn.disabled = wordsCurrentPage <= 1;
  if (nextBtn) nextBtn.disabled = wordsCurrentPage >= wordsTotalPages;

  if (!listEl) return;
  if (currentWordsPageItems.length === 0) {
    const searchEl = document.getElementById('words-search-input');
    const hasFilter = (searchEl && searchEl.value.trim().length > 0) || wordsCategoryFilter !== 'all';
    listEl.innerHTML = emptyWordsStateHtml(hasFilter);
    return;
  }

  const shouldAnimate = Boolean(navDirection);
  listEl.innerHTML = currentWordsPageItems.map((w, idx) => wordRowHtml(w, idx, shouldAnimate)).join('');
  listEl.scrollTop = 0;
  animateWordsPageInfo(pageInfoEl, navDirection);
};

const renderWordsSkeleton = (listEl, countEl) => {
  if (countEl) {
    countEl.innerHTML = '<span class="skeleton-box" style="display:inline-block; width:112px; height:12px; border-radius:999px; vertical-align:middle;"></span>';
  }
  if (!listEl) return;
  const html = Array.from({ length: 6 }, (_, i) => {
    const w1 = 44 + ((i * 17) % 30);
    const w2 = 34 + ((i * 21) % 32);
    return [
      '<div class="word-skeleton-card" aria-hidden="true">',
      '<div class="word-skeleton-left">',
      `<div class="skeleton-box" style="width:${w1}%; height:14px; border-radius:6px;"></div>`,
      `<div class="skeleton-box" style="width:${w2}%; height:13px; border-radius:6px;"></div>`,
      '<div class="word-skeleton-meta">',
      '<div class="skeleton-box" style="width:44px; height:16px; border-radius:999px;"></div>',
      '<div class="skeleton-box" style="width:38px; height:16px; border-radius:999px;"></div>',
      '</div>',
      '</div>',
      '<div class="skeleton-box" style="width:38px; height:38px; border-radius:50%; flex-shrink:0;"></div>',
      '</div>'
    ].join('');
  }).join('');
  listEl.innerHTML = html;
  listEl.scrollTop = 0;
};

const wordsCacheKey = (category, query, page) => `${category}|${String(query || '').toLowerCase()}|${page}`;

const cacheWordsPageResponse = (category, query, res) => {
  if (!res) return;
  const base = {
    items: Array.isArray(res.items) ? res.items : [],
    page: res.page || 1,
    pageSize: res.pageSize || WORDS_PAGE_SIZE,
    totalItems: res.totalItems || 0,
    totalPages: res.totalPages || 1
  };
  wordsPageCache.set(wordsCacheKey(category, query, base.page), base);

  if (Array.isArray(res.extraPages)) {
    for (const extra of res.extraPages) {
      if (!extra || !extra.page || !Array.isArray(extra.items)) continue;
      wordsPageCache.set(wordsCacheKey(category, query, extra.page), {
        items: extra.items,
        page: extra.page,
        pageSize: base.pageSize,
        totalItems: base.totalItems,
        totalPages: base.totalPages
      });
    }
  }
};

/** Background-fetches a contiguous run of pages in one RPC and marks them in flight. */
const prefetchWordsRun = (category, query, startPage, count) => {
  const keys = [];
  for (let i = 0; i < count; i++) keys.push(wordsCacheKey(category, query, startPage + i));
  const epoch = wordsCacheEpoch;
  for (const k of keys) wordsPrefetchInFlight.add(k);
  const release = () => { for (const k of keys) wordsPrefetchInFlight.delete(k); };

  AppApi.getVocabularyWordsPage({
    category,
    query,
    page: startPage,
    pageSize: WORDS_PAGE_SIZE,
    pageCount: count
  })
    .then((res) => {
      release();
      if (epoch === wordsCacheEpoch && res) {
        cacheWordsPageResponse(category, query, res);
      }
    })
    .catch(release);
};

/**
 * Keeps pages ahead of the current one warm. The lookahead starts at N+2 and its
 * window grows 1 → 2 → 4 → 8 pages while the user keeps paging quickly.
 */
const ensureWordsLookahead = (category, query, currentPage, totalPages) => {
  const maxPages = Number(totalPages) || 1;
  const start = (Number(currentPage) || 1) + 2;
  const end = Math.min(start + lookaheadWindowSize() - 1, maxPages);
  const isWarm = (p) => {
    const k = wordsCacheKey(category, query, p);
    return wordsPageCache.has(k) || wordsPrefetchInFlight.has(k);
  };

  let p = start;
  while (p <= end) {
    if (isWarm(p)) { p++; continue; }
    const runStart = p;
    while (p <= end && !isWarm(p)) p++;
    prefetchWordsRun(category, query, runStart, p - runStart);
  }
};

const loadWordsPage = (pageNum, forceRefresh, navDirection = 0) => {
  if (!navDirection) wordsNavStreak = 0;
  const listEl = document.getElementById('all-words-list');
  const countEl = document.getElementById('words-count-label');
  const searchEl = document.getElementById('words-search-input');
  const q = searchEl ? searchEl.value.trim() : '';
  const page = Math.max(1, Number(pageNum) || 1);
  const category = wordsCategoryFilter;
  const cacheKey = wordsCacheKey(category, q, page);

  if (forceRefresh) {
    invalidateWordsCache();
  } else {
    const cached = wordsPageCache.get(cacheKey);
    if (cached) {
      applyWordsPageResponse(cached, navDirection);
      ensureWordsLookahead(category, q, cached.page, cached.totalPages);
      return;
    }
  }

  const reqId = ++wordsRequestSeq;
  const epoch = wordsCacheEpoch;
  renderWordsSkeleton(listEl, countEl);
  setSyncBadge('syncing', 'Loading words...', 'words');

  AppApi.getVocabularyWordsPage({
    category,
    query: q,
    page,
    pageSize: WORDS_PAGE_SIZE,
    pageCount: page === 1 ? 3 : 1
  })
    .then((res) => {
      if (reqId !== wordsRequestSeq) return;
      setSyncBadge('saved', 'Synced', 'words');
      const normalized = res || { items: [], extraPages: [], page: 1, pageSize: WORDS_PAGE_SIZE, totalItems: 0, totalPages: 1 };
      if (epoch === wordsCacheEpoch) {
        cacheWordsPageResponse(category, q, normalized);
      }
      applyWordsPageResponse(normalized, navDirection);
      ensureWordsLookahead(category, q, normalized.page, normalized.totalPages);
    })
    .catch((err) => {
      if (reqId !== wordsRequestSeq) return;
      setSyncBadge('error', 'Failed to load words', 'words');
      if (countEl) countEl.innerText = 'Failed to load words';
      if (listEl) {
        listEl.innerHTML = `<div class="archive-empty" style="color:#e11d48;">${escapeHtml(err?.message || 'Error loading words')}</div>`;
      }
    });
};

const wordsRevealTimer = createRevealTimer({
  pillId: 'word-detail-countdown',
  textId: 'word-detail-countdown-text',
  barId: 'word-detail-countdown-bar',
  fillId: 'word-detail-countdown-fill',
  canRun: () => isWordDetailOpen && !isWordDetailRevealed && !isWordDetailTransitioning && Boolean(activeWordDetailItem),
  onTimeout: () => revealWordDetailAnswer()
});

const resetWordDetailSwipeOverlay = () => {
  const stamp = document.getElementById('word-detail-swipe-stamp');
  if (stamp) {
    stamp.className = 'swipe-stamp';
    stamp.style.opacity = '0';
    stamp.innerText = '';
  }
};

/* Per-Word Speech Rate Controls (reuses shared createWordRateController) */
const wordsWordRate = createWordRateController({
  prefix: 'words-word-rate',
  getCard: () => activeWordDetailItem
});
const toggleWordsWordRateDrawer = (forceOpen) => wordsWordRate.toggleDrawer(forceOpen);
const setWordsWordRatePreset = (rate) => wordsWordRate.setRate(rate);
const stepWordsWordRate = (delta) => wordsWordRate.step(delta);
const resetWordsWordRate = () => wordsWordRate.reset();

const openWordDetail = (itemIdx) => {
  const word = currentWordsPageItems[itemIdx];
  const sheet = document.getElementById('word-detail-sheet');
  if (!word || !sheet) return;

  activeWordDetailItem = word;
  isWordDetailOpen = true;
  isWordDetailRevealed = true;
  isWordDetailTransitioning = false;
  speakRequestId++;
  stopCurrentAudio();
  syncSheetOpenBodyClass();

  const cardEl = document.getElementById('word-detail-card');
  if (cardEl) {
    cardEl.classList.remove(...CARD_STATE_CLASSES);
    cardEl.classList.add('is-revealed');
    cardEl.style.transform = '';
    cardEl.style.opacity = '';
  }
  resetWordDetailSwipeOverlay();

  const typeEl = document.getElementById('word-detail-type');
  if (typeEl) {
    typeEl.innerText = word.sheet;
    typeEl.className = `badge ${getCategoryBadgeClass(word.sheet)}`;
  }
  document.getElementById('word-detail-overdue')?.classList.toggle('hidden', !word.isOverdue);

  const enEl = document.getElementById('word-detail-en');
  if (enEl) enEl.innerText = word.english || '';

  const statsEl = document.getElementById('word-detail-stats');
  if (statsEl) {
    const seen = word.daysSinceVisit > 10000 ? 'Never' : `${word.daysSinceVisit}d ago`;
    statsEl.innerText = `Avg score: ${word.avgScore} · Last visit: ${seen}`;
  }

  const noEl = document.getElementById('word-detail-no');
  if (noEl) noEl.innerText = word.norsk || '';

  const speakPill = document.getElementById('word-detail-speak-pill');
  if (speakPill) resetSpeakerEl(speakPill);

  wordsWordRate.sync(word);
  toggleWordsWordRateDrawer(false);

  renderWordDetails(word.details, {
    ipaEl: document.getElementById('word-detail-ipa'),
    catEl: document.getElementById('word-detail-cat'),
    formsEl: document.getElementById('word-detail-forms'),
    examplesEl: document.getElementById('word-detail-examples')
  });

  document.getElementById('word-detail-reveal-hint')?.classList.add('hidden');
  document.getElementById('word-detail-answer')?.classList.remove('hidden');

  if (wordDetailCloseTimer) {
    clearTimeout(wordDetailCloseTimer);
    wordDetailCloseTimer = null;
  }
  sheet.classList.remove('is-closing');
  sheet.style.transform = '';
  sheet.style.transition = '';
  sheet.classList.remove('hidden');
  if (cardEl) cardEl.scrollTop = 0;
  if (isToggleOn('auto-speak')) {
    speakWordDetailPrimary();
  }
};

let wordDetailCloseTimer = null;

const closeWordDetail = () => {
  const sheet = document.getElementById('word-detail-sheet');
  if (!sheet) return;
  wordsRevealTimer.clear();
  isWordDetailOpen = false;
  isWordDetailRevealed = false;
  isWordDetailTransitioning = false;
  activeWordDetailItem = null;
  syncSheetOpenBodyClass();
  stopCurrentAudio();

  if (sheet.classList.contains('hidden')) {
    sheet.classList.remove('is-closing');
    resetWordDetailSwipeOverlay();
    return;
  }
  if (sheet.classList.contains('is-closing')) return;

  sheet.style.transform = '';
  sheet.style.transition = '';
  sheet.classList.add('is-closing');
  if (wordDetailCloseTimer) clearTimeout(wordDetailCloseTimer);
  const closeDelayMs = Math.round(150 * ((typeof ANIM_SPEED_SCALES !== 'undefined' && ANIM_SPEED_SCALES[currentAnimSpeed]) || 1.55));
  wordDetailCloseTimer = setTimeout(() => {
    wordDetailCloseTimer = null;
    sheet.classList.remove('is-closing');
    sheet.classList.add('hidden');
    resetWordDetailSwipeOverlay();
  }, closeDelayMs);
};

const revealWordDetailAnswer = () => {
  if (suppressNextCardClick) {
    suppressNextCardClick = false;
    return;
  }
  if (isWordDetailRevealed || isWordDetailTransitioning || !activeWordDetailItem) return;
  wordsRevealTimer.clear();
  isWordDetailRevealed = true;

  const cardEl = document.getElementById('word-detail-card');
  const frontEl = cardEl?.querySelector('.card-front');
  const beforeTop = frontEl ? frontEl.getBoundingClientRect().top : null;
  if (cardEl) {
    cardEl.classList.add('is-revealed');
    cardEl.scrollTop = 0;
  }
  document.getElementById('word-detail-reveal-hint')?.classList.add('hidden');
  document.getElementById('word-detail-answer')?.classList.remove('hidden');

  animateCardFrontFlip(cardEl, beforeTop);

  if (cardEl && typeof isSwipeEnabled === 'function' && isSwipeEnabled()) {
    cardEl.classList.add('swipe-ready');
    const hasScroll = cardEl.scrollHeight > cardEl.clientHeight + 2;
    cardEl.classList.toggle('no-scroll', !hasScroll);
  }

  if (isToggleOn('auto-speak')) {
    speakWordDetailPrimary();
  }
};

const speakWordDetailPrimary = () => {
  if (!activeWordDetailItem?.norsk) return;
  pulseButton(document.getElementById('word-detail-hero'));
  speakText(activeWordDetailItem.norsk, document.getElementById('word-detail-speak-pill'));
};

const rateWordDetailCard = (score) => {
  if (!isWordDetailRevealed || isWordDetailTransitioning || !activeWordDetailItem) return;
  wordsRevealTimer.clear();
  isWordDetailRevealed = false;
  isWordDetailTransitioning = true;

  const card = activeWordDetailItem;
  speakRequestId++;
  stopCurrentAudio();

  pendingQueueTabs.add('words');
  pendingQueue.push({
    sheet: card.sheet,
    row: card.row,
    dttmMs: Date.now(),
    score
  });
  progressSummary.activeReviews = (Number(progressSummary.activeReviews) || 0) + 1;

  card.daysSinceVisit = 0;
  card.isOverdue = false;

  updateSyncUI();
  flushQueue();

  const cardEl = document.getElementById('word-detail-card');
  if (cardEl) {
    cardEl.classList.remove('is-dragging', 'swipe-ready', 'swipe-tint-1', 'swipe-tint-2', 'swipe-tint-3', 'swipe-tint-4');
    cardEl.style.transform = '';
    cardEl.style.opacity = '';
    resetWordDetailSwipeOverlay();
    const exitCls = (typeof EXIT_CLASS_BY_SCORE !== 'undefined' && EXIT_CLASS_BY_SCORE.get(score)) || 'card-exit-right';
    cardEl.classList.add(exitCls);
  }

  const exitDelayMs = Math.round(150 * ((typeof ANIM_SPEED_SCALES !== 'undefined' && ANIM_SPEED_SCALES[currentAnimSpeed]) || 1.55));
  setTimeout(() => {
    closeWordDetail();
    const listEl = document.getElementById('all-words-list');
    if (listEl && currentWordsPageItems.length > 0) {
      const prevScroll = listEl.scrollTop;
      listEl.innerHTML = currentWordsPageItems.map((w, idx) => wordRowHtml(w, idx, false)).join('');
      listEl.scrollTop = prevScroll;
    }
  }, exitDelayMs);
};

/* Reuses CardSwipeGesture from ScriptSwipe.html for hold-to-close (no swipe-to-rate in Words view) */
const initWordsStudyCardSwipe = () => {
  const cardEl = document.getElementById('word-detail-card');
  const stampEl = document.getElementById('word-detail-swipe-stamp');
  const stageEl = document.getElementById('word-detail-stage');
  if (!cardEl || !stampEl || !stageEl) return;
  new CardSwipeGesture(cardEl, stampEl, stageEl, {
    canStart: () => isWordDetailOpen && !isWordDetailTransitioning && Boolean(activeWordDetailItem),
    isRevealed: () => true,
    onReveal: null,
    onRate: null,
    onHoldClose: () => closeWordDetail(),
    holdCloseMs: 480
  });
};

const initWordSheetsDragToDismiss = () => {
  bindSheetDragToDismiss({
    headerId: 'add-sheet-header',
    sheetId: 'add-word-sheet',
    onClose: () => closeAddWordSheet()
  });
};

/** Horizontal swipe on #all-words-list: swipe left for next page, swipe right for prev page. */
const initWordsPageSwipe = () => {
  const listEl = document.getElementById('all-words-list');
  if (!listEl) return;

  const LOCK_SLOP = 10;
  const COMMIT_DIST = 64;
  const FLICK_VEL = 0.55;
  const FLICK_MIN_DIST = 32;

  let active = false;
  let dragging = false;
  let aborted = false;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let dx = 0;
  let rafId = 0;
  let suppressNextClick = false;

  const cancelFrame = () => {
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  const resetTransform = () => {
    cancelFrame();
    listEl.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
    listEl.style.transform = '';
    listEl.addEventListener('transitionend', () => {
      listEl.style.transition = '';
    }, { once: true });
  };

  const renderFrame = () => {
    rafId = 0;
    if (!dragging) return;
    const canGo = dx < 0 ? wordsCurrentPage < wordsTotalPages : wordsCurrentPage > 1;
    const factor = canGo ? 0.32 : 0.1;
    const offset = Math.max(-56, Math.min(56, dx * factor));
    listEl.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`;
  };

  listEl.addEventListener('pointerdown', (e) => {
    if (wordsTotalPages <= 1) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target?.closest('input, select, textarea, a')) return;

    active = true;
    dragging = false;
    aborted = false;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    startTime = Date.now();
    dx = 0;
  });

  listEl.addEventListener('pointermove', (e) => {
    if (!active || aborted || e.pointerId !== pointerId) return;
    const curDx = e.clientX - startX;
    const curDy = e.clientY - startY;
    const absX = Math.abs(curDx);
    const absY = Math.abs(curDy);

    if (!dragging) {
      if (Math.max(absX, absY) < LOCK_SLOP) return;
      // Let vertical scrolling win unless the gesture is clearly horizontal
      if (absX <= absY * 1.05) {
        aborted = true;
        active = false;
        return;
      }
      dragging = true;
      listEl.classList.add('is-swiping');
      listEl.style.transition = 'none';
      try { listEl.setPointerCapture(e.pointerId); } catch (_) {}
    }

    dx = curDx;
    if (!rafId) rafId = requestAnimationFrame(renderFrame);
  });

  listEl.addEventListener('touchmove', (e) => {
    if (!active || aborted || e.touches.length !== 1) return;
    if (dragging) {
      if (e.cancelable) e.preventDefault();
      return;
    }
    const t = e.touches[0];
    const absX = Math.abs(t.clientX - startX);
    const absY = Math.abs(t.clientY - startY);
    if (absX >= 8 && absX > absY * 1.1) {
      if (e.cancelable) e.preventDefault();
    }
  }, { passive: false });

  const finish = (e, cancelled) => {
    if (!active || e.pointerId !== pointerId) return;
    const wasDragging = dragging;
    const finalDx = dx;
    const elapsed = Math.max(1, Date.now() - startTime);

    active = false;
    dragging = false;
    pointerId = null;
    listEl.classList.remove('is-swiping');

    try {
      if (listEl.hasPointerCapture(e.pointerId)) {
        listEl.releasePointerCapture(e.pointerId);
      }
    } catch (_) {}

    if (!wasDragging) return;

    suppressNextClick = true;
    setTimeout(() => { suppressNextClick = false; }, 260);

    if (cancelled) {
      resetTransform();
      return;
    }
    const absX = Math.abs(finalDx);
    const velocity = absX / elapsed;
    const shouldCommit = absX >= COMMIT_DIST || (velocity >= FLICK_VEL && absX >= FLICK_MIN_DIST);
    const delta = finalDx < 0 ? 1 : -1;
    const canGo = delta > 0 ? wordsCurrentPage < wordsTotalPages : wordsCurrentPage > 1;
    if (!shouldCommit || !canGo) {
      resetTransform();
      return;
    }

    cancelFrame();
    listEl.style.transition = '';
    listEl.style.transform = '';
    changeWordsPage(delta);
  };

  listEl.addEventListener('pointerup', (e) => finish(e, false));
  listEl.addEventListener('pointercancel', (e) => finish(e, true));

  listEl.addEventListener('click', (e) => {
    if (suppressNextClick) {
      e.stopPropagation();
      e.preventDefault();
      suppressNextClick = false;
    }
  }, true);
};
