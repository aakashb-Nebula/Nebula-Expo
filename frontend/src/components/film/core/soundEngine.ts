/**
 * Film sound: music bed, industry ambience and effects, mixed under the voice.
 *
 *   music ─┐
 *   amb  ──┼─ duck ─┐
 *   fx   ──── fxDuck ┴─ master ─ limiter ─ speakers          (the voice itself is an <audio> element, untouched)
 *
 * Rules the rest of the app relies on:
 *  - one music source and one ambience source at a time; starting another replaces the first, never adds to it;
 *  - pausing fades the beds and silences effects; resuming brings the same source back (nothing is started twice);
 *  - leaving the film stops every source for real. The AudioContext is never suspended with live sources in it, which
 *    used to freeze the old film's music and play it again on top of the next film;
 *  - while any narration is audible, music, ambience and effects are ducked.
 *
 * The sounds are rendered by frontend/scripts/build_film_audio.py (public/audio/*.ogg).
 */
import { globalAudioManager } from '../../../services/globalAudioManager';

const DB = (d: number) => Math.pow(10, d / 20);

/** levels under a voice of about -18 dBFS; the files are -24 (music) and -30 (ambience) dBFS RMS, effects peak at -6 */
const MUSIC = DB(-7);
const AMB = DB(-8);
const FX = DB(-10);
const DUCK = DB(-8); // music and ambience while the voice speaks
const FX_DUCK = DB(-13);

/** one second of wrap is written on both sides of every bed, so looping inside it has no seam */
const PAD = 1;

/** cue names used by the Presentation Director and the screens → [file, gain in dB relative to the effects level] */
const CUES: Record<string, [string, number]> = {
  whoosh: ['fx_whoosh', -3],
  riser: ['fx_riser', -5],
  impact: ['fx_impact', 0],
  hit: ['fx_soft', -1],
  stamp: ['fx_stamp', -3],
  scan: ['fx_scan', -9],
  blip: ['fx_tick', -6],
  tick: ['fx_tick', -6],
  ping: ['fx_ping', -11],
  send: ['fx_tick', -6],
  suck: ['fx_gather', -6],
  swell: ['fx_swell', -5],
  reveal: ['fx_reveal', -4],
  mech: ['fx_mech', -9],
  identify: ['fx_identify', -4],
  confirm: ['fx_confirm', -4],
  close: ['fx_close', -3],
};

const AMBIENCE: Record<string, string> = {
  fluid: 'amb_water',
  foundry: 'amb_plant',
  machining: 'amb_plant',
  electrical: 'amb_plant',
  textile: 'amb_mill',
  healthcare: 'amb_clinical',
  software: 'amb_office',
  logistics: 'amb_port',
  agri: 'amb_outdoor',
  construction: 'amb_outdoor',
  retail: 'amb_office',
  hospitality: 'amb_office',
  education: 'amb_office',
  agency: 'amb_office',
  enterprise: 'amb_office',
};

interface Bed {
  name: string;
  src: AudioBufferSourceNode;
  gain: GainNode;
}

class FilmSound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private duck!: GainNode;
  private fxDuck!: GainNode;
  private muted = false;
  private voice = false;
  private beds: { music: Bed | null; amb: Bed | null } = { music: null, amb: null };
  /** what should be playing; a bed whose file arrives late only starts if it is still wanted */
  private want: { music: string | null; amb: string | null } = { music: null, amb: null };
  private bedsOn = false;
  private shots = new Set<{ src: AudioBufferSourceNode; gain: GainNode; name: string }>();
  private buffers = new Map<string, Promise<AudioBuffer | null>>();
  private run = 0;

  constructor() {
    globalAudioManager.subscribe({ onStateChange: (s) => this.setVoice(s === 'PLAYING') });
  }

  private open(): AudioContext | null {
    if (!this.ctx) {
      const C = window.AudioContext || (window as any).webkitAudioContext;
      if (!C) return null;
      const ctx: AudioContext = new C();
      this.ctx = ctx;
      const limiter = ctx.createDynamicsCompressor();
      limiter.threshold.value = -12;
      limiter.ratio.value = 8;
      limiter.attack.value = 0.004;
      limiter.release.value = 0.25;
      this.master = ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 1;
      this.duck = ctx.createGain();
      this.duck.gain.value = this.voice ? DUCK : 1;
      this.fxDuck = ctx.createGain();
      this.fxDuck.gain.value = this.voice ? FX_DUCK : 1;
      this.duck.connect(this.master);
      this.fxDuck.connect(this.master);
      this.master.connect(limiter);
      limiter.connect(ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private ramp(p: AudioParam, to: number, sec: number) {
    const now = this.ctx!.currentTime;
    p.cancelScheduledValues(now);
    p.setValueAtTime(p.value, now);
    p.linearRampToValueAtTime(to, now + Math.max(0.01, sec));
  }

  private load(name: string): Promise<AudioBuffer | null> {
    let job = this.buffers.get(name);
    if (!job) {
      job = fetch(`/audio/${name}.ogg`)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
        .then((b) => this.ctx!.decodeAudioData(b))
        .catch((e) => {
          console.warn('[FilmSound] sound unavailable:', name, e);
          this.buffers.delete(name);
          return null;
        });
      this.buffers.set(name, job);
    }
    return job;
  }

  // -------------------------------------------------------------- mix

  setMuted(m: boolean) {
    this.muted = m;
    if (this.ctx) this.ramp(this.master.gain, m ? 0 : 1, 0.2);
  }

  /** narration started or stopped being audible: duck quickly, come back gently */
  private setVoice(on: boolean) {
    if (on === this.voice) return;
    this.voice = on;
    if (!this.ctx) return;
    this.ramp(this.duck.gain, on ? DUCK : 1, on ? 0.18 : 0.9);
    this.ramp(this.fxDuck.gain, on ? FX_DUCK : 1, on ? 0.18 : 0.5);
  }

  // -------------------------------------------------------------- beds

  /** Start (or keep) the film's music and ambience. Calling it again with the same film only brings the level back. */
  startFilm(mood: string, world: string) {
    if (!this.open()) return;
    this.bedsOn = true;
    this.setBed('music', `music_${mood}`, MUSIC, 2.5);
    this.setBed('amb', AMBIENCE[world] || 'amb_office', AMB, 3);
    for (const c of ['whoosh', 'impact', 'swell', 'riser', 'tick', 'close']) void this.load(CUES[c][0]);
  }

  private setBed(slot: 'music' | 'amb', name: string, level: number, fade: number) {
    this.want[slot] = name;
    const cur = this.beds[slot];
    if (cur?.name === name) {
      this.ramp(cur.gain.gain, level, 0.6);
      return;
    }
    if (cur) this.kill(slot, 0.25);
    void this.load(name).then((buf) => {
      const ctx = this.ctx;
      // superseded while loading, or the film has been left: do not start
      if (!buf || !ctx || this.want[slot] !== name || this.beds[slot]) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = PAD;
      src.loopEnd = buf.duration - PAD;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain);
      gain.connect(this.duck);
      src.start(0, PAD);
      this.beds[slot] = { name, src, gain };
      this.ramp(gain.gain, this.bedsOn ? level : 0, fade);
    });
  }

  private kill(slot: 'music' | 'amb', fade: number) {
    const b = this.beds[slot];
    this.beds[slot] = null;
    if (!b || !this.ctx) return;
    this.ramp(b.gain.gain, 0, fade);
    try {
      b.src.stop(this.ctx.currentTime + fade + 0.05);
    } catch {
      /* already stopped */
    }
  }

  /** the film is paused: beds fade out (the same sources wait), effects stop */
  pauseFilm() {
    this.bedsOn = false;
    if (!this.ctx) return;
    for (const s of ['music', 'amb'] as const) if (this.beds[s]) this.ramp(this.beds[s]!.gain.gain, 0, 0.4);
    this.stopCues(0.2);
  }

  /** the film is over or left: everything stops and is released */
  stopFilm(fade = 0.8) {
    this.bedsOn = false;
    this.want = { music: null, amb: null };
    this.run++;
    this.kill('music', fade);
    this.kill('amb', fade);
    this.stopCues(Math.min(fade, 0.4));
  }

  // -------------------------------------------------------------- effects

  cue(name: string, gainDb = 0) {
    const spec = CUES[name];
    if (!spec || this.muted || globalAudioManager.isMuteActive()) return;
    const ctx = this.open();
    if (!ctx) return;
    const asked = performance.now();
    const run = this.run;
    void this.load(spec[0]).then((buf) => {
      // late (file still loading, or the browser had not allowed sound yet) or the screen was left: skip it
      if (!buf || ctx.state !== 'running' || performance.now() - asked > 400 || run !== this.run) return;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      const gain = ctx.createGain();
      gain.gain.value = FX * DB(spec[1] + gainDb);
      src.connect(gain);
      gain.connect(this.fxDuck);
      const shot = { src, gain, name };
      this.shots.add(shot);
      src.onended = () => this.shots.delete(shot);
      src.start();
    });
  }

  /** stop effects that are still ringing (scene skipped, film paused or left) */
  stopCues(fade = 0.25) {
    if (!this.ctx) return;
    for (const s of this.shots) {
      this.ramp(s.gain.gain, 0, fade);
      try {
        s.src.stop(this.ctx.currentTime + fade + 0.02);
      } catch {
        /* already ended */
      }
    }
    this.shots.clear();
  }

  /** what is sounding now (tests and diagnostics) */
  layers() {
    return { music: this.beds.music?.name ?? null, amb: this.beds.amb?.name ?? null, effects: [...this.shots].map((s) => s.name), voice: this.voice, ducked: this.ctx ? +this.duck.gain.value.toFixed(3) : 1, state: this.ctx?.state ?? 'none' };
  }

  // -------------------------------------------------------------- names used elsewhere in the app

  playCue(type: string) {
    this.cue(type);
  }
  playWhoosh() {
    this.cue('whoosh');
  }
  playImpact() {
    this.cue('impact');
  }
  playLaserScan() {
    this.cue('scan');
  }
  stopAll() {
    this.stopFilm(0.5);
  }
}

export const soundEngine = new FilmSound();

if (typeof window !== 'undefined') (window as any).__NEBULA_SOUND__ = soundEngine;
