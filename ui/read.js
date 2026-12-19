/* Paragraph Reader: Word-Level Tokenizer, Lookup, Tap-to-Study & Word Actions */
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

const READ_HOLD_DELAYS = new Map([['fast', 150], ['normal', 200], ['slow', 300]]);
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
    tokens.push({ type: 'word', text: word, norm: word.toLowerCase(), offset: m.index });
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
  selectedReadWordEl = el || null;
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
    showReadToast(`"${wordText}" is not in your deck · Hold for word actions`, 'info', 2600);
  }
};

const getReadSentence = (startOffset, endOffset) => {
  if (Intl.Segmenter) {
    const locale = readParagraphLanguage === 'english' ? 'en' : 'nb';
    const sentences = new Intl.Segmenter(locale, { granularity: 'sentence' }).segment(readRawText);
    const first = sentences.containing(startOffset);
    const last = sentences.containing(endOffset);
    return readRawText.slice(first.index, last.index + last.segment.length).trim();
  }
  const before = readRawText.slice(0, startOffset).split(/[.!?\n]/).pop();
  const after = readRawText.slice(endOffset).match(/^[^.!?\n]*[.!?]*/)[0];
  return (before + readRawText.slice(startOffset, endOffset) + after).trim();
};

const initReadWordMenu = (reader) => {
  const menu = document.getElementById('read-word-menu');
  const panel = menu.querySelector('.read-word-actions');
  let selection = null;
  let pressedInMenu = false;
  let closing = false;

  const close = () => {
    for (const word of selection?.words ?? []) word.classList.remove('is-holding');
    selection = null;
    closing = false;
    menu.close();
  };

  const dismiss = async (action, pointerDismissal = false) => {
    if (!selection || closing) return;
    closing = true;
    const source = selection;
    const { text, startOffset, endOffset } = source;
    const sentence = action === 'context' || action === 'speak' ? getReadSentence(startOffset, endOffset) : '';
    const speakSelection = action === 'speak-selection';
    if (speakSelection || action === 'speak') {
      showReadToast(speakSelection ? 'Reading selection…' : 'Reading sentence…', 'info', 1800);
      speakText(speakSelection ? text : sentence, null, readParagraphLanguage);
    }

    menu.classList.add('is-closing');
    await Promise.allSettled(panel.getAnimations().map(animation => animation.finished));
    if (selection !== source) return;
    close();
    // Closing a modal restores its previous focus, which WebKit may outline after a tap.
    if (pointerDismissal && reader.contains(document.activeElement)) {
      document.activeElement.blur();
    }
    if (action === 'add' || action === 'context') {
      openAddWordSheet({ word: text, sentence, language: readParagraphLanguage });
    }
  };

  menu.addEventListener('pointerdown', () => { pressedInMenu = true; });
  menu.addEventListener('click', (event) => {
    // A browser may retarget the click from the opening hold to this dialog.
    if (event.detail && !pressedInMenu) return;
    pressedInMenu = false;
    const button = event.target.closest('button[data-action]');
    if (button || event.target === menu) dismiss(button?.dataset.action, event.detail > 0);
  });
  menu.addEventListener('keydown', event => event.stopPropagation());
  menu.addEventListener('cancel', (event) => {
    event.preventDefault();
    dismiss();
  });

  const open = (words, x, y) => {
    if (menu.open) return;
    hideReadToast();
    const first = readTokens[Number(words[0].dataset.idx)];
    const last = readTokens[Number(words.at(-1).dataset.idx)];
    const text = readRawText.slice(first.offset, last.offset + last.text.length).replace(/\s+/g, ' ');
    selection = { words, text, startOffset: first.offset, endOffset: last.offset };
    for (const word of words) word.classList.add('is-holding');
    pressedInMenu = false;
    menu.setAttribute('aria-label', `Actions for ${text}`);
    menu.classList.remove('is-closing');
    menu.showModal();

    const gap = 8;
    const viewport = window.visualViewport;
    const left = viewport?.offsetLeft ?? 0;
    const top = viewport?.offsetTop ?? 0;
    const width = viewport?.width ?? menu.clientWidth;
    const height = viewport?.height ?? menu.clientHeight;
    panel.style.maxWidth = `${width - 2 * gap}px`;
    panel.style.maxHeight = `${height - 2 * gap}px`;
    const maxX = left + width - panel.offsetWidth - gap;
    const maxY = top + height - panel.offsetHeight - gap;
    panel.style.left = `${Math.max(left + gap, Math.min(x, maxX))}px`;
    const preferredY = y + gap <= maxY ? y + gap : y - gap - panel.offsetHeight;
    panel.style.top = `${Math.max(top + gap, Math.min(preferredY, maxY))}px`;
  };
  window.visualViewport?.addEventListener('resize', close);
  window.visualViewport?.addEventListener('scroll', close);
  window.addEventListener('resize', close);
  return { open, close };
};

const initReadParagraphInteractions = () => {
  const container = document.getElementById('read-paragraph');
  const scrollEl = document.getElementById('read-paragraph-scroll');
  const reader = document.getElementById('read-reader-panel');
  const menu = initReadWordMenu(reader);
  let press = null;
  let tappedWord = null;
  let lastPointerType = '';
  let holdTimer;

  const cancelPress = () => {
    clearTimeout(holdTimer);
    if (press) {
      for (const word of press.words) word.classList.remove('is-holding');
      container.classList.remove('is-selecting');
      if (container.hasPointerCapture(press.pointerId)) container.releasePointerCapture(press.pointerId);
    }
    press = null;
    tappedWord = null;
  };
  const reset = () => {
    cancelPress();
    menu.close();
  };
  const openMenu = (words, x, y) => {
    cancelPress();
    readPagination.cancelPendingDrag();
    menu.open(words, x, y);
  };

  const updateSelection = (target) => {
    if (!target || target === press.end) return;
    press.end = target;
    const backwards = Number(target.dataset.idx) < Number(press.word.dataset.idx);
    const words = [press.word];
    let node = press.word;
    while (node !== target && words.length < press.maxLength) {
      node = backwards ? node.previousElementSibling : node.nextElementSibling;
      if (node.matches('.read-word')) words.push(node);
    }
    if (backwards) words.reverse();
    for (const word of press.words) {
      if (!words.includes(word)) word.classList.remove('is-holding');
    }
    for (const word of words) word.classList.add('is-holding');
    press.words = words;
  };

  window.addEventListener('pointerdown', (event) => {
    if (press && press.pointerId !== event.pointerId) cancelPress();
  }, true);
  container.addEventListener('pointerdown', (event) => {
    cancelPress();
    lastPointerType = event.pointerType;
    if (!event.isPrimary || event.button !== 0 || readPagination.busy) return;
    const word = resolveReadWordElFromTarget(event.target, container);
    if (!word) return;
    const { clientX: x, clientY: y, pointerId } = event;
    press = { word, x, y, pointerId, words: [word], selecting: false };
    word.classList.add('is-holding');
    holdTimer = setTimeout(() => {
      press.selecting = true;
      press.maxLength = getActiveReadMaxPhraseLen();
      press.end = word;
      readPagination.cancelPendingDrag();
      container.classList.add('is-selecting');
      container.setPointerCapture(pointerId);
    }, getReadHoldDelay());
  });

  // Let quick swipes scroll normally, and keep a recognized hold in the reader.
  container.addEventListener('touchmove', (event) => {
    if (press?.selecting && event.cancelable) event.preventDefault();
  }, { passive: false });
  window.addEventListener('pointermove', (event) => {
    if (press?.pointerId !== event.pointerId) return;
    const { clientX: x, clientY: y } = event;
    if (press.selecting) {
      updateSelection(resolveReadWordElFromTarget(document.elementFromPoint(x, y), container));
    } else if (Math.hypot(x - press.x, y - press.y) > READ_MOVE_SLOP_PX) {
      cancelPress();
    }
  });
  window.addEventListener('pointerup', (event) => {
    if (press?.pointerId !== event.pointerId) return;
    if (press.selecting) {
      const { clientX: x, clientY: y } = event;
      const target = document.elementFromPoint(x, y);
      if (!scrollEl.contains(target)) {
        cancelPress();
        return;
      }
      updateSelection(resolveReadWordElFromTarget(target, container));
      openMenu(press.words, x, y);
      return;
    }
    const { word } = press;
    cancelPress();
    tappedWord = word;
  });
  const cancelPointer = (event) => {
    if (press?.pointerId === event.pointerId) cancelPress();
  };
  window.addEventListener('pointercancel', cancelPointer);
  container.addEventListener('lostpointercapture', (event) => {
    if (event.target === container) cancelPointer(event);
  });
  window.addEventListener('blur', cancelPress);
  window.addEventListener('resize', cancelPress);
  window.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !press?.selecting) return;
    event.preventDefault();
    event.stopPropagation();
    cancelPress();
  }, true);
  scrollEl.addEventListener('scroll', cancelPress);
  scrollEl.addEventListener('readpagechange', reset);
  scrollEl.addEventListener('selectstart', event => event.preventDefault());
  scrollEl.addEventListener('mousedown', (event) => {
    if (event.button === 0 && !resolveReadWordElFromTarget(event.target, container)) {
      event.preventDefault();
    }
  });
  reader.addEventListener('readclose', reset);

  container.addEventListener('click', (event) => {
    const word = resolveReadWordElFromTarget(event.target, container);
    if (word && (!event.detail || tappedWord === word)) handleReadWordTap(word);
    tappedWord = null;
  });
  container.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    const word = resolveReadWordElFromTarget(event.target, container);
    const pointerType = event.pointerType || lastPointerType;
    if (word && event.button === 2 && pointerType !== 'touch' && !press?.selecting && !readPagination.busy) {
      openMenu([word], event.clientX, event.clientY);
    }
  });
  container.addEventListener('keydown', (event) => {
    if (press || isReadStudyOpen || isReadMatchPickerOpen || isAddSheetOpen) return;
    const word = resolveReadWordElFromTarget(event.target, container);
    if (!word || event.repeat) return;
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault();
      const { left, bottom } = word.getBoundingClientRect();
      openMenu([word], left, bottom);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      handleReadWordTap(word);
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
  readParagraphLanguage = 'norsk';
  readTokens = tokenizeParagraphToWords(item.text);
  readUniqueWords = getReadWords(readTokens);
  readCardsByKey = {};
  readWordMap = {};
  readWordRatings.clear();
  activeSavedReadId = item.id;
  lastReadMatchedCount = Number(item.matchedWords) || 0;
  const title = document.getElementById('read-reader-title');
  title.textContent = item.title || buildReadDefaultTitle(item.text);
  const paragraph = document.getElementById('read-paragraph');
  paragraph.dataset.font = document.getElementById('read-font').value;
  paragraph.dataset.fontSize = document.getElementById('read-font-size').value;
  setReadPanel(true);
  renderReadParagraphTokens(readTokens);
  readPagination.open(document.getElementById('read-layout').value === 'paginated');
  title.focus({ preventScroll: true });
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
    get busy() { return Boolean(motion || drag?.locked); },
    cancelPendingDrag() { if (!drag?.locked) drag = null; },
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
