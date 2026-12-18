/* Shared speaker icons and state */
const SPEAKER_SVG = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>';
const SMALL_SPEAKER_SVG = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path></svg>';
const EQUALIZER_HTML = '<span class="equalizer"><i></i><i></i><i></i></span>';

let preferredVoice = null;
let currentHtmlAudio = null;
let htmlAudioProgressTimer = null;
let activeSpeakerEl = null;
let speakRequestId = 0;
let speechEndPoll = null;
const usesBreezeClips = navigator.standalone === true ||
  (navigator.standalone === false && navigator.maxTouchPoints > 0);

const setAudioSessionType = (type) => {
  try {
    const session = navigator.audioSession;
    if (session && session.type !== type) session.type = type;
  } catch (_) {}
};

/* Web Audio context lifecycle (iOS Safari recreates it after interruptions) */
class WebAudio {
  #ctx = null;
  #needsReunlock = false;

  #createFresh() {
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    if (this.#ctx && this.#ctx.state !== 'closed') {
      try { this.#ctx.close(); } catch (_) {}
    }
    const ctx = new Ctor();
    this.#ctx = ctx;
    this.#needsReunlock = false;
    ctx.onstatechange = () => {
      if (this.#ctx !== ctx) return;
      if (ctx.state === 'running') {
        this.#needsReunlock = false;
      } else if (ctx.state === 'interrupted') {
        this.#needsReunlock = true;
      }
    };
    return ctx;
  }

  /** Must be called from a user gesture; resumes and plays a silent buffer. */
  unlock() {
    setAudioSessionType('playback');

    if (usesBreezeClips) return null;

    // Recreate synchronously inside a real user-activation gesture (touchend/pointerup/click).
    if (!this.#ctx || this.#ctx.state === 'closed' || this.#ctx.state === 'interrupted' || this.#needsReunlock) {
      this.#createFresh();
    }

    const ctx = this.#ctx;
    if (!ctx) return null;

    if (ctx.state === 'running') {
      this.#needsReunlock = false;
    } else {
      try {
        ctx.resume().then(() => {
          if (this.#ctx === ctx && ctx.state === 'running') this.#needsReunlock = false;
        }).catch(() => {
          if (this.#ctx === ctx) this.#needsReunlock = true;
        });
      } catch (_) {}
    }

    try {
      const silentBuffer = ctx.createBuffer(1, 1, 22050);
      const src = ctx.createBufferSource();
      src.buffer = silentBuffer;
      src.connect(ctx.destination);
      src.start(0);
    } catch (_) {}

    return ctx;
  }

  ensureRunning(onReady) {
    const ctx = this.unlock();
    if (!ctx) return;

    if (ctx.state === 'running') {
      this.#needsReunlock = false;
      onReady(ctx);
      return;
    }

    try {
      ctx.resume().then(() => {
        if (this.#ctx === ctx && ctx.state === 'running') this.#needsReunlock = false;
        onReady(ctx);
      }).catch(() => {
        if (this.#ctx === ctx) this.#needsReunlock = true;
      });
    } catch (_) {
      if (this.#ctx === ctx) this.#needsReunlock = true;
    }
  }

  markNeedsReunlock() {
    this.#needsReunlock = true;
  }

  markIfNotRunning() {
    if (this.#ctx && this.#ctx.state !== 'running') this.#needsReunlock = true;
  }
}

const webAudio = new WebAudio();

const normalizeTtsText = (rawText) => String(rawText || '').replace(/\s*\/\s*/g, ', ').trim();

/* Speaker icon state */
const getIdleSpeakerSvg = (el) =>
  el?.classList.contains('tile-speak-icon') ? SMALL_SPEAKER_SVG : SPEAKER_SVG;

const resetSpeakerEl = (el) => {
  if (!el) return;
  el.classList.remove('is-loading', 'is-speaking');
  el.innerHTML = getIdleSpeakerSvg(el);
};

const setSpeakerState = (mode) => {
  const el = activeSpeakerEl;
  if (!el) return;
  el.classList.remove('is-loading', 'is-speaking');
  if (mode === 'loading') {
    el.classList.add('is-loading');
    el.innerHTML = getIdleSpeakerSvg(el);
  } else if (mode === 'speaking') {
    el.classList.add('is-speaking');
    el.innerHTML = EQUALIZER_HTML;
  } else {
    el.innerHTML = getIdleSpeakerSvg(el);
  }
};

/* Playback */
const unlockWebAudio = () => webAudio.unlock();

document.addEventListener('touchend', unlockWebAudio, { passive: true });
document.addEventListener('pointerup', unlockWebAudio, { passive: true });
document.addEventListener('click', unlockWebAudio);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    webAudio.markNeedsReunlock();
    stopPlaybackOnly();
  } else if (document.visibilityState === 'visible') {
    webAudio.markNeedsReunlock();
    pickNorwegianVoice();
  }
});
window.addEventListener('pageshow', (e) => {
  if (e.persisted) webAudio.markNeedsReunlock();
});
window.addEventListener('focus', () => webAudio.markIfNotRunning());

const pickNorwegianVoice = () => {
  try {
    if (!('speechSynthesis' in window)) return;
    const voices = window.speechSynthesis.getVoices() || [];
    const langOf = (v) => v.lang.toLowerCase();
    preferredVoice =
      voices.find((v) => langOf(v) === 'nb' || langOf(v).startsWith('nb-')) ||
      voices.find((v) => langOf(v) === 'nn' || langOf(v).startsWith('nn-')) ||
      voices.find((v) => langOf(v).startsWith('no')) ||
      null;
  } catch (_) {
    preferredVoice = null;
  }
};

const initVoice = () => {
  try {
    if (!('speechSynthesis' in window)) return;
    pickNorwegianVoice();
    window.speechSynthesis.onvoiceschanged = pickNorwegianVoice;
  } catch (_) {}
};

const stopPlaybackOnly = () => {
  speakRequestId++;
  clearTimeout(htmlAudioProgressTimer);
  htmlAudioProgressTimer = null;
  clearInterval(speechEndPoll);
  speechEndPoll = null;
  setSpeakerState('idle');
  const audio = currentHtmlAudio;
  currentHtmlAudio = null;
  if (audio) {
    try {
      audio.pause();
      audio.currentTime = 0;
    } catch (_) {}
  }
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch (_) {}
  }
};

const stopCurrentAudio = () => {
  stopPlaybackOnly();
  if (activeSpeakerEl) {
    resetSpeakerEl(activeSpeakerEl);
    activeSpeakerEl = null;
  }
};

// Request only the phrase being played. A media element can play cross-origin
// audio directly without a proxy or a JavaScript download of the audio bytes.
const speakWithGoogleTranslate = (text, reqId, language) => {
  if (reqId !== speakRequestId) return;
  const url = new URL('https://translate.google.com/translate_tts');
  url.search = new URLSearchParams({ ie: 'UTF-8', client: 'tw-ob', tl: language });
  // The online service accepts short clips. Keep one media element for the whole sentence.
  const chunks = text.match(/.{1,200}(?:\s+|$)|.{1,200}/gsu);
  const audio = new Audio();
  currentHtmlAudio = audio;
  setSpeakerState('loading');
  const finish = () => {
    if (currentHtmlAudio !== audio) return;
    clearTimeout(htmlAudioProgressTimer);
    htmlAudioProgressTimer = null;
    currentHtmlAudio = null;
    setSpeakerState('idle');
  };

  // WebKit can treat these MP3 clips as streams with no duration or end event.
  // Hide the animation when the media clock stops, and restore it if audio resumes.
  const showPlayback = () => {
    if (currentHtmlAudio !== audio) return;
    if (htmlAudioProgressTimer === null) setSpeakerState('speaking');
    clearTimeout(htmlAudioProgressTimer);
    const position = audio.currentTime;
    htmlAudioProgressTimer = setTimeout(() => {
      if (currentHtmlAudio !== audio) return;
      if (audio.ended || audio.paused) {
        if (!chunks.length) finish();
      } else if (audio.currentTime - position >= 0.01) {
        showPlayback();
      } else {
        htmlAudioProgressTimer = null;
        setSpeakerState('idle');
      }
    }, 500);
  };

  let previousTimeUpdate = 0;
  audio.onplaying = showPlayback;
  const playNext = () => {
    if (currentHtmlAudio !== audio) return;
    const chunk = chunks.shift();
    if (!chunk) { finish(); return; }
    url.searchParams.set('q', chunk.trim());
    previousTimeUpdate = 0;
    audio.src = url.href;
    audio.playbackRate = getEffectiveSpeechRate();
    audio.play().catch(() => audio.onerror());
  };
  audio.onended = playNext;
  audio.onpause = () => {
    if (audio.paused && !audio.ended) finish();
  };
  audio.ontimeupdate = () => {
    if (currentHtmlAudio !== audio) return;
    const position = audio.currentTime;
    if (!chunks.length && Number.isFinite(audio.duration) && audio.duration > 0 && position >= audio.duration) {
      finish();
    } else if (position - previousTimeUpdate >= 0.01) {
      previousTimeUpdate = position;
      showPlayback();
    }
  };
  audio.onerror = () => {
    if (currentHtmlAudio !== audio) return;
    finish();
    setSyncBadge('error', 'Audio unavailable', currentTab);
  };
  playNext();
};

const speakText = (rawText, speakerEl, paragraphLanguage = 'norsk') => {
  unlockWebAudio();
  const text = normalizeTtsText(rawText);
  if (!text) return;

  stopCurrentAudio();
  const reqId = speakRequestId;
  activeSpeakerEl = speakerEl || null;
  const language = paragraphLanguage === 'english' ? 'en' : 'no';

  const useBrowserTts = isToggleOn('browser-tts');
  if (useBrowserTts && 'speechSynthesis' in window) {
    if (!preferredVoice) pickNorwegianVoice();
    const voice = language === 'en'
      ? window.speechSynthesis.getVoices().find(v => /^en(?:-|$)/i.test(v.lang))
      : preferredVoice;
    if (voice) {
      try {
        if (window.speechSynthesis.paused) window.speechSynthesis.resume();
      } catch (_) {}

      let started = false;
      let fellBack = false;
      const fallback = () => {
        if (fellBack || reqId !== speakRequestId) return;
        fellBack = true;
        clearTimeout(watchdog);
        speakWithGoogleTranslate(text, reqId, language);
      };
      // If the browser voice never starts, fall back to the online clip.
      const watchdog = setTimeout(() => {
        if (!started && reqId === speakRequestId) {
          fallback();
          try { window.speechSynthesis.cancel(); } catch (_) {}
        }
      }, 850);

      const u = new SpeechSynthesisUtterance(text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = getEffectiveSpeechRate();
      u.onstart = () => {
        started = true;
        clearTimeout(watchdog);
        if (!fellBack && reqId === speakRequestId) {
          setSpeakerState('speaking');
          // Some browser voices do not reliably dispatch the end event.
          let idleChecks = 0;
          speechEndPoll = setInterval(() => {
            if (reqId !== speakRequestId || fellBack) {
              clearInterval(speechEndPoll);
              speechEndPoll = null;
              return;
            }
            idleChecks = window.speechSynthesis.speaking ? 0 : idleChecks + 1;
            if (idleChecks >= 2) {
              clearInterval(speechEndPoll);
              speechEndPoll = null;
              setSpeakerState('idle');
            }
          }, 250);
        }
      };
      u.onend = () => {
        clearTimeout(watchdog);
        if (!fellBack && reqId === speakRequestId) {
          clearInterval(speechEndPoll);
          speechEndPoll = null;
          setSpeakerState('idle');
        }
      };
      u.onerror = () => {
        clearTimeout(watchdog);
        if (reqId === speakRequestId) {
          clearInterval(speechEndPoll);
          speechEndPoll = null;
        }
        fallback();
      };
      window.speechSynthesis.speak(u);
      return;
    }
  }

  speakWithGoogleTranslate(text, reqId, language);
};

const speakPrimaryWord = () => {
  const card = deck[currentIndex];
  if (!card) return;
  pulseButton(document.getElementById('hero-answer-btn'));
  speakText(card.norsk, document.getElementById('primary-speak-pill'));
};

const speakTile = (tileEl) => {
  if (!tileEl) return;
  const iconEl = tileEl.querySelector('.tile-speak-icon');
  speakText(tileEl.getAttribute('data-text'), iconEl);
};
