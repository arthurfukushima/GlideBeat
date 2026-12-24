// Audio playback and the song clock. Every moving part of the game reads time from here.

import { drum, fm, makeBus, SR, type Stereo, synth } from '../music/dsp.ts';
import { save } from './store.ts';

export type Sfx = 'tap' | 'punch' | 'light' | 'heavy' | 'block' | 'dodge' | 'hurt' | 'ui' | 'back' | 'fever' | 'count' | 'go' | 'cheer' | 'star' | 'tick';

const SFX: Record<Sfx, (b: Stereo) => void> = {
  tap: (b) => { drum(b, 'clap', 0, 0.55); drum(b, 'rim', 0, 0.8); },
  // Blows keep the sharp click of a tap, so the rhythm stays easy to hear, with some weight under it.
  punch: (b) => { drum(b, 'clap', 0, 0.5); drum(b, 'rim', 0, 0.75); drum(b, 'kick', 0, 0.4); },
  light: (b) => { drum(b, 'rim', 0, 0.55); drum(b, 'clap', 0, 0.25); },
  heavy: (b) => { drum(b, 'clap', 0, 0.6); drum(b, 'open', 0, 0.8); drum(b, 'kick', 0, 0.75); },
  // Forearm against fist: duller than a punch that lands. A dodge is mostly air. Both keep the click.
  block: (b) => { drum(b, 'rim', 0, 0.85); drum(b, 'tom', 0, 0.5, 45); fm(b, 0, 0.02, 50, 0.7, 0, { ratio: 2.7, index: 1.6, decay: 0.07, gain: 0.3 }); },
  dodge: (b) => { drum(b, 'rim', 0, 1); drum(b, 'clap', 0, 0.4); drum(b, 'shaker', 0, 1); drum(b, 'open', 0.012, 0.8); },
  hurt: (b) => { drum(b, 'snare', 0, 0.5); synth(b, 0, 0.12, 38, 0.9, 0, { wave: 'square', a: 0.002, d: 0.1, s: 0.2, r: 0.08, cutoff: 480, gain: 0.4 }); },
  ui: (b) => fm(b, 0, 0.02, 81, 0.8, 0, { ratio: 2, index: 0.7, decay: 0.07, gain: 0.3 }),
  back: (b) => fm(b, 0, 0.02, 72, 0.8, 0, { ratio: 2, index: 0.7, decay: 0.08, gain: 0.3 }),
  count: (b) => fm(b, 0, 0.05, 76, 0.9, 0, { ratio: 1, index: 0.8, decay: 0.12, gain: 0.35 }),
  go: (b) => [76, 83, 88].forEach((m) => fm(b, 0, 0.1, m, 0.7, 0, { ratio: 2, index: 0.8, decay: 0.25, gain: 0.22 })),
  star: (b) => [84, 91].forEach((m, i) => fm(b, i * 0.06, 0.05, m, 0.8, 0, { ratio: 3.5, index: 1, decay: 0.3, gain: 0.25 })),
  tick: (b) => fm(b, 0, 0.01, 96, 0.9, 0, { ratio: 1, index: 0.3, decay: 0.03, gain: 0.5 }),
  fever: (b) => {
    [72, 76, 79, 84, 88, 91].forEach((m, i) => fm(b, i * 0.045, 0.1, m, 0.7, (i % 2) - 0.5, { ratio: 2, index: 1.4, decay: 0.3, gain: 0.2 }));
    drum(b, 'crash', 0.24, 0.8);
  },
  cheer: (b) => {
    // Crowd-like wash made from many short noisy claps.
    for (let i = 0; i < 150; i++) drum(b, 'clap', 0.03 + Math.random() * 1.7, 0.08 + 0.12 * Math.random());
    drum(b, 'crash', 0, 0.9);
  },
};

class AudioEngine {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private sounds = new Map<Sfx, AudioBuffer>();
  private cache = new Map<string, Promise<AudioBuffer>>();
  private source: AudioBufferSourceNode | null = null;
  private fade: GainNode | null = null;
  private startCtx = 0;
  private startAt = 0;
  private frozen = 0;
  /** Smoothed difference between the audio clock and performance.now(), in seconds. */
  private drift: number | null = null;
  playing = false;

  /** Must be called from a tap or click the first time (browser autoplay rules). */
  async unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext({ latencyHint: 'interactive' });
      this.ctx = ctx;
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.72;
      this.musicBus.connect(this.analyser);
      this.musicBus.connect(ctx.destination);
      this.sfxBus.connect(ctx.destination);
      this.applyVolume();
      for (const name of Object.keys(SFX) as Sfx[]) {
        const bus = makeBus(name === 'cheer' ? 2.2 : name === 'fever' ? 1.4 : 0.5);
        SFX[name](bus);
        const buf = ctx.createBuffer(2, bus.L.length, SR);
        buf.copyToChannel(bus.L as Float32Array<ArrayBuffer>, 0);
        buf.copyToChannel(bus.R as Float32Array<ArrayBuffer>, 1);
        this.sounds.set(name, buf);
      }
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  applyVolume() {
    if (!this.ctx) return;
    this.musicBus.gain.value = save.settings.music ** 1.5;
    this.sfxBus.gain.value = save.settings.sfx ** 1.5 * 1.1;
  }

  load(id: string): Promise<AudioBuffer> {
    let job = this.cache.get(id);
    if (!job) {
      job = fetch(`${import.meta.env.BASE_URL}songs/${id}/audio.flac`)
        .then((r) => {
          if (!r.ok) throw new Error(`Could not load ${id} (${r.status})`);
          return r.arrayBuffer();
        })
        .then((b) => this.ctx!.decodeAudioData(b));
      job.catch(() => this.cache.delete(id));
      this.cache.set(id, job);
      // Decoded songs are large; keep the two most recent, plus the short menu theme.
      for (const key of [...this.cache.keys()].filter((k) => k !== 'menu').slice(0, -2)) this.cache.delete(key);
    }
    return job;
  }

  /** Start music so that `delay` seconds from now the song is at `at` seconds. */
  play(buffer: AudioBuffer, at = 0, delay = 0.05, o: { gain?: number; fadeIn?: number; loop?: boolean } = {}) {
    this.stop();
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    const fade = ctx.createGain();
    src.buffer = buffer;
    // The song clock keeps counting up across repeats.
    src.loop = o.loop ?? false;
    src.connect(fade).connect(this.musicBus);
    this.startCtx = ctx.currentTime + delay;
    this.startAt = at;
    const g = o.gain ?? 1;
    if (o.fadeIn) {
      fade.gain.setValueAtTime(0.0001, this.startCtx);
      fade.gain.linearRampToValueAtTime(g, this.startCtx + o.fadeIn);
    } else fade.gain.value = g;
    src.start(this.startCtx, at);
    this.source = src;
    this.fade = fade;
    this.playing = true;
  }

  stop(fadeOut = 0.03) {
    this.frozen = this.songTime();
    this.playing = false;
    if (!this.source || !this.fade || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.fade.gain.cancelScheduledValues(now);
    this.fade.gain.setValueAtTime(this.fade.gain.value, now);
    this.fade.gain.linearRampToValueAtTime(0, now + fadeOut);
    this.source.stop(now + fadeOut + 0.02);
    this.source = null;
  }

  /** Tape-stop effect for running out of HP. The song clock freezes at once. */
  windDown(seconds = 0.9) {
    this.frozen = this.songTime();
    this.playing = false;
    if (!this.source || !this.fade || !this.ctx) return;
    const now = this.ctx.currentTime;
    this.source.playbackRate.setValueAtTime(1, now);
    this.source.playbackRate.linearRampToValueAtTime(0.08, now + seconds);
    this.fade.gain.setValueAtTime(this.fade.gain.value, now);
    this.fade.gain.linearRampToValueAtTime(0, now + seconds);
    this.source.stop(now + seconds + 0.05);
    this.source = null;
  }

  /** Audio-clock time being heard at a performance.now() timestamp, without calibration. */
  heardAt(perf = performance.now()) {
    return perf / 1000 + (this.drift ?? 0) - this.latency;
  }

  /** Call once per frame to keep the clock mapping fresh. */
  sync() {
    if (!this.ctx) return;
    const d = this.ctx.currentTime - performance.now() / 1000;
    if (this.drift === null || Math.abs(d - this.drift) > 0.05) this.drift = d;
    else this.drift += (d - this.drift) * 0.05;
  }

  get latency() {
    const c = this.ctx;
    if (!c) return 0;
    return Math.min(0.35, Math.max(0, c.outputLatency || c.baseLatency || 0));
  }

  /** Song position being heard at a given performance.now() timestamp, calibration included. */
  songTime(perf = performance.now()) {
    if (!this.playing || this.drift === null) return this.frozen;
    return perf / 1000 + this.drift - this.latency - this.startCtx + this.startAt - save.settings.offset / 1000;
  }

  sfx(name: Sfx, o: { gain?: number; rate?: number; pan?: number; at?: number } = {}) {
    const buf = this.sounds.get(name);
    if (!buf || !this.ctx || this.ctx.state !== 'running') return;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = o.rate ?? 1;
    const g = this.ctx.createGain();
    g.gain.value = o.gain ?? 1;
    const p = this.ctx.createStereoPanner();
    p.pan.value = o.pan ?? 0;
    src.connect(g).connect(p).connect(this.sfxBus);
    src.start(o.at ?? 0);
  }
}

export const audio = new AudioEngine();
