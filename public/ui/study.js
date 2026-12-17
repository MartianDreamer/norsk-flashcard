/* Auto-Reveal Countdown Timer (shared helper) */
const studyRevealTimer = createRevealTimer({
  pillId: 'reveal-countdown',
  textId: 'reveal-countdown-text',
  barId: 'reveal-countdown-bar',
  fillId: 'reveal-countdown-fill',
  canRun: () => {
    const appEl = document.getElementById('app');
    return Boolean(
      currentTab === 'study' && !isRevealed && !isTransitioning &&
      deck[currentIndex] && appEl && !appEl.classList.contains('hidden')
    );
  },
  onTimeout: () => revealAnswer()
});

const clearRevealTimer = () => studyRevealTimer.clear();
const startRevealTimer = () => studyRevealTimer.start();

/* Per-Word Speech Rate Controls (shared helper) */
const studyWordRate = createWordRateController({
  prefix: 'word-rate',
  getCard: () => deck[currentIndex]
});

const syncWordRateUI = (card) => studyWordRate.sync(card);
const toggleWordRateDrawer = (forceOpen) => studyWordRate.toggleDrawer(forceOpen);
const setWordRatePreset = (rate) => studyWordRate.setRate(rate);
const stepWordRate = (delta) => studyWordRate.step(delta);
const resetWordRate = () => studyWordRate.reset();

/* Queue Sync & Deck Loading */
/** Tabs whose ratings are in the review queue (Study and/or Read). */
const pendingQueueTabs = new Set();
const queueTabs = () => (pendingQueueTabs.size ? [...pendingQueueTabs] : ['study']);

const updateSyncUI = () => {
  if (isSyncing || pendingQueue.length > 0) {
    queueTabs().forEach((t) => setSyncBadge('syncing', `Syncing (${pendingQueue.length})`, t));
  } else {
    queueTabs().forEach((t) => setSyncBadge('saved', 'Saved', t));
    pendingQueueTabs.clear();
  }
};

let sessionPrefetchRequested = false;
let pendingPrefetchLimit = null;

/** Sends pending ratings to IndexedDB in one batch and runs callbacks once the queue is empty. */
const flushQueue = (cb, prefetchLimit) => {
  if (cb) flushCallbacks.push(cb);
  if (prefetchLimit) {
    pendingPrefetchLimit = Math.max(pendingPrefetchLimit || 0, Number(prefetchLimit) || 0);
  }
  if (isSyncing) return;
  if (pendingQueue.length === 0) {
    while (flushCallbacks.length > 0) {
      const doneFn = flushCallbacks.shift();
      try { doneFn(); } catch (_) {}
    }
    return;
  }

  isSyncing = true;
  const batch = pendingQueue.splice(0, pendingQueue.length);
  const reqPrefetchLimit = pendingPrefetchLimit;
  pendingPrefetchLimit = null;
  updateSyncUI();
  AppApi.logFlashcardBatch(batch, reqPrefetchLimit || null)
    .then((res) => {
      isSyncing = false;
      invalidateWordsCache();
      for (const card of res?.reviewedCards || []) {
        const key = `${card.sheet}:${card.row}`;
        if (readCardsByKey[key] && !pendingQueue.some(item => `${item.sheet}:${item.row}` === key)) {
          Object.assign(readCardsByKey[key], card);
          if (isReadStudyOpen && activeReadStudyCard === readCardsByKey[key]) {
            const stats = document.getElementById('read-study-stats');
            if (stats) stats.innerText = `Avg score: ${card.avgScore} · Last visit: ${card.daysSinceVisit}d ago`;
          }
        }
      }
      if (Array.isArray(res?.nextCards)) {
        const limit = Number(document.getElementById('card-limit').value) || 10;
        const remainingKeys = new Set(
          deck.slice(currentIndex).map((c) => `${c.sheet}:${c.row}`)
        );
        const filtered = res.nextCards.filter((c) => !remainingKeys.has(`${c.sheet}:${c.row}`));
        setPrefetchedNextDeck((filtered.length > 0 ? filtered : res.nextCards).slice(0, limit));
      }
      updateSyncUI();
      flushQueue();
      refreshAchievements();
    })
    .catch(() => {
      pendingQueue.unshift(...batch);
      if (reqPrefetchLimit) {
        pendingPrefetchLimit = Math.max(pendingPrefetchLimit || 0, reqPrefetchLimit);
      }
      isSyncing = false;
      queueTabs().forEach((t) => setSyncBadge('error', 'Retry pending', t));
      setTimeout(() => flushQueue(), 2000);
    });
};

let hasStartedStudySession = false;

const showLoadingSkeleton = () => {
  isRevealed = false;
  document.getElementById('loading').classList.remove('hidden');
  document.getElementById('study-start')?.classList.add('hidden');
  document.getElementById('app').classList.add('hidden');
  document.getElementById('done').classList.add('hidden');
  syncBottomDock();
};

const setDoneCardReady = (isReady) => {
  const doneEl = document.getElementById('done');
  if (!doneEl) return;
  doneEl.classList.toggle('start-card', isReady);
  doneEl.setAttribute('tabindex', isReady ? '0' : '-1');
  doneEl.setAttribute('aria-disabled', isReady ? 'false' : 'true');
};

const handleDoneCardTap = (event) => {
  if (event?.target?.closest?.('a')) return;
  const doneEl = document.getElementById('done');
  if (!doneEl || doneEl.getAttribute('aria-disabled') === 'true') return;
  loadDeck();
};

const startStudySession = () => {
  unlockWebAudio();
  hasStartedStudySession = true;
  document.getElementById('study-start')?.classList.add('hidden');
  if (deck.length > 0) {
    document.getElementById('app').classList.remove('hidden');
    renderCard(true);
  }
};

const assignDeckFrontLang = (cards, startIdx = 0, force = false) => {
  if (!Array.isArray(cards) || cards.length === 0) return;
  const enabled = typeof isNorskFrontEnabled === 'function' && isNorskFrontEnabled();
  const pct = enabled && typeof getNorskFrontPercent === 'function' ? getNorskFrontPercent() : 0;

  const targets = [];
  for (let i = Math.max(0, startIdx); i < cards.length; i++) {
    const c = cards[i];
    if (!c) continue;
    if (force || (c.frontLang !== 'norsk' && c.frontLang !== 'english')) {
      targets.push(c);
    }
  }
  if (targets.length === 0) return;

  if (!enabled || pct <= 0) {
    for (const c of targets) c.frontLang = 'english';
    return;
  }
  if (pct >= 100) {
    for (const c of targets) c.frontLang = c.norsk ? 'norsk' : 'english';
    return;
  }

  const norskCount = Math.round((targets.length * pct) / 100);
  const indices = targets.map((_, idx) => idx);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }
  const norskSet = new Set(indices.slice(0, norskCount));
  targets.forEach((c, idx) => {
    c.frontLang = (norskSet.has(idx) && c.norsk) ? 'norsk' : 'english';
  });
};

const reassignRemainingDeckFrontLang = () => {
  if (!Array.isArray(deck) || deck.length === 0 || currentIndex >= deck.length) return;
  assignDeckFrontLang(deck, currentIndex, true);
  const appEl = document.getElementById('app');
  if (appEl && !appEl.classList.contains('hidden') && !isRevealed && !isTransitioning) {
    renderCard(false);
  }
};

const renderLoadedDeck = (cards, startIndex = 0) => {
  deck = Array.isArray(cards) ? cards : [];
  const safeIndex = Number.isInteger(startIndex) && startIndex >= 0 && startIndex < deck.length
    ? startIndex
    : 0;
  currentIndex = safeIndex;
  assignDeckFrontLang(deck, safeIndex, false);
  sessionPrefetchRequested = Boolean(
    Array.isArray(prefetchedNextDeck) && prefetchedNextDeck.length > 0 && (deck.length - currentIndex) <= 3
  );
  pendingPrefetchLimit = null;
  document.getElementById('loading').classList.add('hidden');
  if (deck.length === 0) {
    isRevealed = false;
    document.getElementById('study-start')?.classList.add('hidden');
    document.getElementById('done-spinner').classList.add('hidden');
    document.getElementById('done-check').classList.remove('hidden');
    document.getElementById('done-msg').innerHTML = 'No cards found. Open <a href="#" onclick="event.preventDefault(); openAddFromEmptyDeck();" style="color:#2563eb; font-weight:700; text-decoration:none;">Words → + Add</a> to add your first word.';
    setDoneCardReady(true);
    document.getElementById('done').classList.remove('hidden');
    syncBottomDock();
  } else if (!hasStartedStudySession) {
    isRevealed = false;
    document.getElementById('done').classList.add('hidden');
    document.getElementById('app').classList.add('hidden');
    const remainingCards = deck.slice(currentIndex);
    const overdueCount = remainingCards.filter((c) => c.isOverdue).length;
    const countText = currentIndex > 0
      ? `Resume · ${remainingCards.length} of ${deck.length} left`
      : `${deck.length} ${deck.length === 1 ? 'card' : 'cards'} ready`;
    const msgEl = document.getElementById('study-start-msg');
    if (msgEl) {
      msgEl.innerText = overdueCount > 0 ? `${countText} · ${overdueCount} overdue` : countText;
    }
    document.getElementById('study-start')?.classList.remove('hidden');
    syncBottomDock();
  } else {
    document.getElementById('done').classList.add('hidden');
    document.getElementById('study-start')?.classList.add('hidden');
    document.getElementById('app').classList.remove('hidden');
    renderCard(true);
  }
};

const loadDeck = () => {
  if (Array.isArray(prefetchedNextDeck)) {
    const ready = prefetchedNextDeck;
    clearPrefetchedNextDeck();
    renderLoadedDeck(ready, 0);
    return;
  }

  const limit = Number(document.getElementById('card-limit').value) || 10;
  showLoadingSkeleton();
  setSyncBadge('syncing', 'Loading cards...', 'study');

  AppApi.getFlashcardQueue(limit)
    .then((cards) => {
      setSyncBadge('saved', 'Synced', 'study');
      renderLoadedDeck(cards);
    })
    .catch((err) => {
      setSyncBadge('error', 'Failed to load cards', 'study');
      document.getElementById('loading').innerHTML =
        `<div style="text-align:center;color:#e11d48;margin-top:35%;font-size:13px;font-weight:600;">Error: ${err?.message || 'Failed to load'}</div>`;
    });
};

/* Flashcard Rendering & Rating Flow */
const CARD_STATE_CLASSES = [
  'card-exit-left', 'card-exit-right', 'card-exit-up', 'card-exit-down',
  'card-enter', 'is-dragging', 'swipe-ready', 'is-revealed',
  'swipe-tint-1', 'swipe-tint-2', 'swipe-tint-3', 'swipe-tint-4'
];

const renderCard = (animateEntrance) => {
  const card = deck[currentIndex];
  isRevealed = false;
  isTransitioning = false;
  stopCurrentAudio();
  resetSpeakerEl(document.getElementById('primary-speak-pill'));

  const cardEl = document.getElementById('flashcard');
  cardEl.classList.remove(...CARD_STATE_CLASSES);
  cardEl.style.transform = '';
  cardEl.style.opacity = '';
  cardEl.scrollTop = 0;
  resetSwipeOverlay();
  updateCardStackDepth();
  if (animateEntrance) {
    void cardEl.offsetWidth;
    cardEl.classList.add('card-enter');
  }

  const pct = deck.length > 0 ? Math.round(((currentIndex + 1) / deck.length) * 100) : 0;
  document.getElementById('progress-fill').style.width = `${pct}%`;

  const cardTypeEl = document.getElementById('card-type');
  cardTypeEl.innerText = card.sheet;
  cardTypeEl.className = `badge ${getCategoryBadgeClass(card.sheet)}`;
  document.getElementById('progress').innerText = `${currentIndex + 1} / ${deck.length}`;
  const isNorskFront = card.frontLang === 'norsk' && Boolean(card.norsk);
  document.getElementById('english-word').innerText = isNorskFront ? card.norsk : card.english;
  const seen = card.daysSinceVisit > 10000 ? 'Never' : `${card.daysSinceVisit}d ago`;
  document.getElementById('card-stats').innerText = `Avg score: ${card.avgScore} · Last visit: ${seen}`;
  document.getElementById('card-overdue').classList.toggle('hidden', !card.isOverdue);
  document.getElementById('norsk-word').innerText = isNorskFront ? card.english : card.norsk;

  syncWordRateUI(card);
  toggleWordRateDrawer(false);

  renderWordDetails(card.details, {
    ipaEl: document.getElementById('ipa-text'),
    catEl: document.getElementById('cat-tag'),
    formsEl: document.getElementById('details-list'),
    examplesEl: document.getElementById('example-list')
  });

  document.getElementById('answer-box').classList.add('hidden');
  document.getElementById('reveal-hint')?.classList.remove('hidden');
  syncBottomDock();
  updateCardSwipeTouchAction();

  startRevealTimer();
};

const revealAnswer = () => {
  if (suppressNextCardClick) {
    suppressNextCardClick = false;
    return;
  }
  if (isRevealed || isTransitioning) return;
  clearRevealTimer();

  isRevealed = true;
  const cardEl = document.getElementById('flashcard');
  const frontEl = cardEl?.querySelector('.card-front');
  const beforeTop = frontEl ? frontEl.getBoundingClientRect().top : null;
  if (cardEl) {
    cardEl.classList.add('is-revealed');
    cardEl.scrollTop = 0;
  }
  document.getElementById('reveal-hint')?.classList.add('hidden');
  document.getElementById('answer-box').classList.remove('hidden');

  animateCardFrontFlip(cardEl, beforeTop);
  syncBottomDock();
  if (cardEl && isSwipeEnabled()) {
    cardEl.classList.add('swipe-ready');
    updateCardSwipeTouchAction();
  }
  if (isToggleOn('auto-speak')) speakPrimaryWord();

};

const hideAnswer = () => {
  if (!isRevealed || isTransitioning) return;
  isRevealed = false;
  stopCurrentAudio();

  const cardEl = document.getElementById('flashcard');
  if (cardEl) {
    cardEl.classList.remove(
      'is-revealed', 'swipe-ready', 'is-dragging',
      'swipe-tint-1', 'swipe-tint-2', 'swipe-tint-3', 'swipe-tint-4'
    );
    cardEl.style.transform = '';
    cardEl.style.opacity = '';
    cardEl.scrollTop = 0;
    const frontEl = cardEl.querySelector('.card-front');
    if (frontEl) {
      frontEl.style.transition = '';
      frontEl.style.transform = '';
    }
  }
  resetSwipeOverlay();
  document.getElementById('answer-box').classList.add('hidden');
  document.getElementById('reveal-hint')?.classList.remove('hidden');
  syncBottomDock();
  updateCardSwipeTouchAction();
  startRevealTimer();
};

/* Exit direction per rating: Hard = down, Normal = left, Easy = right, Mastered = up */
const EXIT_CLASS_BY_SCORE = new Map([
  [4, 'card-exit-up'],
  [1, 'card-exit-down'],
  [2, 'card-exit-left']
]);

const rateCard = (score) => {
  if (!isRevealed || isTransitioning || currentIndex >= deck.length) return;
  clearRevealTimer();
  isRevealed = false;
  isTransitioning = true;
  pulseButton(document.getElementById(`rate-btn-${score}`));
  stopCurrentAudio();

  const card = deck[currentIndex];
  pendingQueueTabs.add('study');
  pendingQueue.push({
    sheet: card.sheet,
    row: card.row,
    dttmMs: Date.now(),
    score
  });
  progressSummary.activeReviews = (Number(progressSummary.activeReviews) || 0) + 1;
  updateSyncUI();

  const cardEl = document.getElementById('flashcard');
  cardEl.classList.remove('is-dragging', 'swipe-ready', 'swipe-tint-1', 'swipe-tint-2', 'swipe-tint-3', 'swipe-tint-4');
  cardEl.style.transform = '';
  cardEl.style.opacity = '';
  resetSwipeOverlay();
  cardEl.classList.add(EXIT_CLASS_BY_SCORE.get(score) ?? 'card-exit-right');

  const exitDelayMs = Math.round(150 * (ANIM_SPEED_SCALES[currentAnimSpeed] || 1.55));
  setTimeout(() => {
    currentIndex++;
    const remaining = deck.length - currentIndex;
    const limit = Number(document.getElementById('card-limit').value) || 10;

    if (remaining <= 0) {
      isTransitioning = false;
      document.getElementById('app').classList.add('hidden');
      document.getElementById('done').classList.remove('hidden');
      syncBottomDock();

      if (Array.isArray(prefetchedNextDeck)) {
        document.getElementById('done-spinner').classList.add('hidden');
        document.getElementById('done-check').classList.remove('hidden');
        document.getElementById('done-msg').innerText = 'All priority cards saved · Tap to continue';
        setDoneCardReady(true);
        flushQueue();
      } else {
        document.getElementById('done-spinner').classList.remove('hidden');
        document.getElementById('done-check').classList.add('hidden');
        document.getElementById('done-msg').innerText = 'Saving final responses...';
        setDoneCardReady(false);

        flushQueue(() => {
          document.getElementById('done-spinner').classList.add('hidden');
          document.getElementById('done-check').classList.remove('hidden');
          document.getElementById('done-msg').innerText = 'All priority cards saved · Tap to continue';
          setDoneCardReady(true);
        }, sessionPrefetchRequested ? null : limit);
      }
    } else {
      renderCard(true);
      if (!sessionPrefetchRequested && remaining <= 3) {
        sessionPrefetchRequested = true;
        flushQueue(null, limit + remaining);
      } else {
        flushQueue();
      }
    }
  }, exitDelayMs);
};
