import { DestroyRef, Injectable, effect, inject, signal, untracked } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { defer, fromEvent, interval, merge, timer, type Subscription } from 'rxjs';
import { PageVisibility } from './page-visibility.service';
import { AppState } from '../data/app-state.service';
import type { Language, Score } from '../../backend/models';

type SafariNavigator = Navigator & { standalone?: boolean; audioSession?: { type: string } };
type SafariWindow = Window & { webkitAudioContext?: typeof AudioContext };

@Injectable({ providedIn: 'root' })
export class AudioPlayer {
  private readonly destroy = inject(DestroyRef);
  private readonly visibility = inject(PageVisibility);
  private readonly app = inject(AppState);
  private readonly safari = navigator as SafariNavigator;
  private readonly clips = this.safari.standalone === true ||
    (this.safari.standalone === false && navigator.maxTouchPoints > 0);
  private context?: AudioContext;
  private breeze?: HTMLAudioElement;
  private breezeUnlocked = false;
  private media?: HTMLAudioElement;
  private request = 0;
  private watchdog?: Subscription;
  private poll?: Subscription;
  readonly playback = signal<{ id: string; state: 'loading' | 'speaking' } | null>(null);

  constructor() {
    const unlock = (event: Event) => {
      if (event.isTrusted && this.clips && !this.breezeUnlocked && (!this.breeze || this.breeze.paused) &&
          this.app.settings().swipeSound && this.app.settings().swipeEnabled) this.playClip('silent');
    };
    merge(fromEvent(window, 'click', { capture: true }), fromEvent(window, 'touchend', { capture: true, passive: true }))
      .pipe(takeUntilDestroyed()).subscribe(unlock);
    const reset = () => {
      this.stop();
      this.breezeUnlocked = false;
      if (this.breeze?.hasAttribute('src')) {
        this.breeze.pause();
        this.breeze.removeAttribute('src');
        this.breeze.load();
      }
      if (this.safari.audioSession) this.safari.audioSession.type = 'auto';
    };
    effect(() => {
      if (this.visibility.hidden()) untracked(reset);
    });
    fromEvent(window, 'pagehide').pipe(takeUntilDestroyed()).subscribe(reset);
    this.destroy.onDestroy(reset);
  }

  unlock(): AudioContext | undefined {
    if (this.safari.audioSession) this.safari.audioSession.type = 'playback';
    if (this.clips) return;
    const Context = window.AudioContext || (window as SafariWindow).webkitAudioContext;
    if (!Context) return;
    if (!this.context || this.context.state === 'closed' || String(this.context.state) === 'interrupted') {
      if (this.context && this.context.state !== 'closed') defer(() => this.context!.close()).subscribe({ error: () => {} });
      this.context = new Context();
    }
    if (this.context.state === 'suspended') defer(() => this.context!.resume()).subscribe({ error: () => {} });
    return this.context;
  }

  private playClip(clip: Score | 'silent'): void {
    this.unlock();
    this.breeze ??= new Audio();
    this.breeze.src = `audio/breeze-${clip}.m4a`;
    const audio = this.breeze;
    defer(() => audio.play()).pipe(takeUntilDestroyed(this.destroy)).subscribe({
      next: () => { this.breezeUnlocked = true; },
      error: () => { this.breezeUnlocked = false; }
    });
  }

  swipe(score: Score): void {
    if (!this.app.settings().swipeSound) return;
    if (this.clips) {
      this.playClip(score);
      return;
    }
    const ctx = this.unlock();
    if (ctx) defer(() => ctx.resume()).pipe(takeUntilDestroyed(this.destroy)).subscribe({ next: () => playBreeze(ctx, score), error: () => {} });
  }

  stop(): void {
    this.request++;
    this.watchdog?.unsubscribe();
    this.poll?.unsubscribe();
    window.speechSynthesis?.cancel();
    const media = this.media;
    this.media = undefined;
    if (media) {
      media.pause();
      media.removeAttribute('src');
    }
    this.playback.set(null);
  }

  speak(raw: string, id: string, language: Language = 'norsk', rate = Number(this.app.settings().defaultRate)): void {
    const text = raw.replace(/\s*\/\s*/g, ', ').trim();
    if (!text) return;
    this.unlock();
    this.stop();
    const request = this.request;
    this.playback.set({ id, state: 'loading' });
    const synth = window.speechSynthesis;
    const voices = synth?.getVoices() ?? [];
    const voice = language === 'english' ? voices.find(voice => /^en(?:-|$)/i.test(voice.lang)) :
      voices.find(voice => /^(nb|no)-NO$/i.test(voice.lang)) ??
      voices.find(voice => /^(nb|no|nn)(?:-|$)/i.test(voice.lang));
    let fallbackStarted = false;
    const fallback = () => {
      if (fallbackStarted || request !== this.request) return;
      fallbackStarted = true;
      this.watchdog?.unsubscribe();
      this.poll?.unsubscribe();
      this.onlineSpeech(text, id, language, rate, request);
    };
    if (!voice || !this.app.settings().browserTts) {
      fallback();
      return;
    }

    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = voice.lang;
    utterance.rate = rate;
    this.watchdog = timer(850).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => { fallback(); synth.cancel(); });
    const finish = () => {
      if (request !== this.request || fallbackStarted) return;
      this.watchdog?.unsubscribe();
      this.poll?.unsubscribe();
      this.playback.set(null);
    };
    utterance.onstart = () => {
      if (request !== this.request || fallbackStarted) return;
      this.watchdog?.unsubscribe();
      this.playback.set({ id, state: 'speaking' });
      let idleChecks = 0;
      this.poll = interval(250).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
        idleChecks = synth.speaking ? 0 : idleChecks + 1;
        if (idleChecks >= 2) finish();
      });
    };
    utterance.onend = finish;
    utterance.onerror = fallback;
    if (synth.paused) synth.resume();
    synth.speak(utterance);
  }

  private onlineSpeech(text: string, id: string, language: Language, rate: number, request: number): void {
    const url = new URL('https://translate.google.com/translate_tts');
    url.search = new URLSearchParams({ ie: 'UTF-8', client: 'tw-ob', tl: language === 'english' ? 'en' : 'no' }).toString();
    const chunks = text.match(/.{1,200}(?:\s+|$)|.{1,200}/gsu) ?? [];
    const media = new Audio();
    this.media = media;
    const finish = () => {
      if (request !== this.request) return;
      this.watchdog?.unsubscribe();
      this.media = undefined;
      this.playback.set(null);
    };
    const progress = () => {
      if (request !== this.request) return;
      this.playback.set({ id, state: 'speaking' });
      this.watchdog?.unsubscribe();
      this.watchdog = timer(500).pipe(takeUntilDestroyed(this.destroy)).subscribe(() => {
        if (request === this.request) this.playback.set(null);
      });
    };
    const failed = () => {
      if (request !== this.request) return;
      finish();
      this.app.badge(this.app.tab(), 'error', 'Audio unavailable');
    };
    const next = () => {
      if (request !== this.request) return;
      const chunk = chunks.shift();
      if (!chunk) { finish(); return; }
      url.searchParams.set('q', chunk.trim());
      media.src = url.href;
      media.playbackRate = rate;
      defer(() => media.play()).pipe(takeUntilDestroyed(this.destroy)).subscribe({ error: failed });
    };
    media.onplaying = progress;
    media.ontimeupdate = progress;
    media.onended = next;
    media.onerror = failed;
    next();
  }
}

const airflows = {
  1: { duration: 0.5, attack: 0.07, peak: 0.16, q: 0.9, from: 1400, to: 320, panFrom: 0, panTo: 0 },
  2: { duration: 0.42, attack: 0.05, peak: 0.17, q: 1.1, from: 2000, to: 600, panFrom: 0.2, panTo: -0.7 },
  3: { duration: 0.42, attack: 0.05, peak: 0.17, q: 1.1, from: 500, to: 2100, panFrom: -0.2, panTo: 0.7 },
  4: { duration: 0.5, attack: 0.09, peak: 0.14, q: 0.8, from: 700, to: 2800, panFrom: 0, panTo: 0 }
};
const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();

function playBreeze(ctx: AudioContext, score: Score): void {
  const preset = airflows[score];
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index++) samples[index] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  const source = ctx.createBufferSource();
  const filter = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const start = ctx.currentTime;
  const end = start + preset.duration;
  source.buffer = buffer;
  filter.type = 'bandpass';
  filter.Q.value = preset.q;
  filter.frequency.setValueAtTime(preset.from, start);
  filter.frequency.exponentialRampToValueAtTime(preset.to, end);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(preset.peak, start + preset.attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  source.connect(filter);
  filter.connect(gain);
  const pan = ctx.createStereoPanner?.();
  if (pan) {
    pan.pan.setValueAtTime(preset.panFrom, start);
    pan.pan.linearRampToValueAtTime(preset.panTo, end);
    gain.connect(pan);
    pan.connect(ctx.destination);
  } else gain.connect(ctx.destination);
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); pan?.disconnect(); };
  source.start(start);
  source.stop(end + 0.02);
}
