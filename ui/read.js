/* Paragraph Reader: Word-Level Tokenizer, Lookup, Tap-to-Study & Long-Press-to-Add */
let readRawText = '';
let readUniqueWords = [];
let readCardsByKey = {};
let readWordMap = {};
let readParagraphLanguage = 'norsk';
// Ratings are per cardKey: cardKey -> score (1..4)
const readWordRatings = new Map();
let readLookupSeq = 0;
let readToastTimer = null;

let readSavedTexts = [];
let readSavedLoaded = false;
let readSavedLoading = false;
let activeSavedReadId = null;
let activeSavedReadTitle = '';
let lastReadMatchedCount = 0;
let isSavingReadText = false;
const READ_DEFAULT_TITLE_WORDS = 7;

let activeReadStudyMatches = [];
let activeReadStudyMatchIdx = 0;
let activeReadStudyCard = null;
let activeReadStudySourceWord = '';
let activeReadStudyWordEl = null;
let isReadMatchPickerOpen = false;
let pendingReadMatchEntries = [];
let pendingReadMatchSourceWord = '';
let pendingReadMatchWordEl = null;
let isReadStudyRevealed = false;
let isReadStudyTransitioning = false;
let suppressNextReadStudyClick = false;
let readRevealTimerInterval = null;
let selectedReadWordEl = null;
let isReadHoldSelecting = false;

// choiceKey -> cardKey for the paragraph currently open (mirrors IndexedDB)
let readWordChoices = {};
let readWordChoicesLoadSeq = 0;

const hashReadText = (text) => {
  const str = String(text || '').trim();
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
};

const getReadWordTargetMeta = (wordEl) => {
  if (!wordEl) return { norm: '', text: '', startIdx: '' };
  const phraseNorm = wordEl.getAttribute('data-phrase-norm') || '';
  if (phraseNorm) {
    return {
      norm: phraseNorm,
      text: wordEl.getAttribute('data-phrase-text') || wordEl.getAttribute('data-word') || '',
      startIdx: wordEl.getAttribute('data-phrase-start-idx') || wordEl.getAttribute('data-idx') || ''
    };
  }
  return {
    norm: wordEl.getAttribute('data-norm') || '',
    text: wordEl.getAttribute('data-word') || '',
    startIdx: wordEl.getAttribute('data-idx') || ''
  };
};

// Builds the per-occurrence key from a precomputed text hash (avoids re-hashing per word)
const buildReadWordChoiceKey = (textHash, wordEl) => {
  if (!wordEl || !textHash) return '';
  const { startIdx, norm } = getReadWordTargetMeta(wordEl);
  if (!startIdx || !norm) return '';
  return `${textHash}:${startIdx}:${norm}`;
};

const getReadWordChoiceKey = (wordEl) => {
  return buildReadWordChoiceKey(readRawText ? hashReadText(readRawText) : '', wordEl);
};

const getSavedReadWordChoice = (wordEl) => {
  const key = getReadWordChoiceKey(wordEl);
  if (!key) return '';
  return typeof readWordChoices[key] === 'string' ? readWordChoices[key] : '';
};

/** Loads the saved word choices for the paragraph currently open from IndexedDB. */
const loadReadWordChoicesForText = () => {
  readWordChoices = {};
  if (!readRawText) return;
  const seq = ++readWordChoicesLoadSeq;
  AppApi.getReadWordChoicesForText(hashReadText(readRawText))
    .then((map) => {
      if (seq !== readWordChoicesLoadSeq) return;
      // Local choices made while the request was in flight take priority over the saved copy
      readWordChoices = Object.assign({}, (map && typeof map === 'object') ? map : {}, readWordChoices);
      if (readWordRatings.size > 0) {
        applyReadMatchHighlights();
      }
    })
    .catch(() => {
      // Non-fatal: taps simply fall back to the picker until the next paragraph load
    });
};

const setSavedReadWordChoice = (wordEl, cardKey) => {
  const key = getReadWordChoiceKey(wordEl);
  if (!key || !cardKey) return;
  readWordChoices[key] = cardKey;
  setSyncBadge('syncing', 'Saving choice', 'read');
  AppApi.saveReadWordChoice({ choiceKey: key, cardKey })
    .then(() => setSyncBadge('saved', 'Saved', 'read'))
    .catch(() => setSyncBadge('error', 'Save error', 'read'));
};

const READ_LONG_PRESS_MS = 380;
const READ_MAX_WORDS = 3000;
const READ_MOVE_SLOP_PX = 10;
const READ_LOOKUP_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const readLookupCache = new Map();

const getActiveReadMaxPhraseLen = () => {
  if (typeof getReadMaxPhraseLen === 'function') {
    const v = getReadMaxPhraseLen();
    if (Number.isFinite(v) && v >= 1 && v <= 4) return v;
  }
  return 3;
};

const getReadLookupCacheKey = (text, maxPhraseLen) => `${maxPhraseLen}:${hashReadText(text)}`;

const getCachedReadLookup = (cacheKey) => {
  const entry = readLookupCache.get(cacheKey);
  if (!entry) return null;
  if (Date.now() - entry.cachedAt > READ_LOOKUP_CACHE_TTL_MS) {
    readLookupCache.delete(cacheKey);
    return null;
  }
  return entry;
};

const setCachedReadLookup = (cacheKey, res) => {
  if (!cacheKey) return;
  readLookupCache.set(cacheKey, {
    cards: (res && res.cards) ? res.cards : {},
    wordMap: (res && res.wordMap) ? res.wordMap : {},
    language: (res && res.language) ? res.language : 'norsk',
    cachedAt: Date.now()
  });
};

const READ_RATING_LABELS = Object.freeze({
  1: 'Hard',
  2: 'Normal',
  3: 'Easy',
  4: 'Master'
});

const tokenizeParagraphToWords = (text) => {
  const tokens = [];
  const wordRegex = /([\p{L}]+(?:['’-][\p{L}]+)*)/gu;
  let lastIdx = 0;
  let m;
  while ((m = wordRegex.exec(text)) !== null) {
    if (m.index > lastIdx) {
      tokens.push({ type: 'sep', text: text.slice(lastIdx, m.index) });
    }
    const word = m[0];
    tokens.push({ type: 'word', text: word, norm: word.toLowerCase() });
    lastIdx = m.index + word.length;
  }
  if (lastIdx < text.length) {
    tokens.push({ type: 'sep', text: text.slice(lastIdx) });
  }
  return tokens;
};

const showReadToast = (msg, variant = 'info', durationMs = 2600) => {
  const el = document.getElementById('read-toast');
  if (!el) return;
  if (readToastTimer) {
    clearTimeout(readToastTimer);
    readToastTimer = null;
  }
  el.className = `read-toast toast-${variant}`;
  el.innerText = msg;
  el.classList.remove('hidden');
  if (durationMs > 0) {
    readToastTimer = setTimeout(() => {
      el.classList.add('hidden');
      readToastTimer = null;
    }, durationMs);
  }
};

const hideReadToast = () => {
  if (readToastTimer) {
    clearTimeout(readToastTimer);
    readToastTimer = null;
  }
  document.getElementById('read-toast')?.classList.add('hidden');
};

const getReadPhraseSpanNodes = (wordEl) => {
  if (!wordEl) return [];
  const startIdx = wordEl.getAttribute('data-phrase-start-idx');
  const phraseNorm = wordEl.getAttribute('data-phrase-norm');
  if (!startIdx || !phraseNorm) return [wordEl];
  const container = wordEl.parentElement;
  if (!container) return [wordEl];

  const phraseWords = Array.from(container.querySelectorAll('.read-word')).filter(
    (el) => el.getAttribute('data-phrase-start-idx') === startIdx && el.getAttribute('data-phrase-norm') === phraseNorm
  );
  if (phraseWords.length <= 1) return [wordEl];

  const nodes = [];
  let cur = phraseWords[0];
  const last = phraseWords[phraseWords.length - 1];
  while (cur) {
    nodes.push(cur);
    if (cur === last) break;
    cur = cur.nextSibling;
  }
  return nodes;
};

const resolveReadWordElFromTarget = (target, container) => {
  if (!target || !container) return null;
  const direct = target.closest?.('.read-word');
  if (direct && container.contains(direct)) return direct;
  const sep = target.closest?.('.read-sep.is-phrase-sep');
  if (sep && container.contains(sep)) {
    let cur = sep.previousSibling;
    while (cur) {
      if (cur.classList?.contains('read-word')) return cur;
      cur = cur.previousSibling;
    }
  }
  return null;
};

const setSelectedReadWordEl = (el) => {
  const container = document.getElementById('read-paragraph');
  if (container) {
    for (const prev of container.querySelectorAll('.read-word.is-selected, .read-sep.is-selected')) {
      prev.classList.remove('is-selected');
    }
  } else if (selectedReadWordEl) {
    selectedReadWordEl.classList.remove('is-selected');
  }
  selectedReadWordEl = el || null;
  if (selectedReadWordEl) {
    for (const node of getReadPhraseSpanNodes(selectedReadWordEl)) {
      node.classList?.add('is-selected');
    }
  }
};

let isReadInputLocked = false;
let readHomePage = 'input';
let readOriginPage = 'input';
let suppressReadHomeClick = false;
let readJustPasted = false;

const hasReadInputText = () => Boolean(document.getElementById('read-textarea')?.value?.trim());

const setReadHomePage = (page, { animate = true } = {}) => {
  const target = page === 'saved' ? 'saved' : 'input';
  readHomePage = target;

  const track = document.getElementById('read-home-track');
  const indicator = document.getElementById('read-home-tab-indicator');
  const tabInput = document.getElementById('read-home-tab-input');
  const tabSaved = document.getElementById('read-home-tab-saved');

  if (tabInput) {
    tabInput.classList.toggle('is-active', target === 'input');
    tabInput.setAttribute('aria-selected', String(target === 'input'));
  }
  if (tabSaved) {
    tabSaved.classList.toggle('is-active', target === 'saved');
    tabSaved.setAttribute('aria-selected', String(target === 'saved'));
  }

  if (track) {
    if (!animate) track.style.transition = 'none';
    track.style.transform = target === 'saved' ? 'translate3d(-50%, 0, 0)' : 'translate3d(0%, 0, 0)';
    if (!animate) {
      void track.offsetWidth;
      track.style.transition = '';
    }
  }
  if (indicator) {
    if (!animate) indicator.style.transition = 'none';
    indicator.style.transform = target === 'saved' ? 'translateX(100%)' : 'translateX(0%)';
    if (!animate) {
      void indicator.offsetWidth;
      indicator.style.transition = '';
    }
  }

  if (target === 'saved') {
    const ta = document.getElementById('read-textarea');
    if (ta && document.activeElement === ta) ta.blur();
    loadSavedReadTexts(!readSavedLoaded);
  }
};

const setReadInputLocked = (locked) => {
  isReadInputLocked = Boolean(locked);
  const panel = document.getElementById('read-input-panel');
  const ta = document.getElementById('read-textarea');
  const sub = document.getElementById('read-input-sub');
  const readyHead = document.getElementById('read-input-ready-head');
  const swipeSavedHint = document.getElementById('read-swipe-saved-hint');
  const composerGoBtn = document.getElementById('read-composer-go-btn');

  panel?.classList.toggle('is-locked', isReadInputLocked);
  swipeSavedHint?.classList.toggle('hidden', isReadInputLocked);
  readyHead?.classList.toggle('hidden', !isReadInputLocked);

  if (ta) {
    ta.readOnly = isReadInputLocked;
    if (isReadInputLocked && document.activeElement === ta) {
      ta.blur();
    }
  }
  if (composerGoBtn) {
    composerGoBtn.classList.toggle('hidden', isReadInputLocked || !hasReadInputText());
  }
  if (sub) {
    sub.innerText = isReadInputLocked ? 'Ready — swipe to check' : 'Paste a paragraph to begin';
  }
};

const onReadTextareaInput = (e, opts) => {
  const panel = document.getElementById('read-input-panel');
  const ta = document.getElementById('read-textarea');
  const countEl = document.getElementById('read-input-word-count');
  const composerGoBtn = document.getElementById('read-composer-go-btn');
  const rawVal = ta ? ta.value : '';
  const val = rawVal.trim();
  const wordCount = val ? tokenizeParagraphToWords(val).filter((t) => t.type === 'word').length : 0;

  panel?.classList.toggle('has-text', rawVal.length > 0);

  const isPaste = Boolean(
    opts?.forceLock ||
    readJustPasted ||
    e?.inputType === 'insertFromPaste' ||
    e?.inputType === 'insertFromDrop'
  );
  readJustPasted = false;

  if (countEl) countEl.innerText = `${wordCount} ${wordCount === 1 ? 'word' : 'words'}`;

  if (wordCount > 0) {
    if (isPaste || isReadInputLocked) {
      if (!isReadInputLocked) setReadInputLocked(true);
    } else {
      composerGoBtn?.classList.remove('hidden');
    }
  } else {
    composerGoBtn?.classList.add('hidden');
    if (isReadInputLocked) {
      setReadInputLocked(false);
    }
  }
};

const onReadTextareaKeydown = (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && hasReadInputText()) {
    e.preventDefault();
    analyzeReadParagraph();
  }
};

const dropReadInput = () => {
  const ta = document.getElementById('read-textarea');
  if (ta) {
    ta.value = '';
  }
  readJustPasted = false;
  setReadInputLocked(false);
  onReadTextareaInput();
};

const dropReadReader = () => {
  hideReadToast();
  activeSavedReadId = null;
  activeSavedReadTitle = '';
  lastReadMatchedCount = 0;
  updateReadSavedCountUI();

  document.getElementById('read-reader-panel')?.classList.add('hidden');
  document.getElementById('read-home-panel')?.classList.remove('hidden');

  if (readOriginPage === 'saved') {
    setReadHomePage('saved', { animate: false });
    renderSavedReadTexts();
  } else {
    dropReadInput();
    setReadHomePage('input', { animate: false });
  }
};

const newReadParagraph = () => {
  readOriginPage = 'input';
  dropReadReader();
};

const initReadHomeSwipe = () => {
  const viewport = document.getElementById('read-home-viewport');
  const track = document.getElementById('read-home-track');
  const indicator = document.getElementById('read-home-tab-indicator');
  if (!viewport || !track) return;

  const LOCK_SLOP = 14;
  const FLICK_VEL = 0.45;
  const FLICK_MIN_DIST = 28;

  let active = false;
  let dragging = false;
  let aborted = false;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let viewportWidth = 1;
  let dx = 0;

  viewport.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // When input has text (locked or being typed), let the input card / textarea handle gestures
    if (readHomePage === 'input' && (isReadInputLocked || hasReadInputText())) return;

    active = true;
    dragging = false;
    aborted = false;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    startTime = Date.now();
    viewportWidth = Math.max(1, viewport.clientWidth || 320);
    dx = 0;
  });

  viewport.addEventListener('pointermove', (e) => {
    if (!active || aborted || e.pointerId !== pointerId) return;
    const curDx = e.clientX - startX;
    const curDy = e.clientY - startY;
    const absX = Math.abs(curDx);
    const absY = Math.abs(curDy);

    if (!dragging) {
      if (Math.max(absX, absY) < LOCK_SLOP) return;
      if (absX <= absY * 1.15) {
        aborted = true;
        active = false;
        return;
      }
      dragging = true;
      if (document.activeElement && document.activeElement.tagName === 'TEXTAREA') {
        document.activeElement.blur();
      }
      track.style.transition = 'none';
      if (indicator) indicator.style.transition = 'none';
      try { viewport.setPointerCapture(e.pointerId); } catch (_) {}
    }

    dx = curDx;
    const baseOffset = readHomePage === 'saved' ? -viewportWidth : 0;
    let effectiveDx = dx;
    if (readHomePage === 'input' && dx > 0) effectiveDx = dx * 0.22;
    if (readHomePage === 'saved' && dx < 0) effectiveDx = dx * 0.22;

    const offset = baseOffset + effectiveDx;
    track.style.transform = `translate3d(${offset.toFixed(1)}px, 0, 0)`;

    if (indicator) {
      const progress = Math.max(0, Math.min(1, -offset / viewportWidth));
      indicator.style.transform = `translateX(${(progress * 100).toFixed(1)}%)`;
    }
  });

  const finish = (e, cancelled) => {
    if (!active || e.pointerId !== pointerId) return;
    const wasDragging = dragging;
    const finalDx = dx;
    const elapsed = Math.max(1, Date.now() - startTime);

    active = false;
    dragging = false;
    pointerId = null;

    try {
      if (viewport.hasPointerCapture(e.pointerId)) viewport.releasePointerCapture(e.pointerId);
    } catch (_) {}

    if (!wasDragging) return;

    suppressReadHomeClick = true;
    setTimeout(() => { suppressReadHomeClick = false; }, 140);

    track.style.transition = '';
    if (indicator) indicator.style.transition = '';

    if (cancelled) {
      setReadHomePage(readHomePage, { animate: true });
      return;
    }

    const absX = Math.abs(finalDx);
    const velocity = absX / elapsed;
    const commitDist = Math.min(72, viewportWidth * 0.22);
    const passedThreshold = absX >= commitDist || (velocity >= FLICK_VEL && absX >= FLICK_MIN_DIST);

    if (readHomePage === 'input' && finalDx < 0 && passedThreshold) {
      setReadHomePage('saved', { animate: true });
    } else if (readHomePage === 'saved' && finalDx > 0 && passedThreshold) {
      setReadHomePage('input', { animate: true });
    } else {
      setReadHomePage(readHomePage, { animate: true });
    }
  };

  viewport.addEventListener('pointerup', (e) => finish(e, false));
  viewport.addEventListener('pointercancel', (e) => finish(e, true));
};

const initReadInputSwipe = () => {
  const panel = document.getElementById('read-input-panel');
  const stamp = document.getElementById('read-swipe-stamp');
  if (!panel) return;

  const LOCK_SLOP = 16;
  const COMMIT_DIST = 72;
  const FLICK_VEL = 0.6;
  const FLICK_MIN_DIST = 34;

  let active = false;
  let dragging = false;
  let aborted = false;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let dx = 0;

  const clearVisuals = () => {
    panel.classList.remove('swipe-drop', 'swipe-check');
    if (stamp) {
      stamp.className = 'read-swipe-stamp';
      stamp.innerText = '';
    }
  };

  const snapBack = () => {
    clearVisuals();
    panel.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease';
    panel.style.transform = '';
    panel.style.opacity = '';
    panel.addEventListener('transitionend', () => {
      panel.style.transition = '';
    }, { once: true });
  };

  panel.addEventListener('pointerdown', (e) => {
    if (!isReadInputLocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target?.closest?.('button')) return;

    active = true;
    dragging = false;
    aborted = false;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    startTime = Date.now();
    dx = 0;
    panel.classList.add('is-swiping');
  });

  panel.addEventListener('pointermove', (e) => {
    if (!active || aborted || e.pointerId !== pointerId) return;
    const curDx = e.clientX - startX;
    const curDy = e.clientY - startY;
    const absX = Math.abs(curDx);
    const absY = Math.abs(curDy);

    if (!dragging) {
      if (Math.max(absX, absY) < LOCK_SLOP) return;
      if (absX <= absY * 1.15) {
        aborted = true;
        active = false;
        panel.classList.remove('is-swiping');
        return;
      }
      dragging = true;
      panel.style.transition = 'none';
      try { panel.setPointerCapture(e.pointerId); } catch (_) {}
    }

    dx = curDx;
    const rot = Math.max(-7, Math.min(7, dx * 0.035));
    panel.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0) rotate(${rot.toFixed(2)}deg)`;

    const isDrop = dx < -18;
    const isCheck = dx > 18;
    panel.classList.toggle('swipe-drop', isDrop);
    panel.classList.toggle('swipe-check', isCheck);
    if (stamp) {
      if (isDrop) {
        stamp.className = 'read-swipe-stamp is-visible is-drop';
        stamp.innerText = '← Drop';
      } else if (isCheck) {
        stamp.className = 'read-swipe-stamp is-visible is-check';
        stamp.innerText = 'Check →';
      } else {
        stamp.className = 'read-swipe-stamp';
        stamp.innerText = '';
      }
    }
  });

  const finish = (e, cancelled) => {
    if (!active || e.pointerId !== pointerId) return;
    const wasDragging = dragging;
    const finalDx = dx;
    const elapsed = Math.max(1, Date.now() - startTime);

    active = false;
    dragging = false;
    pointerId = null;
    panel.classList.remove('is-swiping');

    try {
      if (panel.hasPointerCapture(e.pointerId)) panel.releasePointerCapture(e.pointerId);
    } catch (_) {}

    if (!wasDragging) return;
    if (cancelled) {
      snapBack();
      return;
    }

    const absX = Math.abs(finalDx);
    const velocity = absX / elapsed;
    const shouldCommit = absX >= COMMIT_DIST || (velocity >= FLICK_VEL && absX >= FLICK_MIN_DIST);

    if (!shouldCommit) {
      snapBack();
      return;
    }

    const goRight = finalDx > 0;
    panel.style.transition = 'transform 0.18s ease-out, opacity 0.18s ease-out';
    panel.style.transform = `translate3d(${goRight ? '110%' : '-110%'}, 0, 0) rotate(${goRight ? 8 : -8}deg)`;
    panel.style.opacity = '0';

    setTimeout(() => {
      clearVisuals();
      panel.style.transition = '';
      panel.style.transform = '';
      panel.style.opacity = '';
      if (goRight) {
        analyzeReadParagraph();
      } else {
        dropReadInput();
      }
    }, 175);
  };

  panel.addEventListener('pointerup', (e) => finish(e, false));
  panel.addEventListener('pointercancel', (e) => finish(e, true));
};

/** Keeps the text up to and including the Nth word, preserving original spacing and punctuation. */
const truncateToWordLimit = (text, maxWords) => {
  const wordRegex = /([\p{L}]+(?:['’-][\p{L}]+)*)/gu;
  let count = 0;
  let m;
  while ((m = wordRegex.exec(text)) !== null) {
    count++;
    if (count === maxWords) {
      return text.slice(0, m.index + m[0].length);
    }
  }
  return text;
};

const analyzeReadParagraph = () => {
  const ta = document.getElementById('read-textarea');
  let text = ta ? ta.value.trim() : '';
  if (!text) {
    ta?.focus();
    return;
  }

  const wordTotal = tokenizeParagraphToWords(text).filter((t) => t.type === 'word').length;
  if (wordTotal > READ_MAX_WORDS) {
    text = truncateToWordLimit(text, READ_MAX_WORDS);
    if (ta) {
      ta.value = text;
      onReadTextareaInput();
    }
    showReadToast(`Text was longer than ${READ_MAX_WORDS} words, so it was cut to ${READ_MAX_WORDS}.`, 'info', 3600);
  }

  readRawText = text;
  readCardsByKey = {};
  readWordMap = {};
  readWordRatings.clear();
  activeSavedReadId = null;
  activeSavedReadTitle = '';
  lastReadMatchedCount = 0;
  updateReadSavedCountUI();
  hideReadToast();

  const tokens = tokenizeParagraphToWords(text);
  const uniqueSet = new Set();
  for (const tok of tokens) {
    if (tok.type === 'word') uniqueSet.add(tok.norm);
  }
  readUniqueWords = Array.from(uniqueSet);

  readOriginPage = 'input';
  document.getElementById('read-home-panel')?.classList.add('hidden');
  document.getElementById('read-reader-panel')?.classList.remove('hidden');

  renderReadParagraphTokens(tokens);
  fetchReadWordMatches();
};

const renderReadParagraphTokens = (tokens) => {
  const container = document.getElementById('read-paragraph');
  if (!container) return;
  selectedReadWordEl = null;
  loadReadWordChoicesForText();

  const html = tokens.map((tok, idx) => {
    if (tok.type === 'word') {
      return `<span class="read-word" role="button" tabindex="0" data-idx="${idx}" data-word="${escapeHtml(tok.text)}" data-norm="${escapeHtml(tok.norm)}">${escapeHtml(tok.text)}</span>`;
    }
    return `<span class="read-sep">${escapeHtml(tok.text).replace(/\r?\n/g, '<br>')}</span>`;
  }).join('');

  container.innerHTML = html;
  const scrollEl = document.getElementById('read-paragraph-scroll');
  if (scrollEl) scrollEl.scrollTop = 0;
};

const canJoinReadWordEls = (elA, elB) => {
  if (!elA || !elB) return false;
  let cur = elA.nextSibling;
  let hasSep = false;
  while (cur && cur !== elB) {
    if (!cur.classList?.contains('read-sep')) return false;
    if (cur.querySelector?.('br')) return false;
    const txt = cur.textContent || '';
    if (!/^[ \t]+$/.test(txt)) return false;
    hasSep = true;
    cur = cur.nextSibling;
  }
  return cur === elB && hasSep;
};

const clearReadWordPhraseMeta = (el) => {
  el.removeAttribute('data-phrase-norm');
  el.removeAttribute('data-phrase-text');
  el.removeAttribute('data-phrase-start-idx');
  el.removeAttribute('data-phrase-len');
  el.classList.remove('is-phrase-start', 'is-phrase-mid', 'is-phrase-end');
};

const getReadOccurrenceRatedScore = (entries, occKey) => {
  if (!Array.isArray(entries) || entries.length === 0) return 0;
  let resolvedCardKey = '';
  if (entries.length === 1) {
    resolvedCardKey = (entries[0] && entries[0].key) || '';
  } else if (occKey) {
    const savedKey = typeof readWordChoices[occKey] === 'string' ? readWordChoices[occKey] : '';
    if (savedKey && entries.some((entry) => entry && entry.key === savedKey)) {
      resolvedCardKey = savedKey;
    }
  }
  return resolvedCardKey ? (readWordRatings.get(resolvedCardKey) || 0) : 0;
};

const applyReadMatchHighlights = () => {
  const container = document.getElementById('read-paragraph');
  if (!container) return;

  const wordEls = Array.from(container.querySelectorAll('.read-word'));
  for (const sep of container.querySelectorAll('.read-sep.is-phrase-sep')) {
    sep.classList.remove('is-phrase-sep', 'is-matched', 'is-rated-1', 'is-rated-2', 'is-rated-3', 'is-rated-4');
  }
  const matchedUnique = new Set();
  const textHash = readRawText ? hashReadText(readRawText) : '';
  const maxLen = getActiveReadMaxPhraseLen();

  let i = 0;
  while (i < wordEls.length) {
    let matchedLen = 0;
    let matchedNorm = '';
    let matchedEntries = null;

    for (let len = Math.min(maxLen, wordEls.length - i); len >= 1; len--) {
      let joinable = true;
      for (let k = 1; k < len; k++) {
        if (!canJoinReadWordEls(wordEls[i + k - 1], wordEls[i + k])) {
          joinable = false;
          break;
        }
      }
      if (!joinable) continue;

      const candidateNorm = len === 1
        ? (wordEls[i].getAttribute('data-norm') || '')
        : wordEls.slice(i, i + len).map((el) => el.getAttribute('data-norm') || '').join(' ');

      const entries = readWordMap[candidateNorm];
      if (Array.isArray(entries) && entries.length > 0) {
        matchedLen = len;
        matchedNorm = candidateNorm;
        matchedEntries = entries;
        break;
      }
    }

    if (matchedLen > 1) {
      const spanEls = wordEls.slice(i, i + matchedLen);
      const startIdx = spanEls[0].getAttribute('data-idx') || '';
      const phraseText = spanEls.map((el) => el.getAttribute('data-word') || '').join(' ');
      const occKey = textHash && startIdx ? `${textHash}:${startIdx}:${matchedNorm}` : '';
      const ratedScore = getReadOccurrenceRatedScore(matchedEntries, occKey);

      for (let k = 0; k < spanEls.length; k++) {
        const el = spanEls[k];
        el.setAttribute('data-phrase-norm', matchedNorm);
        el.setAttribute('data-phrase-text', phraseText);
        el.setAttribute('data-phrase-start-idx', startIdx);
        el.setAttribute('data-phrase-len', String(matchedLen));
        el.classList.toggle('is-phrase-start', k === 0);
        el.classList.toggle('is-phrase-mid', k > 0 && k < spanEls.length - 1);
        el.classList.toggle('is-phrase-end', k === spanEls.length - 1);
        el.classList.toggle('is-matched', !ratedScore);
        el.classList.toggle('is-rated-1', ratedScore === 1);
        el.classList.toggle('is-rated-2', ratedScore === 2);
        el.classList.toggle('is-rated-3', ratedScore === 3);
        el.classList.toggle('is-rated-4', ratedScore === 4);
      }
      let sepCur = spanEls[0].nextSibling;
      const lastSpanEl = spanEls[spanEls.length - 1];
      while (sepCur && sepCur !== lastSpanEl) {
        if (sepCur.classList?.contains('read-sep')) {
          sepCur.classList.add('is-phrase-sep');
          sepCur.classList.toggle('is-matched', !ratedScore);
          sepCur.classList.toggle('is-rated-1', ratedScore === 1);
          sepCur.classList.toggle('is-rated-2', ratedScore === 2);
          sepCur.classList.toggle('is-rated-3', ratedScore === 3);
          sepCur.classList.toggle('is-rated-4', ratedScore === 4);
        }
        sepCur = sepCur.nextSibling;
      }
      matchedUnique.add(matchedNorm);
      i += matchedLen;
    } else {
      const el = wordEls[i];
      clearReadWordPhraseMeta(el);
      const isMatched = matchedLen === 1;
      const occKey = buildReadWordChoiceKey(textHash, el);
      const ratedScore = isMatched ? getReadOccurrenceRatedScore(matchedEntries, occKey) : 0;
      el.classList.toggle('is-matched', isMatched && !ratedScore);
      el.classList.toggle('is-rated-1', ratedScore === 1);
      el.classList.toggle('is-rated-2', ratedScore === 2);
      el.classList.toggle('is-rated-3', ratedScore === 3);
      el.classList.toggle('is-rated-4', ratedScore === 4);
      if (isMatched) matchedUnique.add(matchedNorm);
      i += 1;
    }
  }

  lastReadMatchedCount = matchedUnique.size;
  const pill = document.getElementById('read-stats-pill');
  const textEl = document.getElementById('read-stats-text');
  if (pill) pill.classList.remove('is-loading');
  if (textEl) {
    textEl.innerText = `${matchedUnique.size} matched · ${readUniqueWords.length} unique`;
  }
};

const fetchReadWordMatches = ({ bypassCache = false } = {}) => {
  const pill = document.getElementById('read-stats-pill');
  const textEl = document.getElementById('read-stats-text');

  if (readUniqueWords.length === 0 || !readRawText) {
    readCardsByKey = {};
    readWordMap = {};
    readParagraphLanguage = 'norsk';
    applyReadMatchHighlights();
    syncActiveSavedReadProgress();
    return;
  }

  const maxPhraseLen = getActiveReadMaxPhraseLen();
  const cacheKey = getReadLookupCacheKey(readRawText, maxPhraseLen);
  const cached = bypassCache ? null : getCachedReadLookup(cacheKey);
  const isBackgroundRefresh = Boolean(cached);

  if (cached) {
    readCardsByKey = cached.cards;
    readWordMap = cached.wordMap;
    readParagraphLanguage = cached.language;
    applyReadMatchHighlights();
    syncActiveSavedReadProgress();
  } else {
    if (pill) pill.classList.add('is-loading');
    if (textEl) textEl.innerText = 'Checking words...';
    setSyncBadge('syncing', 'Checking words...', 'read');
  }

  const seq = ++readLookupSeq;
  const textToLookup = readRawText;
  AppApi.lookupParagraphWords(textToLookup, maxPhraseLen)
    .then((res) => {
      setCachedReadLookup(cacheKey, res);
      if (seq !== readLookupSeq) return;
      const prevMatchedCount = lastReadMatchedCount;
      if (!isBackgroundRefresh) {
        setSyncBadge('saved', 'Synced', 'read');
      }
      readCardsByKey = (res && res.cards) ? res.cards : {};
      readWordMap = (res && res.wordMap) ? res.wordMap : {};
      readParagraphLanguage = (res && res.language) ? res.language : 'norsk';
      applyReadMatchHighlights();
      if (!isBackgroundRefresh || lastReadMatchedCount !== prevMatchedCount) {
        syncActiveSavedReadProgress();
      }
    })
    .catch((err) => {
      if (seq !== readLookupSeq) return;
      if (isBackgroundRefresh) return;
      setSyncBadge('error', 'Lookup failed', 'read');
      if (pill) pill.classList.remove('is-loading');
      if (textEl) textEl.innerText = 'Lookup failed';
      showReadToast(err?.message || 'Failed to check words.', 'err', 3200);
    });
};

const onReadMaxPhraseLenChanged = () => {
  if (readRawText && readUniqueWords.length > 0) {
    fetchReadWordMatches();
  }
};

const refreshReadParagraphMatches = () => {
  if (!readRawText || readUniqueWords.length === 0) return;
  const btn = document.getElementById('read-refresh-btn');
  if (btn) {
    btn.classList.remove('is-spinning');
    void btn.offsetWidth;
    btn.classList.add('is-spinning');
  }
  fetchReadWordMatches({ bypassCache: true });
};

/** Called by ScriptAddWord after a new word is saved so the paragraph updates automatically. */
const onWordAddedInReadTab = () => {
  if (readRawText && readUniqueWords.length > 0) {
    fetchReadWordMatches({ bypassCache: true });
  }
};

/* Word-Level Tap & Long-Press Handler (No Text Selection) */
const handleReadWordTap = (wordEl) => {
  if (!wordEl) return;
  setSelectedReadWordEl(wordEl);

  const { text: wordText, norm: wordNorm } = getReadWordTargetMeta(wordEl);
  const entries = readWordMap[wordNorm];

  if (Array.isArray(entries) && entries.length > 0) {
    hideReadToast();
    if (entries.length > 1) {
      const savedCardKey = getSavedReadWordChoice(wordEl);
      const savedIdx = savedCardKey
        ? entries.findIndex((entry) => entry && entry.key === savedCardKey)
        : -1;
      if (savedIdx !== -1) {
        openReadStudySheet(entries, wordText, savedIdx, wordEl);
      } else {
        openReadMatchPicker(entries, wordText, wordEl);
      }
    } else {
      openReadStudySheet(entries, wordText, 0, wordEl);
    }
  } else {
    showReadToast(`"${wordText}" is not in your deck — hold word to add`, 'info', 2600);
  }
};

const handleReadWordTripleTap = (wordEl) => {
  if (!wordEl) return;
  setSelectedReadWordEl(wordEl);

  const { text: wordText, norm: wordNorm } = getReadWordTargetMeta(wordEl);
  const entries = readWordMap[wordNorm];

  if (Array.isArray(entries) && entries.length > 1) {
    hideReadToast();
    openReadMatchPicker(entries, wordText, wordEl);
  } else if (Array.isArray(entries) && entries.length === 1) {
    hideReadToast();
    openReadStudySheet(entries, wordText, 0, wordEl);
  } else {
    showReadToast(`"${wordText}" is not in your deck — hold word to add`, 'info', 2600);
  }
};

const extractSentenceForWordEl = (wordEl, { full = false } = {}) => {
  if (!wordEl) return '';
  const END_RE = /[.!?\n]/;
  const getNodeText = (node) => {
    if (!node) return '';
    if (!node.querySelector?.('br')) return node.textContent || '';
    return Array.from(node.childNodes)
      .map((ch) => (ch.nodeName === 'BR' ? '\n' : (ch.textContent || '')))
      .join('');
  };

  // Collect text before wordEl back to the nearest sentence boundary
  const beforeParts = [];
  let cur = wordEl.previousSibling;
  while (cur) {
    const txt = getNodeText(cur);
    if (cur.classList?.contains('read-sep') && END_RE.test(txt)) {
      const lastIdx = Math.max(
        txt.lastIndexOf('.'),
        txt.lastIndexOf('!'),
        txt.lastIndexOf('?'),
        txt.lastIndexOf('\n')
      );
      const tail = txt.slice(lastIdx + 1);
      if (tail) beforeParts.push(tail);
      break;
    }
    beforeParts.push(txt);
    cur = cur.previousSibling;
  }
  beforeParts.reverse();

  // Collect text from wordEl forward to the nearest sentence boundary
  const afterParts = [wordEl.textContent || ''];
  cur = wordEl.nextSibling;
  while (cur) {
    const txt = getNodeText(cur);
    if (cur.classList?.contains('read-sep') && END_RE.test(txt)) {
      const match = txt.match(/[.!?\n]/);
      if (match && typeof match.index === 'number') {
        const endChar = match[0];
        const head = endChar === '\n' ? txt.slice(0, match.index) : txt.slice(0, match.index + 1);
        if (head) afterParts.push(head);
      }
      break;
    }
    afterParts.push(txt);
    cur = cur.nextSibling;
  }

  const beforeStr = beforeParts.join('');
  const fullStr = beforeStr + afterParts.join('');
  if (full) {
    return fullStr.replace(/\s+/g, ' ').trim();
  }

  // Cap the context to a window around the word so long unpunctuated text never floods the sheet
  const SIDE_CHARS = 150;
  const wordStart = beforeStr.length;
  const wordEnd = wordStart + (wordEl.textContent || '').length;
  let start = Math.max(0, wordStart - SIDE_CHARS);
  let end = Math.min(fullStr.length, wordEnd + SIDE_CHARS);
  if (start > 0) {
    const sp = fullStr.slice(start).search(/\s/);
    if (sp !== -1 && start + sp < wordStart) start += sp + 1;
  }
  if (end < fullStr.length) {
    const seg = fullStr.slice(wordEnd, end);
    const lastSp = seg.search(/\s\S*$/);
    if (lastSp !== -1) end = wordEnd + lastSp;
  }
  const prefix = start > 0 ? '… ' : '';
  const suffix = end < fullStr.length ? ' …' : '';
  return (prefix + fullStr.slice(start, end) + suffix).replace(/\s+/g, ' ').trim();
};

const handleReadWordDoubleTap = (wordEl) => {
  if (!wordEl) return;
  setSelectedReadWordEl(wordEl);
  const sentence = extractSentenceForWordEl(wordEl, { full: true });
  if (!sentence) return;
  try { navigator.vibrate?.(12); } catch (_) {}
  showReadToast('Reading sentence…', 'info', 1800);
  speakText(sentence);
};

const handleReadWordLongPress = (wordEl, includeSentence = false, customText = '') => {
  if (!wordEl) return;
  try { window.getSelection?.()?.removeAllRanges(); } catch (_) {}
  setSelectedReadWordEl(wordEl);
  const wordText = (customText || '').trim() || wordEl.getAttribute('data-word') || '';
  if (!wordText) return;

  let prefill = wordText;
  if (includeSentence) {
    const sentence = extractSentenceForWordEl(wordEl);
    if (sentence) {
      const label = /\s/.test(wordText) ? 'the phrase' : 'the word';
      prefill = `${label} "${wordText}" in the sentence "${sentence}"`;
    }
  }

  hideReadToast();
  openAddWordSheet(prefill);
  setTimeout(() => {
    try { window.getSelection?.()?.removeAllRanges(); } catch (_) {}
  }, 60);
};

const initReadParagraphInteractions = () => {
  const container = document.getElementById('read-paragraph');
  const scrollEl = document.getElementById('read-paragraph-scroll');
  if (!container || !scrollEl) return;

  // Strictly block any native text selection, drag, or long-press context menu
  const blockEvent = (e) => {
    e.preventDefault();
    return false;
  };
  scrollEl.addEventListener('selectstart', blockEvent);
  scrollEl.addEventListener('contextmenu', blockEvent);
  scrollEl.addEventListener('dragstart', blockEvent);

  let activeWordEl = null;
  let activePointerId = null;
  let startX = 0;
  let startY = 0;
  let moved = false;
  let longPressFired = false;
  let holdTimer = null;
  let holdAnchorWordEl = null;
  let holdCurrentWordEl = null;
  let holdIncludeSentence = false;
  let holdSelectedEls = [];
  let lastTappedWordEl = null;
  let lastTapTime = 0;
  let tapCount = 0;
  let tapTimer = null;
  const TAP_THEN_HOLD_WINDOW_MS = 600;
  const MULTI_TAP_WINDOW_MS = 320;

  const clearTapTimer = () => {
    if (tapTimer) {
      clearTimeout(tapTimer);
      tapTimer = null;
    }
  };

  const clearHoldSelection = () => {
    for (const el of holdSelectedEls) {
      el.classList.remove('is-hold-selected');
    }
    holdSelectedEls = [];
    isReadHoldSelecting = false;
    holdAnchorWordEl = null;
    holdCurrentWordEl = null;
    holdIncludeSentence = false;
  };

  const updateHoldSelection = (anchorEl, currentEl) => {
    for (const el of holdSelectedEls) {
      el.classList.remove('is-hold-selected');
    }
    holdSelectedEls = [];
    if (!anchorEl || !currentEl) return;

    const allWords = Array.from(container.querySelectorAll('.read-word'));
    const aIdx = allWords.indexOf(anchorEl);
    const bIdx = allWords.indexOf(currentEl);
    if (aIdx === -1 || bIdx === -1) return;

    const maxLen = getActiveReadMaxPhraseLen();
    const clampedBIdx = bIdx >= aIdx
      ? Math.min(bIdx, aIdx + maxLen - 1)
      : Math.max(bIdx, aIdx - (maxLen - 1));
    const start = Math.min(aIdx, clampedBIdx);
    const end = Math.max(aIdx, clampedBIdx);
    holdSelectedEls = allWords.slice(start, end + 1);
    for (const el of holdSelectedEls) {
      el.classList.add('is-hold-selected');
    }
  };

  const extractSelectedPhraseText = (wordEls) => {
    if (!Array.isArray(wordEls) || wordEls.length === 0) return '';
    if (wordEls.length === 1) return wordEls[0].getAttribute('data-word') || '';
    const first = wordEls[0];
    const last = wordEls[wordEls.length - 1];
    const parts = [];
    let cur = first;
    while (cur) {
      parts.push(cur.textContent || '');
      if (cur === last) break;
      cur = cur.nextSibling;
    }
    return parts.join('').replace(/\s+/g, ' ').trim();
  };

  // Prevent iOS Safari's double-tap-and-hold magnifier loupe without breaking normal scrolling
  container.addEventListener('touchstart', (e) => {
    const wordEl = resolveReadWordElFromTarget(e.target, container);
    if (!wordEl) return;
    if (wordEl === lastTappedWordEl && (Date.now() - lastTapTime <= TAP_THEN_HOLD_WINDOW_MS)) {
      e.preventDefault();
    }
  }, { passive: false });

  container.addEventListener('touchmove', (e) => {
    if (longPressFired || isReadHoldSelecting) {
      e.preventDefault();
    }
  }, { passive: false });

  const clearHold = () => {
    if (holdTimer) {
      clearTimeout(holdTimer);
      holdTimer = null;
    }
    for (const el of container.querySelectorAll('.read-word.is-holding, .read-sep.is-holding')) {
      el.classList.remove('is-holding');
    }
  };

  const resetGesture = () => {
    clearHold();
    activeWordEl = null;
    activePointerId = null;
    moved = false;
    longPressFired = false;
  };

  const finishHoldSelection = () => {
    const selectedEls = holdSelectedEls.slice();
    const anchor = holdAnchorWordEl;
    const includeSentence = holdIncludeSentence;
    clearHoldSelection();
    resetGesture();
    if (anchor && selectedEls.length > 0) {
      const phraseText = extractSelectedPhraseText(selectedEls);
      handleReadWordLongPress(anchor, includeSentence, phraseText);
    }
  };

  container.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const wordEl = resolveReadWordElFromTarget(e.target, container);
    if (!wordEl) return;

    clearHoldSelection();
    resetGesture();
    clearTapTimer();
    activeWordEl = wordEl;
    activePointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    moved = false;
    longPressFired = false;

    const isTapThenHold = wordEl === lastTappedWordEl && (Date.now() - lastTapTime <= TAP_THEN_HOLD_WINDOW_MS);

    for (const node of getReadPhraseSpanNodes(wordEl)) {
      node.classList?.add('is-holding');
    }
    holdTimer = setTimeout(() => {
      holdTimer = null;
      if (!activeWordEl || moved) return;
      longPressFired = true;
      isReadHoldSelecting = true;
      holdAnchorWordEl = activeWordEl;
      holdCurrentWordEl = activeWordEl;
      holdIncludeSentence = isTapThenHold;
      lastTappedWordEl = null;
      lastTapTime = 0;
      tapCount = 0;
      for (const el of container.querySelectorAll('.read-word.is-holding, .read-sep.is-holding')) {
        el.classList.remove('is-holding');
      }
      try { navigator.vibrate?.(18); } catch (_) {}
      try { window.getSelection?.()?.removeAllRanges(); } catch (_) {}
      updateHoldSelection(holdAnchorWordEl, holdCurrentWordEl);
      const maxLen = getActiveReadMaxPhraseLen();
      showReadToast(
        maxLen > 1 ? `Slide to select up to ${maxLen} words, release to add` : 'Release to add word',
        'info',
        2200
      );
    }, READ_LONG_PRESS_MS);
  });

  container.addEventListener('pointermove', (e) => {
    if (!activeWordEl || e.pointerId !== activePointerId) return;
    if (isReadHoldSelecting) {
      e.preventDefault();
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const hitWord = hit?.closest?.('.read-word');
      if (hitWord && container.contains(hitWord) && hitWord !== holdCurrentWordEl) {
        holdCurrentWordEl = hitWord;
        updateHoldSelection(holdAnchorWordEl, holdCurrentWordEl);
      }
      return;
    }
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > READ_MOVE_SLOP_PX) {
      moved = true;
      clearHold();
    }
  });

  container.addEventListener('pointerup', (e) => {
    if (!activeWordEl || e.pointerId !== activePointerId) return;
    if (isReadHoldSelecting) {
      finishHoldSelection();
      return;
    }
    const target = activeWordEl;
    const shouldTap = !moved && !longPressFired;
    resetGesture();
    if (shouldTap) {
      const now = Date.now();
      if (target === lastTappedWordEl && (now - lastTapTime <= MULTI_TAP_WINDOW_MS)) {
        tapCount += 1;
      } else {
        tapCount = 1;
      }
      lastTappedWordEl = target;
      lastTapTime = now;
      clearTapTimer();

      if (tapCount >= 3) {
        tapCount = 0;
        lastTappedWordEl = null;
        lastTapTime = 0;
        handleReadWordTripleTap(target);
      } else if (tapCount === 2) {
        const { norm: wordNorm } = getReadWordTargetMeta(target);
        const hasMultipleMatches = Array.isArray(readWordMap[wordNorm]) && readWordMap[wordNorm].length > 1;
        if (hasMultipleMatches) {
          tapTimer = setTimeout(() => {
            tapTimer = null;
            if (tapCount === 2) {
              tapCount = 0;
              lastTappedWordEl = null;
              lastTapTime = 0;
              handleReadWordDoubleTap(target);
            }
          }, MULTI_TAP_WINDOW_MS);
        } else {
          tapCount = 0;
          lastTappedWordEl = null;
          lastTapTime = 0;
          handleReadWordDoubleTap(target);
        }
      } else {
        tapTimer = setTimeout(() => {
          tapTimer = null;
          if (tapCount === 1) {
            tapCount = 0;
            handleReadWordTap(target);
          }
        }, MULTI_TAP_WINDOW_MS);
      }
    }
  });

  container.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== activePointerId) return;
    clearHoldSelection();
    resetGesture();
  });

  window.addEventListener('pointerup', (e) => {
    if (activeWordEl && e.pointerId === activePointerId) {
      if (isReadHoldSelecting) {
        finishHoldSelection();
      } else {
        resetGesture();
      }
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (activeWordEl && e.pointerId === activePointerId) {
      clearHoldSelection();
      resetGesture();
    }
  });

  container.addEventListener('keydown', (e) => {
    const wordEl = e.target?.closest?.('.read-word');
    if (!wordEl) return;
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleReadWordTap(wordEl);
    }
  });
};

/* Reader Study Card Auto-Reveal Timer (reuses shared createRevealTimer) */
const readRevealTimer = createRevealTimer({
  pillId: 'read-reveal-countdown',
  textId: 'read-reveal-countdown-text',
  barId: 'read-reveal-countdown-bar',
  fillId: 'read-reveal-countdown-fill',
  canRun: () => Boolean(isReadStudyOpen && !isReadStudyRevealed && !isReadStudyTransitioning && activeReadStudyCard),
  onTimeout: () => revealReadStudyAnswer()
});
const clearReadRevealTimer = () => readRevealTimer.clear();
const startReadRevealTimer = () => readRevealTimer.start();

const resetReadStudySwipeOverlay = () => {
  const stamp = document.getElementById('read-study-swipe-stamp');
  if (stamp) {
    stamp.className = 'swipe-stamp';
    stamp.style.opacity = '0';
    stamp.innerText = '';
  }
};

/* Reader Study Card Sheet & Rating */
const renderActiveReadStudyCard = () => {
  const match = activeReadStudyMatches[activeReadStudyMatchIdx];
  const card = match ? readCardsByKey[match.key] : null;
  if (!card) return;

  activeReadStudyCard = card;
  isReadStudyRevealed = false;
  isReadStudyTransitioning = false;
  speakRequestId++;
  stopCurrentAudio();

  const cardEl = document.getElementById('read-study-card');
  if (cardEl) {
    cardEl.classList.remove(...CARD_STATE_CLASSES);
    cardEl.style.transform = '';
    cardEl.style.opacity = '';
  }
  resetReadStudySwipeOverlay();

  const typeEl = document.getElementById('read-study-type');
  if (typeEl) {
    typeEl.innerText = card.sheet;
    typeEl.className = `badge ${getCategoryBadgeClass(card.sheet)}`;
  }
  document.getElementById('read-study-overdue')?.classList.toggle('hidden', !card.isOverdue);

  const switcherEl = document.getElementById('read-study-switcher');
  if (switcherEl) {
    if (activeReadStudyMatches.length > 1) {
      switcherEl.innerText = `${activeReadStudyMatchIdx + 1} / ${activeReadStudyMatches.length}`;
      switcherEl.classList.remove('hidden');
    } else {
      switcherEl.classList.add('hidden');
    }
  }

  // Norwegian paragraph: front = the matched Norwegian form (article allowed, e.g. "en dag", "dager").
  // English paragraph: front = English meaning.
  const matchedForm = (match && match.matchedForm) || '';
  const isNorskFront = readParagraphLanguage === 'norsk'
    && Boolean(matchedForm || activeReadStudySourceWord || card.norsk);
  const frontWord = isNorskFront
    ? (matchedForm || activeReadStudySourceWord || card.norsk || '')
    : (card.english || '');

  const ctxEl = document.getElementById('read-study-context');
  if (ctxEl) {
    const compareWord = isNorskFront ? frontWord : (card.norsk || '');
    if (activeReadStudySourceWord && activeReadStudySourceWord.toLowerCase() !== compareWord.toLowerCase()) {
      ctxEl.innerText = `In text: "${activeReadStudySourceWord}"`;
      ctxEl.classList.remove('hidden');
    } else {
      ctxEl.classList.add('hidden');
    }
  }

  const promptEl = document.getElementById('read-study-prompt');
  if (promptEl) {
    promptEl.innerText = frontWord;
  }

  const statsEl = document.getElementById('read-study-stats');
  if (statsEl) {
    const seen = card.daysSinceVisit > 10000 ? 'Never' : `${card.daysSinceVisit}d ago`;
    statsEl.innerText = `Avg score: ${card.avgScore} · Last visit: ${seen}`;
  }

  const noEl = document.getElementById('read-study-no');
  if (noEl) noEl.innerText = isNorskFront ? (card.english || '') : (card.norsk || '');

  const speakPill = document.getElementById('read-study-speak-pill');
  if (speakPill) resetSpeakerEl(speakPill);

  syncReadWordRateUI(card);
  toggleReadWordRateDrawer(false);

  const detailsToRender = (isNorskFront && card.norsk && frontWord.toLowerCase() !== card.norsk.toLowerCase())
    ? [{ label: 'Base form', value: card.norsk }, ...(card.details || [])]
    : card.details;

  renderWordDetails(detailsToRender, {
    ipaEl: document.getElementById('read-study-ipa'),
    catEl: document.getElementById('read-study-cat'),
    formsEl: document.getElementById('read-study-forms'),
    examplesEl: document.getElementById('read-study-examples')
  });

  document.getElementById('read-study-reveal-hint')?.classList.remove('hidden');
  document.getElementById('read-study-answer')?.classList.add('hidden');

  if (cardEl) cardEl.scrollTop = 0;
  startReadRevealTimer();
};

const openReadMatchPicker = (entries, sourceWord, wordEl = null) => {
  const modal = document.getElementById('read-match-picker-modal');
  const listEl = document.getElementById('read-match-picker-list');
  const subEl = document.getElementById('read-match-picker-sub');
  const countEl = document.getElementById('read-match-picker-count');
  if (!modal || !listEl || !Array.isArray(entries) || entries.length === 0) return;

  pendingReadMatchEntries = entries;
  pendingReadMatchSourceWord = sourceWord || '';
  pendingReadMatchWordEl = wordEl || activeReadStudyWordEl || selectedReadWordEl || null;

  if (subEl) {
    subEl.innerText = sourceWord ? `Matches for "${sourceWord}"` : 'Select the matching card';
  }
  if (countEl) {
    countEl.innerText = `${entries.length} matches`;
  }

  const savedKey = pendingReadMatchWordEl ? getSavedReadWordChoice(pendingReadMatchWordEl) : '';
  const currentKey = (isReadStudyOpen && activeReadStudyCard)
    ? `${activeReadStudyCard.sheet}:${activeReadStudyCard.row}`
    : savedKey;

  const html = entries.map((entry, idx) => {
    const card = readCardsByKey[entry.key];
    if (!card) return '';

    const isNorsk = readParagraphLanguage === 'norsk';
    const primary = isNorsk ? (card.norsk || card.english || '') : (card.english || card.norsk || '');
    const secondary = isNorsk ? (card.english || '') : (card.norsk || '');
    const matchedForm = entry.matchedForm || '';
    const showForm = matchedForm && matchedForm.toLowerCase() !== primary.toLowerCase();
    const exampleDetail = (card.details || []).find((d) =>
      String(d.label || '').toLowerCase().includes('example') && String(d.value || '').trim()
    );
    const example = exampleDetail ? parseExampleField(exampleDetail.value) : null;
    const exampleHtml = example && example.norsk
      ? `<div class="read-match-picker-example">` +
          `<div class="read-match-picker-example-no">${escapeHtml(example.norsk)}</div>` +
          (example.translation ? `<div class="read-match-picker-example-en">${escapeHtml(example.translation)}</div>` : '') +
        `</div>`
      : '';
    const ratedScore = readWordRatings.get(entry.key) || 0;
    const ratedLabel = ratedScore ? (READ_RATING_LABELS[ratedScore] || '') : '';
    const isCurrent = currentKey && entry.key === currentKey;

    return `<button type="button" class="read-match-picker-item${isCurrent ? ' is-current' : ''}" role="option" aria-selected="${isCurrent ? 'true' : 'false'}" onclick="selectReadMatchPickerItem(${idx})">` +
      `<div class="read-match-picker-item-top">` +
        `<div class="read-match-picker-badges">` +
          `<span class="badge ${getCategoryBadgeClass(card.sheet)}">${escapeHtml(card.sheet)}</span>` +
          (card.isOverdue ? `<span class="badge badge-overdue">Overdue</span>` : '') +
        `</div>` +
        (ratedLabel ? `<span class="read-match-picker-rated is-rated-${ratedScore}">${escapeHtml(ratedLabel)}</span>` : '') +
      `</div>` +
      `<div class="read-match-picker-primary">${escapeHtml(primary)}</div>` +
      (secondary ? `<div class="read-match-picker-secondary">${escapeHtml(secondary)}</div>` : '') +
      (showForm ? `<div class="read-match-picker-form">Matched form: ${escapeHtml(matchedForm)}</div>` : '') +
      exampleHtml +
    `</button>`;
  }).join('');

  listEl.innerHTML = html;
  listEl.scrollTop = 0;
  isReadMatchPickerOpen = true;
  modal.classList.remove('hidden');
};

const openReadMatchPickerFromStudy = () => {
  if (activeReadStudyMatches.length <= 1) return;
  openReadMatchPicker(activeReadStudyMatches, activeReadStudySourceWord, activeReadStudyWordEl);
};

const closeReadMatchPicker = () => {
  const modal = document.getElementById('read-match-picker-modal');
  if (modal) modal.classList.add('hidden');
  isReadMatchPickerOpen = false;
  pendingReadMatchEntries = [];
  pendingReadMatchSourceWord = '';
  pendingReadMatchWordEl = null;
};

const selectReadMatchPickerItem = (idx) => {
  const entries = pendingReadMatchEntries;
  const sourceWord = pendingReadMatchSourceWord;
  const wordEl = pendingReadMatchWordEl;
  closeReadMatchPicker();
  if (!Array.isArray(entries) || idx < 0 || idx >= entries.length) return;
  if (wordEl && entries[idx] && entries[idx].key) {
    setSavedReadWordChoice(wordEl, entries[idx].key);
    if (readWordRatings.size > 0) {
      applyReadMatchHighlights();
    }
  }
  openReadStudySheet(entries, sourceWord, idx, wordEl);
};

const openReadStudySheet = (entries, sourceWord, initialIdx = 0, wordEl = null) => {
  const sheet = document.getElementById('read-study-sheet');
  if (!sheet || !Array.isArray(entries) || entries.length === 0) return;

  activeReadStudyMatches = entries;
  activeReadStudyMatchIdx = (initialIdx >= 0 && initialIdx < entries.length) ? initialIdx : 0;
  activeReadStudySourceWord = sourceWord || '';
  activeReadStudyWordEl = wordEl || selectedReadWordEl || null;
  isReadStudyOpen = true;
  syncSheetOpenBodyClass();

  if (readStudyCloseTimer) {
    clearTimeout(readStudyCloseTimer);
    readStudyCloseTimer = null;
  }
  sheet.classList.remove('is-closing');
  sheet.style.transform = '';
  sheet.style.transition = '';
  renderActiveReadStudyCard();
  sheet.classList.remove('hidden');
};

let readStudyCloseTimer = null;

const closeReadStudySheet = () => {
  const sheet = document.getElementById('read-study-sheet');
  if (!sheet) return;
  clearReadRevealTimer();
  isReadStudyOpen = false;
  isReadStudyRevealed = false;
  isReadStudyTransitioning = false;
  activeReadStudyCard = null;
  activeReadStudyMatches = [];
  syncSheetOpenBodyClass();
  stopCurrentAudio();

  if (sheet.classList.contains('hidden')) {
    sheet.classList.remove('is-closing');
    resetReadStudySwipeOverlay();
    return;
  }
  if (sheet.classList.contains('is-closing')) return;

  sheet.style.transform = '';
  sheet.style.transition = '';
  sheet.classList.add('is-closing');
  if (readStudyCloseTimer) clearTimeout(readStudyCloseTimer);
  const closeDelayMs = Math.round(150 * ((typeof ANIM_SPEED_SCALES !== 'undefined' && ANIM_SPEED_SCALES[currentAnimSpeed]) || 1.55));
  readStudyCloseTimer = setTimeout(() => {
    readStudyCloseTimer = null;
    sheet.classList.remove('is-closing');
    sheet.classList.add('hidden');
    resetReadStudySwipeOverlay();
  }, closeDelayMs);
};

const cycleReadStudyMatch = () => {
  if (activeReadStudyMatches.length <= 1) return;
  activeReadStudyMatchIdx = (activeReadStudyMatchIdx + 1) % activeReadStudyMatches.length;
  renderActiveReadStudyCard();
};

const revealReadStudyAnswer = () => {
  if (suppressNextCardClick) {
    suppressNextCardClick = false;
    return;
  }
  if (isReadStudyRevealed || isReadStudyTransitioning || !activeReadStudyCard) return;
  clearReadRevealTimer();
  isReadStudyRevealed = true;

  const cardEl = document.getElementById('read-study-card');
  const frontEl = cardEl?.querySelector('.card-front');
  const beforeTop = frontEl ? frontEl.getBoundingClientRect().top : null;
  if (cardEl) {
    cardEl.classList.add('is-revealed');
    cardEl.scrollTop = 0;
  }
  document.getElementById('read-study-reveal-hint')?.classList.add('hidden');
  document.getElementById('read-study-answer')?.classList.remove('hidden');

  animateCardFrontFlip(cardEl, beforeTop);

  if (cardEl && typeof isSwipeEnabled === 'function' && isSwipeEnabled()) {
    cardEl.classList.add('swipe-ready');
    const hasScroll = cardEl.scrollHeight > cardEl.clientHeight + 2;
    cardEl.classList.toggle('no-scroll', !hasScroll);
  }

  if (isToggleOn('auto-speak')) {
    speakReadStudyPrimary();
  }
};

/* Per-Word Speech Rate Controls (reuses shared createWordRateController) */
const readWordRate = createWordRateController({
  prefix: 'read-word-rate',
  getCard: () => activeReadStudyCard
});
const syncReadWordRateUI = (card) => readWordRate.sync(card);
const toggleReadWordRateDrawer = (forceOpen) => readWordRate.toggleDrawer(forceOpen);
const setReadWordRatePreset = (rate) => readWordRate.setRate(rate);
const stepReadWordRate = (delta) => readWordRate.step(delta);
const resetReadWordRate = () => readWordRate.reset();

const speakReadStudyPrimary = () => {
  if (!activeReadStudyCard?.norsk) return;
  pulseButton(document.getElementById('read-study-hero'));
  speakText(activeReadStudyCard.norsk, document.getElementById('read-study-speak-pill'));
};

const rateReadStudyCard = (score) => {
  if (!isReadStudyRevealed || isReadStudyTransitioning || !activeReadStudyCard) return;
  clearReadRevealTimer();
  isReadStudyRevealed = false;
  isReadStudyTransitioning = true;

  const card = activeReadStudyCard;
  pulseButton(document.getElementById(`read-rate-btn-${score}`));
  speakRequestId++;
  stopCurrentAudio();

  pendingQueueTabs.add('read');
  pendingQueue.push({
    sheet: card.sheet,
    row: card.row,
    dttmMs: Date.now(),
    score
  });
  progressSummary.activeReviews = (Number(progressSummary.activeReviews) || 0) + 1;

  const cardKey = `${card.sheet}:${card.row}`;
  // Record the rating against the card so all occurrences resolving to this card highlight
  readWordRatings.set(cardKey, score);
  card.daysSinceVisit = 0;
  card.isOverdue = false;

  updateSyncUI();
  flushQueue();
  applyReadMatchHighlights();

  const cardEl = document.getElementById('read-study-card');
  if (cardEl) {
    cardEl.classList.remove('is-dragging', 'swipe-ready', 'swipe-tint-1', 'swipe-tint-2', 'swipe-tint-3', 'swipe-tint-4');
    cardEl.style.transform = '';
    cardEl.style.opacity = '';
    resetReadStudySwipeOverlay();
    const exitCls = (typeof EXIT_CLASS_BY_SCORE !== 'undefined' && EXIT_CLASS_BY_SCORE.get(score)) || 'card-exit-right';
    cardEl.classList.add(exitCls);
  }

  const label = READ_RATING_LABELS[score] || '';
  const exitDelayMs = Math.round(150 * ((typeof ANIM_SPEED_SCALES !== 'undefined' && ANIM_SPEED_SCALES[currentAnimSpeed]) || 1.55));
  setTimeout(() => {
    closeReadStudySheet();
    showReadToast(`Rated "${card.norsk}" · ${label}`, 'ok', 2200);
  }, exitDelayMs);
};

/* Reuses CardSwipeGesture from ScriptSwipe.html for identical swipe + unfold + hold-to-close */
const initReadStudyCardSwipe = () => {
  const cardEl = document.getElementById('read-study-card');
  const stampEl = document.getElementById('read-study-swipe-stamp');
  const stageEl = document.getElementById('read-card-stage');
  if (!cardEl || !stampEl || !stageEl) return;
  new CardSwipeGesture(cardEl, stampEl, stageEl, {
    canStart: () => isReadStudyOpen && !isReadStudyTransitioning && Boolean(activeReadStudyCard),
    isRevealed: () => isReadStudyRevealed,
    onReveal: () => revealReadStudyAnswer(),
    onRate: (score) => rateReadStudyCard(score),
    onHoldClose: () => closeReadStudySheet(),
    holdCloseMs: 480
  });
};

/* Saved Texts: Save locally, Revisit, Progress & Timestamps */
const buildReadDefaultTitle = (text, maxWords = READ_DEFAULT_TITLE_WORDS) => {
  const cleaned = String(text || '').replace(/\s+/g, ' ').trim();
  if (!cleaned) return 'Untitled text';
  const parts = cleaned.split(' ');
  if (parts.length <= maxWords) return cleaned;
  return `${parts.slice(0, maxWords).join(' ')}…`;
};

const formatReadShortDate = (ms) => {
  if (!ms) return '—';
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return '—';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleDateString(undefined, sameYear
    ? { month: 'short', day: 'numeric' }
    : { month: 'short', day: 'numeric', year: 'numeric' });
};

const formatReadRelativeTime = (ms) => {
  if (!ms) return 'Never';
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatReadShortDate(ms);
};

const updateReadSavedCountUI = () => {
  const badge = document.getElementById('read-saved-count-badge');
  if (badge) {
    const count = readSavedTexts.length;
    badge.innerText = String(count);
    badge.classList.toggle('hidden', count === 0);
  }
  const saveLabel = document.getElementById('read-save-btn-label');
  if (saveLabel) {
    saveLabel.innerText = activeSavedReadId ? 'Update' : 'Save';
  }
};

const upsertLocalSavedReadItem = (item) => {
  if (!item || !item.id) return;
  const idx = readSavedTexts.findIndex((x) => x.id === item.id);
  if (idx >= 0) {
    readSavedTexts[idx] = { ...readSavedTexts[idx], ...item };
  } else {
    readSavedTexts.unshift(item);
  }
  readSavedTexts.sort((a, b) => (b.lastVisitedAtMs - a.lastVisitedAtMs) || (b.createdAtMs - a.createdAtMs));
  updateReadSavedCountUI();
  renderSavedReadTexts();
};

const renderSavedReadTexts = () => {
  const listEl = document.getElementById('read-saved-list');
  const subEl = document.getElementById('read-saved-sheet-sub');
  if (!listEl) return;

  if (readSavedLoading && !readSavedLoaded) {
    if (subEl) subEl.innerText = 'Loading saved texts...';
    listEl.innerHTML = '<div class="read-saved-empty">Loading saved texts...</div>';
    return;
  }

  const count = readSavedTexts.length;
  if (subEl) {
    subEl.innerText = count === 0
      ? 'Swipe right or tap Save while reading to keep a text'
      : `${count} saved ${count === 1 ? 'text' : 'texts'} · Tap to revisit`;
  }

  if (count === 0) {
    listEl.innerHTML = '<div class="read-saved-empty">No saved texts yet.<br>Paste a paragraph, check words, then tap <strong>Save</strong> or swipe right.</div>';
    return;
  }

  listEl.innerHTML = readSavedTexts.map((item) => {
    const matched = Math.max(0, Number(item.matchedWords) || 0);
    const unique = Math.max(0, Number(item.uniqueWords) || 0);
    const pct = unique > 0 ? Math.min(100, Math.round((matched / unique) * 100)) : 0;
    const tierCls = pct >= 80 ? 'is-high' : (pct < 40 ? 'is-low' : '');
    const isActive = item.id === activeSavedReadId;
    const visitedLabel = formatReadRelativeTime(item.lastVisitedAtMs);
    const createdLabel = formatReadShortDate(item.createdAtMs);
    const safeId = escapeHtml(item.id);
    const safeTitle = escapeHtml(item.title || buildReadDefaultTitle(item.text));

    return `
      <div class="read-saved-card${isActive ? ' is-active' : ''}" role="button" tabindex="0"
           data-id="${safeId}" onclick="openSavedReadText(this.dataset.id)"
           onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openSavedReadText(this.dataset.id); }">
        <div class="read-saved-card-top">
          <div class="read-saved-card-title">${safeTitle}</div>
          <button type="button" class="read-saved-del-btn" title="Delete saved text" aria-label="Delete saved text"
                  data-id="${safeId}" onclick="deleteSavedReadText(this.dataset.id, event)">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <polyline points="3 6 5 6 21 6"></polyline>
              <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
              <path d="M10 11v6"></path>
              <path d="M14 11v6"></path>
            </svg>
          </button>
        </div>
        <div class="read-saved-progress">
          <div class="read-saved-progress-row">
            <span>${matched} / ${unique} unique words</span>
            <span class="read-saved-progress-pct ${tierCls}">${pct}%</span>
          </div>
          <div class="read-saved-progress-track">
            <div class="read-saved-progress-fill ${tierCls}" style="width: ${pct}%;"></div>
          </div>
        </div>
        <div class="read-saved-meta">
          <span>Visited ${escapeHtml(visitedLabel)}</span>
          <span>Created ${escapeHtml(createdLabel)}</span>
        </div>
      </div>
    `;
  }).join('');
};

const loadSavedReadTexts = (force = false) => {
  if (readSavedLoading) return;
  if (readSavedLoaded && !force) {
    updateReadSavedCountUI();
    renderSavedReadTexts();
    return;
  }
  readSavedLoading = true;
  renderSavedReadTexts();
  setSyncBadge('syncing', 'Loading texts...', 'read');

  AppApi.listSavedReadTexts()
    .then((items) => {
      readSavedLoading = false;
      readSavedLoaded = true;
      readSavedTexts = Array.isArray(items) ? items : [];
      setSyncBadge('saved', 'Synced', 'read');
      updateReadSavedCountUI();
      renderSavedReadTexts();
    })
    .catch((err) => {
      readSavedLoading = false;
      setSyncBadge('error', 'Load error', 'read');
      renderSavedReadTexts();
      showReadToast(err?.message || 'Failed to load saved texts.', 'err', 3000);
    });
};

const openReadSavedSheet = () => {
  hideReadToast();
  document.getElementById('read-reader-panel')?.classList.add('hidden');
  document.getElementById('read-home-panel')?.classList.remove('hidden');
  setReadHomePage('saved', { animate: false });
  loadSavedReadTexts(!readSavedLoaded);
};

const closeReadSavedSheet = () => {
  setReadHomePage('input', { animate: true });
};

const syncActiveSavedReadProgress = () => {
  if (!activeSavedReadId) return;
  const id = activeSavedReadId;
  const matchedWords = lastReadMatchedCount;
  const uniqueWords = readUniqueWords.length;
  const now = Date.now();

  upsertLocalSavedReadItem({
    id,
    lastVisitedAtMs: now,
    matchedWords,
    uniqueWords
  });

  setSyncBadge('syncing', 'Saving', 'read');
  AppApi.touchReadTextVisit({ id, matchedWords, uniqueWords })
    .then((res) => {
      setSyncBadge('saved', 'Saved', 'read');
      if (res && res.ok) {
        upsertLocalSavedReadItem({
          id: res.id,
          lastVisitedAtMs: res.lastVisitedAtMs,
          matchedWords: res.matchedWords,
          uniqueWords: res.uniqueWords
        });
      }
    })
    .catch(() => setSyncBadge('error', 'Save error', 'read'));
};

const openSavedReadText = (id) => {
  if (suppressReadHomeClick) return;
  const item = readSavedTexts.find((x) => x.id === id);
  if (!item || !item.text) return;

  hideReadToast();

  readRawText = item.text;
  readCardsByKey = {};
  readWordMap = {};
  readWordRatings.clear();
  activeSavedReadId = item.id;
  activeSavedReadTitle = item.title || buildReadDefaultTitle(item.text);
  lastReadMatchedCount = Number(item.matchedWords) || 0;
  updateReadSavedCountUI();

  const tokens = tokenizeParagraphToWords(item.text);
  const uniqueSet = new Set();
  for (const tok of tokens) {
    if (tok.type === 'word') uniqueSet.add(tok.norm);
  }
  readUniqueWords = Array.from(uniqueSet);

  readOriginPage = 'saved';
  document.getElementById('read-home-panel')?.classList.add('hidden');
  document.getElementById('read-reader-panel')?.classList.remove('hidden');

  renderReadParagraphTokens(tokens);
  fetchReadWordMatches();
};

const deleteSavedReadText = (id, event) => {
  if (event) event.stopPropagation();
  if (suppressReadHomeClick) return;
  const item = readSavedTexts.find((x) => x.id === id);
  const label = item?.title || 'this text';
  if (!window.confirm(`Delete "${label}" from saved texts?`)) return;

  readSavedTexts = readSavedTexts.filter((x) => x.id !== id);
  if (activeSavedReadId === id) {
    activeSavedReadId = null;
    activeSavedReadTitle = '';
  }
  updateReadSavedCountUI();
  renderSavedReadTexts();

  setSyncBadge('syncing', 'Deleting...', 'read');
  AppApi.deleteReadText(id)
    .then(() => {
      setSyncBadge('saved', 'Saved', 'read');
      showReadToast('Deleted saved text.', 'ok', 2000);
    })
    .catch((err) => {
      setSyncBadge('error', 'Delete error', 'read');
      showReadToast(err?.message || 'Failed to delete text.', 'err', 3000);
      loadSavedReadTexts(true);
    });
};

const saveReadParagraph = () => {
  if (!readRawText || !readRawText.trim()) {
    showReadToast('Nothing to save yet.', 'info', 2000);
    return;
  }
  const modal = document.getElementById('read-save-modal');
  const titleEl = document.getElementById('read-save-modal-title');
  const inputEl = document.getElementById('read-save-title-input');
  const previewEl = document.getElementById('read-save-default-preview');
  const progressEl = document.getElementById('read-save-progress-pill');
  const confirmBtn = document.getElementById('read-save-confirm-btn');
  if (!modal || !inputEl) return;

  const defaultTitle = buildReadDefaultTitle(readRawText);
  const uniqueCount = readUniqueWords.length;
  const pct = uniqueCount > 0 ? Math.min(100, Math.round((lastReadMatchedCount / uniqueCount) * 100)) : 0;

  if (titleEl) titleEl.innerText = activeSavedReadId ? 'Update Saved Text' : 'Save Text';
  if (confirmBtn) {
    confirmBtn.disabled = false;
    confirmBtn.innerText = activeSavedReadId ? 'Update' : 'Save';
  }
  if (progressEl) {
    progressEl.innerText = `${lastReadMatchedCount} / ${uniqueCount} (${pct}%)`;
  }
  if (previewEl) {
    previewEl.innerText = `Default: "${defaultTitle}"`;
  }
  inputEl.value = activeSavedReadId ? (activeSavedReadTitle || '') : '';
  modal.classList.remove('hidden');
  setTimeout(() => inputEl.focus(), 40);
};

const closeReadSaveModal = () => {
  document.getElementById('read-save-modal')?.classList.add('hidden');
};

const confirmSaveReadParagraph = () => {
  if (isSavingReadText || !readRawText || !readRawText.trim()) return;
  const inputEl = document.getElementById('read-save-title-input');
  const confirmBtn = document.getElementById('read-save-confirm-btn');
  const customTitle = (inputEl ? inputEl.value : '').replace(/\s+/g, ' ').trim();

  isSavingReadText = true;
  if (confirmBtn) {
    confirmBtn.disabled = true;
    confirmBtn.innerText = 'Saving...';
  }
  setSyncBadge('syncing', 'Saving', 'read');

  AppApi.saveReadText({
    id: activeSavedReadId || '',
    title: customTitle,
    text: readRawText,
    matchedWords: lastReadMatchedCount,
    uniqueWords: readUniqueWords.length
  })
    .then((res) => {
      isSavingReadText = false;
      setSyncBadge('saved', 'Saved', 'read');
      closeReadSaveModal();
      if (res && res.item) {
        activeSavedReadId = res.item.id;
        activeSavedReadTitle = res.item.title;
        readSavedLoaded = true;
        upsertLocalSavedReadItem(res.item);
        showReadToast(`Saved "${res.item.title}"`, 'ok', 2400);
      } else {
        showReadToast('Saved text.', 'ok', 2200);
      }
    })
    .catch((err) => {
      isSavingReadText = false;
      setSyncBadge('error', 'Save error', 'read');
      if (confirmBtn) {
        confirmBtn.disabled = false;
        confirmBtn.innerText = activeSavedReadId ? 'Update' : 'Save';
      }
      showReadToast(err?.message || 'Failed to save text.', 'err', 3200);
    });
};

const initReadReaderSwipe = () => {
  const surface = document.getElementById('read-paragraph-scroll');
  const stamp = document.getElementById('read-reader-stamp');
  if (!surface) return;

  const LOCK_SLOP = 18;
  const COMMIT_DIST = 76;
  const FLICK_VEL = 0.65;
  const FLICK_MIN_DIST = 36;

  let active = false;
  let dragging = false;
  let aborted = false;
  let pointerId = null;
  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let dx = 0;

  const clearVisuals = () => {
    surface.classList.remove('swipe-drop', 'swipe-save');
    if (stamp) {
      stamp.className = 'read-swipe-stamp';
      stamp.innerText = '';
    }
  };

  const snapBack = () => {
    clearVisuals();
    surface.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease';
    surface.style.transform = '';
    surface.style.opacity = '';
    surface.addEventListener('transitionend', () => {
      surface.style.transition = '';
    }, { once: true });
  };

  surface.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (isReadHoldSelecting) return;
    active = true;
    dragging = false;
    aborted = false;
    pointerId = e.pointerId;
    startX = e.clientX;
    startY = e.clientY;
    startTime = Date.now();
    dx = 0;
    surface.classList.add('is-swiping');
  });

  surface.addEventListener('pointermove', (e) => {
    if (!active || aborted || e.pointerId !== pointerId) return;
    if (isReadHoldSelecting) {
      aborted = true;
      active = false;
      dragging = false;
      clearVisuals();
      surface.classList.remove('is-swiping');
      surface.style.transition = '';
      surface.style.transform = '';
      surface.style.opacity = '';
      return;
    }
    const curDx = e.clientX - startX;
    const curDy = e.clientY - startY;
    const absX = Math.abs(curDx);
    const absY = Math.abs(curDy);

    if (!dragging) {
      if (Math.max(absX, absY) < LOCK_SLOP) return;
      if (absX <= absY * 1.25) {
        aborted = true;
        active = false;
        surface.classList.remove('is-swiping');
        return;
      }
      dragging = true;
      surface.style.transition = 'none';
      try { surface.setPointerCapture(e.pointerId); } catch (_) {}
    }

    dx = curDx;
    const rot = Math.max(-6, Math.min(6, dx * 0.03));
    surface.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0) rotate(${rot.toFixed(2)}deg)`;

    const isDrop = dx < -18;
    const isSave = dx > 18;
    surface.classList.toggle('swipe-drop', isDrop);
    surface.classList.toggle('swipe-save', isSave);
    if (stamp) {
      if (isDrop) {
        stamp.className = 'read-swipe-stamp is-visible is-drop';
        stamp.innerText = readOriginPage === 'saved' ? '← Saved' : '← Drop';
      } else if (isSave) {
        stamp.className = 'read-swipe-stamp is-visible is-save';
        stamp.innerText = 'Save →';
      } else {
        stamp.className = 'read-swipe-stamp';
        stamp.innerText = '';
      }
    }
  });

  const finish = (e, cancelled) => {
    if (!active || e.pointerId !== pointerId) return;
    const wasDragging = dragging;
    const finalDx = dx;
    const elapsed = Math.max(1, Date.now() - startTime);

    active = false;
    dragging = false;
    pointerId = null;
    surface.classList.remove('is-swiping');

    try {
      if (surface.hasPointerCapture(e.pointerId)) surface.releasePointerCapture(e.pointerId);
    } catch (_) {}

    if (!wasDragging) return;
    if (cancelled) {
      snapBack();
      return;
    }

    const absX = Math.abs(finalDx);
    const velocity = absX / elapsed;
    const shouldCommit = absX >= COMMIT_DIST || (velocity >= FLICK_VEL && absX >= FLICK_MIN_DIST);

    if (!shouldCommit) {
      snapBack();
      return;
    }

    if (finalDx < 0) {
      // Swipe left: drop paragraph & return to exact origin (Saved Texts or Input)
      surface.style.transition = 'transform 0.18s ease-out, opacity 0.18s ease-out';
      surface.style.transform = 'translate3d(-110%, 0, 0) rotate(-7deg)';
      surface.style.opacity = '0';
      setTimeout(() => {
        clearVisuals();
        surface.style.transition = '';
        surface.style.transform = '';
        surface.style.opacity = '';
        dropReadReader();
      }, 175);
    } else {
      // Swipe right: reserved for saving paragraph locally
      snapBack();
      saveReadParagraph();
    }
  };

  surface.addEventListener('pointerup', (e) => finish(e, false));
  surface.addEventListener('pointercancel', (e) => finish(e, true));
};

const initReadView = () => {
  const ta = document.getElementById('read-textarea');
  if (ta) {
    ta.addEventListener('paste', () => {
      readJustPasted = true;
    });
    // Prevent double-tapping an empty textarea from selecting the whole app on iOS/mobile
    const clearStraySelection = () => {
      if (ta.value) return;
      try {
        const sel = window.getSelection?.();
        if (sel && !sel.isCollapsed) sel.removeAllRanges();
      } catch (_) {}
    };
    ta.addEventListener('dblclick', (e) => {
      if (!ta.value) {
        e.preventDefault();
        clearStraySelection();
      }
    });
    document.addEventListener('selectionchange', () => {
      if (document.activeElement === ta && !ta.value) {
        clearStraySelection();
      }
    });
  }
  initReadHomeSwipe();
  initReadInputSwipe();
  initReadReaderSwipe();
  initReadStudyCardSwipe();
  initReadParagraphInteractions();
  onReadTextareaInput();
  setReadHomePage('input', { animate: false });
};
