/* Paragraph Reader: Word-Level Tokenizer, Lookup, Tap-to-Study & Long-Press-to-Add */
let readRawText = '';
let readTokens = [];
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
let lastReadMatchedCount = 0;
let readPagination;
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
      if (Object.keys(readWordChoices).length > 0 && Object.keys(readWordMap).length > 0) {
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

const READ_HOLD_DELAYS = new Map([['fast', 260], ['normal', 330], ['slow', 500]]);
const getReadHoldDelay = () => READ_HOLD_DELAYS.get(document.getElementById('read-hold-speed')?.value)
  ?? READ_HOLD_DELAYS.get('normal');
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
  1: 'Again',
  2: 'Hard',
  3: 'Good',
  4: 'Easy'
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

const getReadWords = (tokens) => [...new Set(tokens.filter((token) => token.type === 'word').map((token) => token.norm))];

// Keep original token indexes so saved vocabulary choices survive changes of layout.
function* findReadMatches(tokens, wordMap, maxLen) {
  for (let index = 0; index < tokens.length; index++) {
    if (tokens[index].type !== 'word') continue;
    let norm = tokens[index].norm;
    let match;
    for (let length = 1; length <= maxLen; length++) {
      const entries = wordMap[norm];
      if (Array.isArray(entries) && entries.length) match = { index, length, norm, entries };
      const separator = tokens[index + length * 2 - 1];
      const nextWord = tokens[index + length * 2];
      if (nextWord?.type !== 'word' || separator?.type !== 'sep' || !/^[ \t]+$/.test(separator.text)) break;
      norm += ' ' + nextWord.norm;
    }
    if (match) {
      yield match;
      index += (match.length - 1) * 2;
    }
  }
}

const clearReadWordPhraseMeta = (el) => {
  el.removeAttribute('data-phrase-norm');
  el.removeAttribute('data-phrase-text');
  el.removeAttribute('data-phrase-start-idx');
  el.removeAttribute('data-phrase-len');
  el.classList.remove('is-phrase-start', 'is-phrase-mid', 'is-phrase-end');
};

const getReadCardRating = (cardKey) => {
  const score = readWordRatings.get(cardKey) ?? Number(readCardsByKey[cardKey]?.lastScore);
  return Object.hasOwn(READ_RATING_LABELS, score) ? score : 0;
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
  return resolvedCardKey ? getReadCardRating(resolvedCardKey) : 0;
};

const setReadHighlight = (el, matched, score) => {
  el.classList.toggle('is-matched', matched && !score);
  for (let rating = 1; rating <= 4; rating++) {
    el.classList.toggle(`is-rated-${rating}`, score === rating);
  }
  if (!el.classList.contains('read-word')) return;
  if (score) {
    const description = `Last rating · ${READ_RATING_LABELS[score]}`;
    el.title = description;
    el.setAttribute('aria-label', `${el.dataset.word} · ${description}`);
  } else {
    el.removeAttribute('title');
    el.removeAttribute('aria-label');
  }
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
  const matches = new Map(Array.from(
    findReadMatches(readTokens, readWordMap, getActiveReadMaxPhraseLen()),
    (match) => [match.index, match]
  ));

  let i = 0;
  while (i < wordEls.length) {
    const { length: matchedLen = 0, norm: matchedNorm, entries: matchedEntries } =
      matches.get(Number(wordEls[i].dataset.idx)) ?? {};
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
        setReadHighlight(el, true, ratedScore);
      }
      let sepCur = spanEls[0].nextSibling;
      const lastSpanEl = spanEls[spanEls.length - 1];
      while (sepCur && sepCur !== lastSpanEl) {
        if (sepCur.classList?.contains('read-sep')) {
          sepCur.classList.add('is-phrase-sep');
          setReadHighlight(sepCur, true, ratedScore);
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
      setReadHighlight(el, isMatched, ratedScore);
      if (isMatched) matchedUnique.add(matchedNorm);
      i += 1;
    }
  }

  lastReadMatchedCount = matchedUnique.size;
  readPagination.refresh();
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

/** Refresh the paragraph after a new word is saved. */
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
  let activeTouchId = null;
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
    if (activeWordEl && activeTouchId === null && e.changedTouches.length === 1) {
      activeTouchId = e.changedTouches[0].identifier;
    }
    if (wordEl === lastTappedWordEl && (Date.now() - lastTapTime <= TAP_THEN_HOLD_WINDOW_MS)) {
      e.preventDefault();
    }
  }, { passive: false });

  container.addEventListener('touchmove', (e) => {
    if (longPressFired || isReadHoldSelecting) {
      e.preventDefault();
      const touch = Array.from(e.changedTouches).find((item) => item.identifier === activeTouchId);
      if (touch && isReadHoldSelecting) updateHoldTarget(touch.clientX, touch.clientY);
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
    activeTouchId = null;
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

  const updateHoldTarget = (x, y) => {
    const hit = document.elementFromPoint(x, y);
    const hitWord = hit?.closest?.('.read-word');
    if (hitWord && container.contains(hitWord) && hitWord !== holdCurrentWordEl) {
      holdCurrentWordEl = hitWord;
      updateHoldSelection(holdAnchorWordEl, holdCurrentWordEl);
    }
  };

  container.addEventListener('pointerdown', (e) => {
    if (readPagination.busy || !e.isPrimary) return;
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
    }, getReadHoldDelay());
  });

  container.addEventListener('pointermove', (e) => {
    if (!activeWordEl || e.pointerId !== activePointerId) return;
    if (isReadHoldSelecting) {
      e.preventDefault();
      updateHoldTarget(e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.hypot(dx, dy) > READ_MOVE_SLOP_PX) {
      moved = true;
      clearHold();
    }
  });

  const finishWordGesture = () => {
    if (!activeWordEl) return;
    if (isReadHoldSelecting) {
      finishHoldSelection();
      return;
    }
    const target = activeWordEl;
    const shouldTap = !moved && !longPressFired;
    resetGesture();
    if (shouldTap) {
      // Show the selection while the timer distinguishes single and multiple taps.
      setSelectedReadWordEl(target);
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
  };

  container.addEventListener('pointerup', (e) => {
    if (!activeWordEl || e.pointerId !== activePointerId || activeTouchId !== null) return;
    finishWordGesture();
  });

  container.addEventListener('pointercancel', (e) => {
    if (e.pointerId !== activePointerId) return;
    if (activeTouchId !== null && isReadHoldSelecting) return;
    clearHoldSelection();
    resetGesture();
  });

  window.addEventListener('pointerup', (e) => {
    if (activeWordEl && e.pointerId === activePointerId && activeTouchId === null) {
      if (isReadHoldSelecting) {
        finishHoldSelection();
      } else {
        resetGesture();
      }
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (activeWordEl && e.pointerId === activePointerId) {
      if (activeTouchId !== null && isReadHoldSelecting) return;
      clearHoldSelection();
      resetGesture();
    }
  });

  window.addEventListener('touchend', (e) => {
    if (activeTouchId === null) return;
    const touch = Array.from(e.changedTouches).find((item) => item.identifier === activeTouchId);
    if (!touch) return;
    if (isReadHoldSelecting) updateHoldTarget(touch.clientX, touch.clientY);
    finishWordGesture();
  });

  window.addEventListener('touchcancel', (e) => {
    if (activeTouchId === null || !Array.from(e.changedTouches).some((item) => item.identifier === activeTouchId)) return;
    clearHoldSelection();
    resetGesture();
  });

  const cancelWordGesture = () => {
    clearTapTimer();
    clearHoldSelection();
    resetGesture();
    lastTappedWordEl = null;
    lastTapTime = 0;
    tapCount = 0;
  };
  scrollEl.addEventListener('readpagechange', cancelWordGesture);
  document.getElementById('read-reader-panel').addEventListener('readclose', cancelWordGesture);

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
    const ratedScore = getReadCardRating(entry.key);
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
    applyReadMatchHighlights();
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
  card.avgScore = Math.round((card.lastScore ? card.avgScore * 0.65 + score * 0.35 : score) * 10) / 10;
  card.lastScore = score;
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
    getHoldCloseMs: () => getReadHoldDelay() + 100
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

const upsertLocalSavedReadItem = (item, animate = false) => {
  const index = readSavedTexts.findIndex((text) => text.id === item.id);
  if (index === -1) readSavedTexts.push(item);
  else readSavedTexts[index] = { ...readSavedTexts[index], ...item };
  readSavedTexts.sort((a, b) => b.lastVisitedAtMs - a.lastVisitedAtMs || b.createdAtMs - a.createdAtMs);
  renderSavedReadTexts(animate ? item.id : null);
};

const readSavedAction = (id, action) =>
  Array.from(document.querySelectorAll('#read-saved-list button[data-action]'))
    .find((button) => button.dataset.id === id && button.dataset.action === action);

const renderSavedReadTexts = (changedId) => {
  const list = document.getElementById('read-saved-list');
  const count = document.getElementById('read-saved-count');
  const focused = list.contains(document.activeElement) ? document.activeElement.dataset : null;

  count.textContent = readSavedLoaded ? `${readSavedTexts.length} ${readSavedTexts.length === 1 ? 'text' : 'texts'}` : '';
  if (!readSavedTexts.length) {
    const message = readSavedLoading ? 'Loading saved texts…'
      : readSavedLoaded ? 'No texts yet.' : 'Texts couldn’t be loaded.';
    list.innerHTML = `<div class="read-saved-empty">
      ${message}
      ${readSavedLoaded ? '<span>Tap Add to save something to read.</span>' : ''}
    </div>`;
    return;
  }

  list.innerHTML = readSavedTexts.map((item) => {
    const matched = Math.max(0, Number(item.matchedWords) || 0);
    const unique = Math.max(0, Number(item.uniqueWords) || 0);
    const pct = unique > 0 ? Math.min(100, Math.round((matched / unique) * 100)) : 0;
    const id = escapeHtml(item.id);
    const title = escapeHtml(item.title || buildReadDefaultTitle(item.text));

    return `
      <article class="read-saved-card${item.id === changedId ? ' is-updated' : ''}">
        <div class="read-saved-card-header">
          <button type="button" class="read-saved-open" data-action="open" data-id="${id}" aria-label="Read ${title}">${title}</button>
          <div class="read-saved-actions">
            <button type="button" class="btn-read-chip" data-action="edit" data-id="${id}" title="Edit saved text" aria-label="Edit ${title}">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"></path>
              </svg>
            </button>
            <button type="button" class="btn-read-chip read-saved-del-btn" data-action="delete" data-id="${id}" title="Delete saved text" aria-label="Delete ${title}">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M3 6h18M9 6V3h6v3M5 6l1 14h12l1-14M10 10v6m4-6v6"></path>
              </svg>
            </button>
          </div>
        </div>
        <div class="read-saved-progress">
          <div class="read-saved-progress-row">
            <span>${matched} of ${unique} unique words matched</span>
            <span class="read-saved-progress-pct">${pct}%</span>
          </div>
          <div class="read-saved-progress-track" aria-hidden="true">
            <div class="read-saved-progress-fill" style="width: ${pct}%"></div>
          </div>
        </div>
        <div class="read-saved-meta">
          <span>Visited ${escapeHtml(formatReadRelativeTime(item.lastVisitedAtMs))}</span>
          <span>Created ${escapeHtml(formatReadShortDate(item.createdAtMs))}</span>
        </div>
      </article>`;
  }).join('');
  if (focused) {
    (readSavedAction(focused.id, focused.action) ?? document.getElementById('read-add-btn')).focus({ preventScroll: true });
  }
};

const loadSavedReadTexts = async (force = false) => {
  if (readSavedLoading || (readSavedLoaded && !force)) return;
  readSavedLoading = true;
  renderSavedReadTexts();
  setSyncBadge('syncing', 'Loading texts…', 'read');
  try {
    readSavedTexts = await AppApi.listSavedReadTexts();
    readSavedLoaded = true;
    setSyncBadge('saved', 'Synced', 'read');
  } catch (error) {
    setSyncBadge('error', 'Load error', 'read');
    showReadToast(error?.message || 'Failed to load saved texts.', 'err');
  } finally {
    readSavedLoading = false;
    renderSavedReadTexts();
  }
};

const syncActiveSavedReadProgress = async () => {
  const id = activeSavedReadId;
  const text = readRawText;
  if (!id) return;
  try {
    const result = await AppApi.touchReadTextVisit({
      id, text, matchedWords: lastReadMatchedCount, uniqueWords: readUniqueWords.length
    });
    if (result.ok && readSavedTexts.some((item) => item.id === id && item.text === text)) {
      upsertLocalSavedReadItem(result);
    }
  } catch {
    setSyncBadge('error', 'Save error', 'read');
  }
};

const setReadPanel = (readerOpen) => {
  const home = document.getElementById('read-home-panel');
  const reader = document.getElementById('read-reader-panel');
  home.inert = readerOpen;
  reader.inert = !readerOpen;
  home.classList.toggle('is-visible', !readerOpen);
  reader.classList.toggle('is-visible', readerOpen);
};

const openSavedReadText = (item) => {
  if (activeSavedReadId) return;
  hideReadToast();
  readRawText = item.text;
  readTokens = tokenizeParagraphToWords(item.text);
  readUniqueWords = getReadWords(readTokens);
  readCardsByKey = {};
  readWordMap = {};
  readWordRatings.clear();
  activeSavedReadId = item.id;
  lastReadMatchedCount = Number(item.matchedWords) || 0;
  document.getElementById('read-reader-title').textContent = item.title || buildReadDefaultTitle(item.text);
  const paragraph = document.getElementById('read-paragraph');
  paragraph.dataset.font = document.getElementById('read-font').value;
  paragraph.dataset.fontSize = document.getElementById('read-font-size').value;
  setReadPanel(true);
  renderReadParagraphTokens(readTokens);
  readPagination.open(document.getElementById('read-layout').value === 'paginated');
  document.getElementById('read-close-btn').focus({ preventScroll: true });
  fetchReadWordMatches();
};

const closeReadReader = (restoreFocus = true) => {
  const id = activeSavedReadId;
  if (!id) return;
  closeReadMatchPicker();
  if (isReadStudyOpen) closeReadStudySheet();
  activeSavedReadId = null;
  readRawText = '';
  readTokens = [];
  readUniqueWords = [];
  readLookupSeq++;
  readWordChoicesLoadSeq++;
  hideReadToast();
  document.getElementById('read-reader-panel').dispatchEvent(new Event('readclose'));
  readPagination.stop();
  setReadPanel(false);
  if (restoreFocus) {
    (readSavedAction(id, 'open') ?? document.getElementById('read-add-btn')).focus({ preventScroll: true });
  }
};

const deleteSavedReadText = async (item) => {
  const title = item.title || buildReadDefaultTitle(item.text);
  if (!window.confirm(`Delete "${title}" from saved texts?`)) return;
  setSyncBadge('syncing', 'Deleting…', 'read');
  try {
    await AppApi.deleteReadText(item.id);
    readSavedTexts = readSavedTexts.filter((text) => text.id !== item.id);
    renderSavedReadTexts();
    setSyncBadge('saved', 'Saved', 'read');
    showReadToast('Deleted saved text.', 'ok');
  } catch (error) {
    setSyncBadge('error', 'Delete error', 'read');
    showReadToast(error?.message || 'Failed to delete text.', 'err');
  }
};

const initReadEditor = () => {
  const dialog = document.getElementById('read-editor');
  const form = dialog;
  const body = document.getElementById('read-editor-body');
  const title = document.getElementById('read-editor-title');
  const text = document.getElementById('read-editor-text');
  const errorMessage = document.getElementById('read-editor-error');
  const cancel = document.getElementById('read-editor-cancel');
  const save = document.getElementById('read-editor-save');
  let item;
  let closing = false;

  const setError = (message) => {
    errorMessage.textContent = message;
    errorMessage.classList.toggle('hidden', !message);
  };
  const open = (savedText) => {
    if (!dialog.classList.contains('hidden')) return;
    hideReadToast();
    item = savedText;
    form.reset();
    setError('');
    title.value = item?.title ?? '';
    text.value = item?.text ?? '';
    dialog.setAttribute('aria-label', item ? 'Edit text' : 'Add text');
    document.getElementById('read-editor-heading').textContent = item ? 'Edit Text' : 'Add Text';
    dialog.classList.remove('hidden');
    isReadEditorOpen = true;
    syncSheetOpenBodyClass();
    body.scrollTop = 0;
    text.scrollTop = 0;
  };
  const close = (restoreFocus) => {
    if (closing) return;
    closing = true;
    dialog.classList.add('hidden');
    isReadEditorOpen = false;
    syncSheetOpenBodyClass();
    closing = false;
    restoreFocus?.();
  };
  const dismiss = (event) => {
    event.preventDefault();
    if (!save.disabled && !closing) close();
  };

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') { event.stopPropagation(); dismiss(event); }
  });
  cancel.addEventListener('click', dismiss);
  document.getElementById('read-editor-close').addEventListener('click', dismiss);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (save.disabled || closing) return;
    const content = text.value;
    if (!content.trim()) {
      setError('Enter some text to save.');
      text.focus();
      return;
    }

    const name = title.value;
    const id = item?.id;
    setError('');
    save.disabled = cancel.disabled = title.readOnly = text.readOnly = true;
    save.textContent = 'Saving…';
    setSyncBadge('syncing', 'Saving', 'read');
    try {
      const tokens = tokenizeParagraphToWords(content);
      let matchedWords = 0;
      if (id) {
        const maxLen = getActiveReadMaxPhraseLen();
        const { wordMap } = await AppApi.lookupParagraphWords(content, maxLen);
        matchedWords = new Set(Array.from(findReadMatches(tokens, wordMap, maxLen), (match) => match.norm)).size;
      }
      const result = await AppApi.saveReadText({
        id, title: name, text: content, matchedWords, uniqueWords: getReadWords(tokens).length
      });
      if (!readSavedLoaded) await loadSavedReadTexts();
      close(() => {
        upsertLocalSavedReadItem(result.item, Boolean(id));
        if (!id) {
          openSavedReadText(result.item);
          return;
        }
        readSavedAction(id, 'edit')?.focus();
        showReadToast('Text updated.', 'ok');
      });
      setSyncBadge('saved', 'Saved', 'read');
    } catch (error) {
      setSyncBadge('error', 'Save error', 'read');
      setError(error?.message || 'Failed to save text.');
      errorMessage.scrollIntoView({ block: 'nearest' });
    } finally {
      save.disabled = cancel.disabled = title.readOnly = text.readOnly = false;
      save.textContent = 'Save';
    }
  });
  return open;
};

// CSS columns paginate the original word stream, including phrases that span a page break.
const initReadPagination = () => {
  const surface = document.getElementById('read-paragraph-scroll');
  const viewport = document.getElementById('read-page-viewport');
  const paragraph = document.getElementById('read-paragraph');
  const controls = document.getElementById('read-pagination');
  const previous = document.getElementById('read-prev-page');
  const next = document.getElementById('read-next-page');
  const status = document.getElementById('read-page-count');
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let enabled = false;
  let width = 0;
  let height = 0;
  let stride = 0;
  let page = 0;
  let pageCount = 1;
  let motion;
  let drag;
  let frame = 0;

  const pageTransform = (index, delta = 0) => `translate3d(${-index * stride + delta}px, 0, 0)`;
  const updatePage = () => {
    paragraph.style.transform = pageTransform(page);
    const label = `Page ${page + 1} of ${pageCount}`;
    if (label !== status.textContent) status.textContent = label;
    previous.setAttribute('aria-disabled', String(page === 0));
    next.setAttribute('aria-disabled', String(page === pageCount - 1));
  };
  const stopMotion = () => {
    motion?.cancel();
    motion = null;
  };
  const refresh = () => {
    if (!enabled || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const nextWidth = viewport.clientWidth;
      const nextHeight = viewport.clientHeight;
      if (!nextWidth || !nextHeight) return;
      if (width !== nextWidth || height !== nextHeight) {
        const oldProgress = pageCount > 1 ? page / (pageCount - 1) : 0;
        width = nextWidth;
        height = nextHeight;
        const gap = parseFloat(getComputedStyle(paragraph).columnGap);
        stride = width + gap;
        paragraph.style.setProperty('--read-page-width', `${width}px`);
        paragraph.style.setProperty('--read-page-height', `${height}px`);
        pageCount = Math.max(1, 1 + Math.round((paragraph.scrollWidth - width) / stride));
        page = Math.round(oldProgress * (pageCount - 1));
        drag = null;
        stopMotion();
      } else {
        const count = Math.max(1, 1 + Math.round((paragraph.scrollWidth - width) / stride));
        if (count === pageCount) return;
        pageCount = count;
        page = Math.min(page, pageCount - 1);
        drag = null;
        stopMotion();
      }
      updatePage();
    });
  };
  const goToPage = (index, delta = 0) => {
    if (!enabled || !stride || motion) return;
    const target = Math.min(Math.max(index, 0), pageCount - 1);
    if (target !== page || delta) {
      surface.dispatchEvent(new Event('readpagechange'));
      setSelectedReadWordEl(null);
    }
    const start = pageTransform(page, delta);
    page = target;
    updatePage();
    const end = pageTransform(page);
    if (reducedMotion.matches || start === end) return;
    const animation = paragraph.animate([{ transform: start }, { transform: end }], {
      duration: 220, easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
    });
    motion = animation;
    animation.finished.catch(() => {}).finally(() => {
      if (motion === animation) motion = null;
    });
  };
  const stop = () => {
    enabled = false;
    cancelAnimationFrame(frame);
    frame = 0;
    drag = null;
    stopMotion();
  };

  new ResizeObserver(refresh).observe(viewport);
  previous.addEventListener('click', () => { if (!drag) goToPage(page - 1); });
  next.addEventListener('click', () => { if (!drag) goToPage(page + 1); });
  surface.addEventListener('keydown', (event) => {
    if (!enabled || !['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    if (!drag) goToPage(page + (event.key === 'ArrowLeft' ? -1 : 1));
  });
  paragraph.addEventListener('focusin', (event) => {
    // Tabbing through vocabulary can move focus to a word on a different page.
    if (!enabled || !stride || drag || !event.target.matches('.read-word')) return;
    const origin = paragraph.getBoundingClientRect().left;
    const target = Math.floor((event.target.getBoundingClientRect().left - origin + 2) / stride);
    if (target !== page && target >= 0 && target < pageCount) {
      stopMotion();
      page = target;
      updatePage();
    }
  });

  surface.addEventListener('pointerdown', (event) => {
    if (!enabled || !stride || motion || drag || !event.isPrimary || event.button !== 0) return;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp, dx: 0, offset: 0, locked: false };
  });
  surface.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (isReadHoldSelecting) {
      drag = null;
      return;
    }
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.locked) {
      if (Math.hypot(dx, dy) <= READ_MOVE_SLOP_PX) return;
      if (Math.abs(dx) <= Math.abs(dy) * 1.25) {
        drag = null;
        return;
      }
      drag.locked = true;
      surface.dispatchEvent(new Event('readpagechange'));
      surface.setPointerCapture(event.pointerId);
    }
    drag.dx = dx;
    const atEdge = dx > 0 ? page === 0 : page === pageCount - 1;
    drag.offset = Math.max(-stride, Math.min(stride, dx * (atEdge ? 0.22 : 1)));
    paragraph.style.transform = pageTransform(page, drag.offset);
  });
  const finish = (event) => {
    if (drag?.id !== event.pointerId) return;
    const { locked, dx, offset, time } = drag;
    drag = null;
    if (!locked) return;
    const distance = Math.abs(dx);
    const speed = distance / Math.max(1, event.timeStamp - time);
    const turn = event.type === 'pointerup' && (distance >= Math.min(80, width * 0.25) || (distance >= 32 && speed > 0.6));
    goToPage(page - (turn ? Math.sign(dx) : 0), offset);
  };
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
  surface.addEventListener('lostpointercapture', (event) => {
    if (event.target === surface) finish(event);
  });

  return {
    get busy() { return Boolean(motion); },
    open(paginated) {
      enabled = paginated;
      width = height = stride = page = 0;
      pageCount = 1;
      paragraph.style.transform = '';
      surface.classList.toggle('is-paginated', enabled);
      controls.classList.toggle('hidden', !enabled);
      refresh();
    },
    refresh,
    stop
  };
};

const initReadView = () => {
  readPagination = initReadPagination();
  initReadStudyCardSwipe();
  initReadParagraphInteractions();
  const openEditor = initReadEditor();
  document.getElementById('read-add-btn').addEventListener('click', () => openEditor());
  document.getElementById('read-close-btn').addEventListener('click', () => closeReadReader());
  document.getElementById('read-saved-list').addEventListener('click', (event) => {
    const action = event.target.closest('button[data-action]');
    const item = action && readSavedTexts.find((entry) => entry.id === action.dataset.id);
    if (!item) return;
    if (action.dataset.action === 'open') openSavedReadText(item);
    if (action.dataset.action === 'edit') openEditor(item);
    if (action.dataset.action === 'delete') deleteSavedReadText(item);
  });
};
