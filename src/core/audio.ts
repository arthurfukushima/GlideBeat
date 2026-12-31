// Audio playback and the song clock. Every moving part of the game reads time from here.

import { makeBus, SR } from '../music/dsp.ts';
import { POWERS, SECONDS, SFX, type Sfx } from '../music/sfx.ts';
import { FACTORY, save, type Settings } from './store.ts';

const loudness = ({ music, sfx }: Pick<Settings, 'music' | 'sfx'>) => ({ music: music ** 1.5, sfx: sfx ** 1.5 * 1.1 });

class AudioEngine {
  ctx: AudioContext | null = null;
  analyser: AnalyserNode | null = null;
  /** What plays, before and after the volume settings. */
  private musicIn!: GainNode;
  private sfxIn!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  /** Everything on its way into a video, while one is made. */
  private tape: { nodes: AudioNode[]; hush: ConstantSourceNode; out: MediaStreamAudioDestinationNode } | null = null;
  private sounds = new Map<Sfx, AudioBuffer>();
  private cache = new Map<string, Promise<AudioBuffer>>();
  /** Files fetched before there was a context to decode them. Null if that failed. */
  private ahead = new Map<string, Promise<ArrayBuffer | null>>();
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
      this.musicIn = ctx.createGain();
      this.sfxIn = ctx.createGain();
      this.musicBus = ctx.createGain();
      this.sfxBus = ctx.createGain();
      this.musicIn.connect(this.musicBus);
      this.sfxIn.connect(this.sfxBus);
      this.analyser = ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.72;
      this.musicBus.connect(this.analyser);
      this.musicBus.connect(ctx.destination);
      this.sfxBus.connect(ctx.destination);
      this.applyVolume();
      for (const name of Object.keys(SFX) as Sfx[]) if (!POWERS.includes(name)) this.make(name);
    }
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  /** Gets the sounds of a boss battle ready. Call it while the song loads. */
  armPowers() {
    for (const name of POWERS) if (!this.sounds.has(name)) this.make(name);
  }

  private make(name: Sfx) {
    const bus = makeBus(SECONDS[name] ?? 0.5);
    SFX[name](bus);
    const buf = this.ctx!.createBuffer(2, bus.L.length, SR);
    buf.copyToChannel(bus.L as Float32Array<ArrayBuffer>, 0);
    buf.copyToChannel(bus.R as Float32Array<ArrayBuffer>, 1);
    this.sounds.set(name, buf);
  }

  applyVolume() {
    if (!this.ctx) return;
    const { music, sfx } = loudness(save.settings);
    this.musicBus.gain.value = music;
    this.sfxBus.gain.value = sfx;
  }

  /**
   * A second way out, for a video. It is as loud as the settings are at first, so the video has sound even if the
   * player has none. Until `stopTape` the song clock is that of the video: what plays now is heard now.
   */
  startTape() {
    this.stopTape();
    const ctx = this.ctx!, out = ctx.createMediaStreamDestination(), { music, sfx } = loudness(FACTORY);
    // Sounds of the menu that still ring have the old way out to themselves.
    this.sfxIn = ctx.createGain();
    this.sfxIn.connect(this.sfxBus);
    const nodes = ([[this.musicIn, music], [this.sfxIn, sfx]] as const).map(([from, level]) => {
      const gain = ctx.createGain();
      gain.gain.value = level;
      from.connect(gain).connect(out);
      return gain;
    });
    // While nothing plays, a browser may record nothing at all, instead of silence.
    const hush = ctx.createConstantSource();
    hush.offset.value = 0;
    hush.connect(out);
    hush.start();
    this.tape = { nodes, hush, out };
    return out.stream;
  }

  stopTape() {
    if (!this.tape) return;
    const [music, sfx] = this.tape.nodes;
    this.musicIn.disconnect(music);
    this.sfxIn.disconnect(sfx);
    this.tape.hush.stop();
    for (const track of this.tape.out.stream.getTracks()) track.stop();
    this.tape = null;
  }

  private async fetch(id: string) {
    const r = await fetch(`${import.meta.env.BASE_URL}songs/${id}/audio.flac`);
    if (!r.ok) throw new Error(`Could not load ${id} (${r.status})`);
    return r.arrayBuffer();
  }

  /** Fetches a song before the first tap, when it can't be decoded yet. If that fails, `load` simply fetches it again. */
  fetchAhead(id: string) {
    if (!this.ahead.has(id)) this.ahead.set(id, this.fetch(id).catch(() => null));
  }

  load(id: string): Promise<AudioBuffer> {
    let job = this.cache.get(id);
    if (!job) {
      const ahead = this.ahead.get(id) ?? Promise.resolve(null);
      // Decoding uses the bytes up, so they are good for one time only.
      this.ahead.delete(id);
      job = ahead.then((b) => b ?? this.fetch(id)).then((b) => this.ctx!.decodeAudioData(b));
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
    src.connect(fade).connect(this.musicIn);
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

  /** Tape-stop effect for running out of energy or HP. The song clock freezes at once. */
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

  /** Plays a sound in a moment, and returns when that will be, as a performance.now() timestamp. */
  cue(name: Sfx, delay: number) {
    const at = this.ctx!.currentTime + delay;
    this.sfx(name, { at });
    return (at - this.drift!) * 1000;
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

  /** Song position being heard at a given performance.now() timestamp, calibration included. A video has no ears and no headphones. */
  songTime(perf = performance.now()) {
    if (!this.playing || this.drift === null) return this.frozen;
    const late = this.tape ? 0 : this.latency + save.settings.offset / 1000;
    return perf / 1000 + this.drift - late - this.startCtx + this.startAt;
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
    src.connect(g).connect(p).connect(this.sfxIn);
    src.start(o.at ?? 0);
  }
}

export const audio = new AudioEngine();
