/* Card Swipe Sound Effects & 4-Way Gesture Engine */
let suppressNextCardClick = false;

// Each rating gets its own airflow, shaped by the direction the card flies
const BREEZE_PRESETS = Object.freeze({
  // Hard (down): low, heavy, dropping air
  1: { duration: 0.5, attack: 0.07, peak: 0.16, q: 0.9, fromHz: 1400, toHz: 320, panFrom: 0, panTo: 0 },
  // Normal (left): airflow sliding left across the stereo field
  2: { duration: 0.42, attack: 0.05, peak: 0.17, q: 1.1, fromHz: 2000, toHz: 600, panFrom: 0.2, panTo: -0.7 },
  // Easy (right): airflow sliding right, slightly brighter
  3: { duration: 0.42, attack: 0.05, peak: 0.17, q: 1.1, fromHz: 500, toHz: 2100, panFrom: -0.2, panTo: 0.7 },
  // Mastered (up): light, rising, airy lift
  4: { duration: 0.5, attack: 0.09, peak: 0.14, q: 0.8, fromHz: 700, toHz: 2800, panFrom: 0, panTo: 0 }
});

const breezeNoiseBuffers = new WeakMap();
const breezeClipDirectory = usesBreezeClips ? new URL('../audio/', document.currentScript.src) : null;
let breezeAudio = null;
let breezeAudioUnlocked = false;
let breezePlayback = null;

const playBreezeClip = (clip) => {
  unlockWebAudio();
  breezeAudio ??= new Audio();
  breezeAudio.src = new URL(`breeze-${clip}.m4a`, breezeClipDirectory).href;
  const playback = breezeAudio.play();
  breezePlayback = playback;
  playback.then(() => {
    if (breezePlayback === playback) breezeAudioUnlocked = true;
  }, (error) => {
    if (breezePlayback === playback && error.name === 'NotAllowedError') breezeAudioUnlocked = false;
  });
};

if (usesBreezeClips) {
  // iOS can deny the first play after a drag. Unlock the same element on a tap.
  const unlockBreezeAudio = (event) => {
    if (event.isTrusted && !breezeAudioUnlocked && (!breezeAudio || breezeAudio.paused) &&
        isSwipeEnabled() && isSwipeSoundEnabled()) {
      playBreezeClip('silent');
    }
  };
  document.addEventListener('touchend', unlockBreezeAudio, { capture: true, passive: true });
  document.addEventListener('click', unlockBreezeAudio, { capture: true });

  const resetBreezePlayback = () => {
    breezePlayback = null;
    breezeAudioUnlocked = false;
    // Release the media resource while keeping the element's playback permission.
    if (breezeAudio?.hasAttribute('src')) {
      breezeAudio.pause();
      breezeAudio.removeAttribute('src');
      breezeAudio.load();
    }
    // Let the next gesture select playback again if iOS has rebuilt its audio session.
    setAudioSessionType('auto');
  };
  document.addEventListener('visibilitychange', resetBreezePlayback);
  window.addEventListener('pagehide', resetBreezePlayback);
}

const getBreezeNoiseBuffer = (ctx) => {
  let buf = breezeNoiseBuffers.get(ctx);
  if (!buf) {
    const len = Math.floor(ctx.sampleRate * 1.0);
    buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    breezeNoiseBuffers.set(ctx, buf);
  }
  return buf;
};

const ignoreErrors = (fn) => {
  try { fn(); } catch (_) {}
};

/** Filtered noise sweep (air rushing past a card) with optional stereo pan. */
const playBreezeWhoosh = (ctx, { duration: dur, attack, peak, q, fromHz, toHz, panFrom, panTo }) => {
  const now = ctx.currentTime;

  const src = ctx.createBufferSource();
  src.buffer = getBreezeNoiseBuffer(ctx);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.setValueAtTime(q, now);
  filter.frequency.setValueAtTime(fromHz, now);
  filter.frequency.exponentialRampToValueAtTime(toHz, now + dur);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  src.connect(filter);
  filter.connect(gain);

  let panner = null;
  if (ctx.createStereoPanner) {
    panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(panFrom, now);
    panner.pan.linearRampToValueAtTime(panTo, now + dur);
    gain.connect(panner);
    panner.connect(ctx.destination);
  } else {
    gain.connect(ctx.destination);
  }

  src.onended = () => {
    ignoreErrors(() => src.disconnect());
    ignoreErrors(() => filter.disconnect());
    ignoreErrors(() => gain.disconnect());
    if (panner) ignoreErrors(() => panner.disconnect());
  };

  src.start(now);
  src.stop(now + dur + 0.02);
};

const playSwipeSound = (score) => {
  if (!isSwipeSoundEnabled()) return;
  const preset = BREEZE_PRESETS[score];
  if (!preset) return;
  if (usesBreezeClips) {
    playBreezeClip(score);
    return;
  }
  webAudio.ensureRunning((ctx) => {
    ignoreErrors(() => playBreezeWhoosh(ctx, preset));
  });
};

const updateCardSwipeTouchAction = () => {
  const cardEl = document.getElementById('flashcard');
  if (!cardEl) return;
  const hasScroll = cardEl.scrollHeight > cardEl.clientHeight + 2;
  cardEl.classList.toggle('no-scroll', !hasScroll);
};

const updateCardStackDepth = () => {
  const stage = document.getElementById('card-stage');
  if (!stage) return;
  const remaining = deck.length - 1 - currentIndex;
  stage.classList.toggle('has-next', remaining >= 1);
  stage.classList.toggle('has-more', remaining >= 2);
  const back1 = stage.querySelector('.stack-back-1');
  if (back1) back1.style.transform = '';
};

const resetSwipeOverlay = () => {
  const stamp = document.getElementById('swipe-stamp');
  if (stamp) {
    stamp.className = 'swipe-stamp';
    stamp.style.opacity = '0';
    stamp.innerText = '';
  }
  const stage = document.getElementById('card-stage');
  const back1 = stage ? stage.querySelector('.stack-back-1') : null;
  if (back1) back1.style.transform = '';
};

/** Pointer and touch gestures for the flashcard: swipe down to unfold, 4-way swipe to rate. */
class CardSwipeGesture {
  static LOCK_SLOP = 16;
  static COMMIT_DIST = 135;
  static FLICK_VEL = 0.85;
  static FLICK_MIN_DIST = 75;
  static UNFOLD_DIST = 96;
  static UNFOLD_FLICK_VEL = 0.75;
  static UNFOLD_FLICK_MIN_DIST = 52;
  static TINT_CLASSES = ['swipe-tint-1', 'swipe-tint-2', 'swipe-tint-3', 'swipe-tint-4'];
  static META = Object.freeze({
    1: { label: '↓ Again', tint: 'swipe-tint-1', stamp: 'stamp-1' },
    2: { label: '← Hard', tint: 'swipe-tint-2', stamp: 'stamp-2' },
    3: { label: '→ Good', tint: 'swipe-tint-3', stamp: 'stamp-3' },
    4: { label: '↑ Easy', tint: 'swipe-tint-4', stamp: 'stamp-4' }
  });

  #card;
  #stamp;
  #stage;
  #back1;
  #opts;
  #active = false;
  #dragging = false;
  #aborted = false;
  #holdClosed = false;
  #holdTimer = null;
  #mode = 'rate';
  #pointerId = null;
  #startX = 0;
  #startY = 0;
  #startTime = 0;
  #dx = 0;
  #dy = 0;
  #score = null;
  #hapticFired = false;
  #rafId = 0;
  #activeTint = '';
  #stampKey = '';

  constructor(cardEl, stampEl, stageEl, opts = {}) {
    this.#card = cardEl;
    this.#stamp = stampEl;
    this.#stage = stageEl;
    this.#back1 = stageEl.querySelector('.stack-back-1');
    this.#opts = {
      canStart: () => !isTransitioning && currentIndex < deck.length,
      isRevealed: () => isRevealed,
      onReveal: () => revealAnswer(),
      onRate: (score) => rateCard(score),
      onHoldClose: null,
      holdCloseMs: 480,
      ...opts
    };

    cardEl.addEventListener('pointerdown', (e) => this.#onDown(e));
    cardEl.addEventListener('pointermove', (e) => this.#onMove(e));
    cardEl.addEventListener('pointerup', (e) => this.#finish(e, false));
    cardEl.addEventListener('pointercancel', (e) => this.#finish(e, true));
    // Prevent browser page-scroll from hijacking vertical swipes on touch devices
    cardEl.addEventListener('touchmove', (e) => this.#onTouchMove(e), { passive: false });
    // Suppress clicks on child audio buttons if a swipe drag just happened
    cardEl.addEventListener('click', (e) => {
      if (suppressNextCardClick) {
        e.stopPropagation();
        e.preventDefault();
        suppressNextCardClick = false;
      }
    }, true);
  }

  #clearHoldTimer() {
    if (this.#holdTimer) {
      clearTimeout(this.#holdTimer);
      this.#holdTimer = null;
    }
  }

  static #computeScore(dx, dy) {
    if (Math.abs(dx) >= Math.abs(dy)) {
      return dx < 0 ? 2 : 3; // Left = Normal (2), Right = Easy (3)
    }
    return dy < 0 ? 4 : 1;   // Up = Mastered (4), Down = Hard (1)
  }

  #hasScroll() {
    return this.#card.scrollHeight > this.#card.clientHeight + 2;
  }

  #atTop() {
    return this.#card.scrollTop <= 2;
  }

  #atBottom() {
    return this.#card.scrollTop + this.#card.clientHeight >= this.#card.scrollHeight - 2;
  }

  #cancelFrame() {
    if (this.#rafId) {
      cancelAnimationFrame(this.#rafId);
      this.#rafId = 0;
    }
  }

  #clearDragStyles() {
    this.#cancelFrame();
    this.#card.classList.remove('is-dragging', ...CardSwipeGesture.TINT_CLASSES);
    this.#stage.classList.remove('is-dragging-card');
    this.#card.style.transform = '';
    this.#card.style.opacity = '';
    this.#activeTint = '';
    this.#stampKey = '';
    if (this.#stamp) {
      this.#stamp.className = 'swipe-stamp';
      this.#stamp.style.opacity = '0';
      this.#stamp.innerText = '';
    }
    if (this.#back1) this.#back1.style.transform = '';
  }

  #onDown(e) {
    if (!this.#opts.canStart()) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (e.target?.closest('input, button, select, textarea, a')) return;

    this.#clearHoldTimer();
    this.#active = true;
    this.#dragging = false;
    this.#aborted = false;
    this.#holdClosed = false;
    this.#mode = this.#opts.isRevealed() ? 'rate' : 'unfold';
    this.#pointerId = e.pointerId;
    this.#startX = e.clientX;
    this.#startY = e.clientY;
    this.#startTime = Date.now();
    this.#dx = 0;
    this.#dy = 0;
    this.#score = null;
    this.#hapticFired = false;

    if (typeof this.#opts.onHoldClose === 'function') {
      this.#holdTimer = setTimeout(() => {
        this.#holdTimer = null;
        if (!this.#active || this.#dragging) return;
        this.#holdClosed = true;
        this.#active = false;
        this.#pointerId = null;
        suppressNextCardClick = true;
        setTimeout(() => { suppressNextCardClick = false; }, 260);
        try { navigator.vibrate?.(16); } catch (_) {}
        this.#opts.onHoldClose();
      }, this.#opts.getHoldCloseMs?.() ?? this.#opts.holdCloseMs);
    }
  }

  #onMove(e) {
    if (!this.#active || this.#aborted || e.pointerId !== this.#pointerId) return;

    const dx = e.clientX - this.#startX;
    const dy = e.clientY - this.#startY;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (Math.hypot(dx, dy) > 10) this.#clearHoldTimer();
    if (!isSwipeEnabled()) return;
    if (this.#mode === 'rate' && typeof this.#opts.onRate !== 'function') return;

    if (!this.#dragging) {
      if (Math.max(absX, absY) < CardSwipeGesture.LOCK_SLOP) return;

      if (this.#mode === 'unfold') {
        // Only allow downward swipes to unfold a folded card
        if (dy <= 0 || absY < absX) {
          this.#aborted = true;
          this.#active = false;
          return;
        }
      } else if (absY > absX && this.#hasScroll()) {
        // Respect native vertical scrolling when card content overflows
        if ((dy > 0 && !this.#atTop()) || (dy < 0 && !this.#atBottom())) {
          this.#aborted = true;
          this.#active = false;
          return;
        }
      }

      this.#dragging = true;
      this.#card.classList.add('is-dragging');
      this.#stage.classList.add('is-dragging-card');
      try { this.#card.setPointerCapture(e.pointerId); } catch (_) {}
    }

    this.#dx = dx;
    this.#dy = dy;

    if (this.#mode === 'rate') {
      this.#score = CardSwipeGesture.#computeScore(dx, dy);
    }

    if (!this.#rafId) {
      this.#rafId = requestAnimationFrame(() => this.#renderDragFrame());
    }
  }

  #renderDragFrame() {
    this.#rafId = 0;
    if (!this.#dragging) return;

    const dx = this.#dx;
    const dy = this.#dy;

    if (this.#mode === 'unfold') {
      const pullY = Math.max(0, Math.min(88, dy * 0.55));
      this.#card.style.transform = `translate3d(0, ${pullY.toFixed(1)}px, 0)`;

      if (dy >= CardSwipeGesture.UNFOLD_DIST && !this.#hapticFired) {
        this.#hapticFired = true;
        try { navigator.vibrate?.(10); } catch (_) {}
      } else if (dy < CardSwipeGesture.UNFOLD_DIST * 0.8) {
        this.#hapticFired = false;
      }
      return;
    }

    const score = this.#score;
    const dist = Math.hypot(dx, dy);
    const progress = Math.min(1, dist / CardSwipeGesture.COMMIT_DIST);
    const rot = Math.max(-10, Math.min(10, dx * 0.045));

    this.#card.style.transform =
      `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;

    // Directional tint (only mutate classes when changed)
    const meta = CardSwipeGesture.META[score];
    const nextTint = (progress > 0.22 && meta) ? meta.tint : '';
    if (nextTint !== this.#activeTint) {
      if (this.#activeTint) this.#card.classList.remove(this.#activeTint);
      if (nextTint) this.#card.classList.add(nextTint);
      this.#activeTint = nextTint;
    }

    // Floating directional stamp
    if (meta) {
      const committed = progress >= 1;
      const nextStampKey = `${score}:${committed ? 1 : 0}`;
      if (nextStampKey !== this.#stampKey) {
        this.#stamp.className = `swipe-stamp ${meta.stamp}${committed ? ' committed' : ''}`;
        this.#stamp.innerText = meta.label;
        this.#stampKey = nextStampKey;
      }
      this.#stamp.style.opacity = String(Math.min(1, progress * 1.15).toFixed(2));
    }

    // Subtly promote the next stacked card behind the active card
    if (this.#back1 && this.#stage.classList.contains('has-next')) {
      const liftY = 6 * (1 - progress * 0.65);
      const liftScale = 0.965 + 0.025 * progress;
      this.#back1.style.transform = `translate3d(0, ${liftY.toFixed(2)}px, 0) scale(${liftScale.toFixed(4)})`;
    }

    // Haptic once when crossing the commit threshold
    if (progress >= 1 && !this.#hapticFired) {
      this.#hapticFired = true;
      try { navigator.vibrate?.(10); } catch (_) {}
    } else if (progress < 0.8) {
      this.#hapticFired = false;
    }
  }

  #finish(e, cancelled) {
    this.#clearHoldTimer();
    if (this.#holdClosed) {
      this.#holdClosed = false;
      return;
    }
    if (!this.#active || e.pointerId !== this.#pointerId) return;
    this.#cancelFrame();
    const wasDragging = this.#dragging;
    const mode = this.#mode;
    const dx = this.#dx;
    const dy = this.#dy;
    const score = this.#score;
    const elapsed = Math.max(1, Date.now() - this.#startTime);

    this.#active = false;
    this.#dragging = false;
    this.#pointerId = null;
    this.#stage.classList.remove('is-dragging-card');

    try {
      if (this.#card.hasPointerCapture(e.pointerId)) {
        this.#card.releasePointerCapture(e.pointerId);
      }
    } catch (_) {}

    if (!wasDragging) return;

    if (mode === 'unfold') {
      this.#clearDragStyles();
      const velocity = dy / elapsed;
      const isUnfoldFlick = velocity >= CardSwipeGesture.UNFOLD_FLICK_VEL && dy >= CardSwipeGesture.UNFOLD_FLICK_MIN_DIST;
      const shouldUnfold = !cancelled && (dy >= CardSwipeGesture.UNFOLD_DIST || isUnfoldFlick);
      // Prevent the trailing click from re-triggering reveal after a drag
      suppressNextCardClick = true;
      setTimeout(() => { suppressNextCardClick = false; }, 260);
      if (shouldUnfold) {
        suppressNextCardClick = false;
        this.#opts.onReveal();
      }
      return;
    }

    // Prevent the trailing click from firing audio/reveal after a drag
    suppressNextCardClick = true;
    setTimeout(() => { suppressNextCardClick = false; }, 260);

    const dist = Math.hypot(dx, dy);
    const velocity = dist / elapsed;
    const isFlick = velocity >= CardSwipeGesture.FLICK_VEL && dist >= CardSwipeGesture.FLICK_MIN_DIST;
    const shouldCommit = !cancelled && score && (dist >= CardSwipeGesture.COMMIT_DIST || isFlick);

    if (shouldCommit) {
      playSwipeSound(score);
      this.#opts.onRate(score);
    } else {
      this.#clearDragStyles();
    }
  }

  #onTouchMove(e) {
    if (!e.touches?.length) return;
    if (!this.#opts.isRevealed()) {
      if (!this.#hasScroll()) e.preventDefault();
      return;
    }
    if (typeof this.#opts.onRate !== 'function') return;
    if (!this.#active || this.#aborted) return;
    if (this.#dragging) {
      e.preventDefault();
      return;
    }

    const t = e.touches[0];
    const dx = t.clientX - this.#startX;
    const dy = t.clientY - this.#startY;
    if (Math.abs(dy) >= Math.abs(dx)) {
      if (!this.#hasScroll()) {
        e.preventDefault();
      } else if ((dy > 0 && this.#atTop()) || (dy < 0 && this.#atBottom())) {
        e.preventDefault();
      }
    }
  }
}

const initCardSwipe = () => {
  const cardEl = document.getElementById('flashcard');
  const stampEl = document.getElementById('swipe-stamp');
  const stageEl = document.getElementById('card-stage');
  if (!cardEl || !stampEl || !stageEl) return;
  new CardSwipeGesture(cardEl, stampEl, stageEl);
};
