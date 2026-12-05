/**
 * Film conductor: one clock for picture, narration and captions.
 *
 * Every scene runs through the same four steps, driven by what the audio is really doing:
 *
 *   lead      the scene's picture is on screen (its incoming transition plays); no voice yet
 *   speaking  the narration file plays; scene time = lead + audio.currentTime
 *   tail      narration has ended (the element's `ended` event); the picture rests for a beat
 *   next      only once the next scene's narration is downloaded and measured
 *
 * There are no timers that guess how long speech lasts. Pausing stops the audio element and the picture together and
 * resuming continues from the same word. The conductor lives outside React, so re-renders cannot restart narration.
 *
 * Caption-led scenes (`silent`, the six-stage master presentation) have no narration at all: in their 'speaking' step
 * the conductor's own clock runs for the scene's fixed caption length, and the timed caption phrases are shown.
 */
import { globalAudioManager, PreparedNarration } from '../../services/globalAudioManager';
import { primeLipSync } from '../../mascot/lipSync';
import { CaptionPhrase } from '../../types/visitor';

export interface ConductorScene {
  id: string;
  /** spoken text for the live-speech fallback */
  spoken: string;
  /** on-screen text when no timed phrases exist */
  caption: string;
  audioUrl?: string;
  phrases?: CaptionPhrase[];
  /** estimated seconds of narration, used only until the real file is known */
  estimate: number;
  /** length of the incoming transition, so the new picture has arrived before the voice starts */
  transitionIn: number;
  /** captions only, nothing spoken: the scene lasts lead + `estimate` + rest, timed by the conductor's clock */
  silent?: boolean;
}

export interface NarrationInfo {
  audioUrl?: string;
  phrases?: CaptionPhrase[];
  failed?: boolean;
}

export type FilmMode = 'lead' | 'starting' | 'speaking' | 'tail' | 'done';

export interface FilmFrame {
  idx: number;
  /** scene time in seconds */
  t: number;
  /** scene length in seconds (lead + narration + tail) */
  D: number;
  mode: FilmMode;
  /** seconds into the narration, or null when nothing is being said */
  said: number | null;
  /** waiting for this scene's narration to be recorded */
  waiting: boolean;
  blocked: boolean;
  paused: boolean;
  /** caption while live fallback speech is used */
  liveCaption: string | null;
}

interface Ready {
  audio: PreparedNarration | null; // null: no file can be had, use live speech
  phrases: CaptionPhrase[];
  silent?: boolean; // captions only: the clock, not a voice, carries the scene
}

export interface ConductorOptions {
  scenes: ConductorScene[];
  /** ask the backend which narration files exist by now */
  poll?: () => Promise<NarrationInfo[]>;
  onScene?: (idx: number) => void;
  onComplete?: () => void;
  onFrame?: (f: FilmFrame) => void;
}

/** after the voice ends the picture rests while the gateway opens (levels.ts GATE_TAIL); only then the cut */
const TAIL = 0.8;
const FINAL_TAIL = 1.5; // the closing lock-up rests briefly after the last word; then the feedback form opens
const WAIT_LIMIT_MS = 45000;

export class FilmConductor {
  private o: ConductorOptions;
  private idx = 0;
  private mode: FilmMode = 'lead';
  private clock = 0; // seconds in lead or tail
  private said = 0;
  private liveMode = false;
  private silentMode = false;
  /** automatic progression (default); when off, each scene holds on its last frame until the presenter moves on */
  private auto = true;
  private held = false;
  private liveCaption: string | null = null;
  private paused = false;
  private blocked = false;
  private resumeAt: number | null = null; // narration was interrupted by other audio at this time
  private run = 0; // invalidates callbacks of scenes we have left
  private raf = 0;
  private last = 0;
  private enteredAt = 0; // when the current scene was entered (performance.now)
  private disposed = false;
  private completed = false;
  private polling: Promise<NarrationInfo[]> | null = null;
  private ready = new Map<number, Promise<Ready>>();
  private got = new Map<number, Ready>();
  /** what actually happened, for diagnostics and QA */
  readonly log: { at: number; ev: string; scene: number; said?: number }[] = [];

  constructor(o: ConductorOptions) {
    this.o = o;
  }

  start(idx = 0) {
    this.last = performance.now();
    this.enter(idx);
    const loop = () => {
      if (this.disposed) return;
      this.tick();
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  dispose() {
    this.disposed = true;
    this.run++;
    cancelAnimationFrame(this.raf);
    globalAudioManager.stopNarration();
  }

  // -------------------------------------------------------------- controls

  isPaused() {
    return this.paused;
  }

  isAuto() {
    return this.auto;
  }

  /** manual (false): the current scene and every later one hold on their last frame; automatic (true) carries on from
   *  exactly where the film is (a held scene moves to the next one, nothing is skipped) */
  setAuto(on: boolean) {
    if (this.auto === on) return;
    this.auto = on;
    this.note(on ? 'auto' : 'manual');
    this.emit();
  }

  /** held on the last frame of a scene, waiting for the presenter */
  isHeld() {
    return this.held;
  }

  pause() {
    if (this.paused || this.mode === 'done') return;
    this.paused = true;
    this.note('pause');
    if ((this.mode === 'speaking' || this.mode === 'starting') && !this.silentMode) globalAudioManager.pauseNarration();
    this.emit();
  }

  resume() {
    if (!this.paused && !this.blocked) return;
    this.paused = false;
    this.blocked = false;
    this.last = performance.now();
    this.note('resume');
    if ((this.mode === 'speaking' || this.mode === 'starting') && !this.silentMode) {
      if (this.resumeAt !== null) this.speak(this.resumeAt);
      else globalAudioManager.resumeNarration();
    }
    this.emit();
  }

  goto(idx: number) {
    const i = Math.max(0, Math.min(this.o.scenes.length - 1, idx));
    this.paused = false;
    this.enter(i);
  }

  next() {
    if (this.idx >= this.o.scenes.length - 1) this.finish();
    else this.goto(this.idx + 1);
  }

  prev() {
    this.goto(this.idx - 1);
  }

  /** Multi-screen: put a caption-led film at scene `i`, `t` seconds in (the shared presentation clock says where the
   *  film is; a screen that joins late or reloads continues from there instead of restarting). Keeps pause state. */
  seek(i: number, t: number) {
    const idx = Math.max(0, Math.min(this.o.scenes.length - 1, i));
    const sc = this.o.scenes[idx];
    if (idx !== this.idx || this.mode === 'done') this.enter(idx);
    const lead = this.leadOf(idx);
    const r = this.got.get(idx);
    if (!sc.silent || !r) {
      // narrated films and not-yet-prepared scenes only go back to their lead (the next sync places them exactly)
      this.mode = 'lead';
      this.clock = Math.min(Math.max(0, t), lead);
    } else if (t < lead) {
      this.mode = 'lead';
      this.clock = Math.max(0, t);
      this.silentMode = false;
    } else if (t < lead + sc.estimate) {
      this.run++;
      this.mode = 'speaking';
      this.silentMode = true;
      this.said = t - lead;
    } else {
      this.run++;
      this.mode = 'tail';
      this.silentMode = true;
      this.said = sc.estimate;
      this.clock = Math.min(t - lead - sc.estimate, this.tailOf(idx));
    }
    this.held = false;
    this.last = performance.now();
    this.emit();
  }

  /** a scene's planned length before anything is measured (caption-led films: exact) */
  static plannedDuration(scenes: ConductorScene[], i: number) {
    const sc = scenes[i];
    const tin = sc?.transitionIn || 0;
    const lead = i === 0 || !tin ? 0.3 : Math.max(0.3, tin * 0.8 + 0.05);
    return lead + (sc?.estimate ?? 8) + (i === scenes.length - 1 ? FINAL_TAIL : TAIL);
  }

  // -------------------------------------------------------------- frame

  /** picture before voice: scene 1's voice starts with the opening mark (0.3 s); later voices start while the
   *  gateway cut is finishing (80 % of it), so the new picture is there without a silent wait */
  leadOf(i: number) {
    const tin = this.o.scenes[i]?.transitionIn || 0;
    return i === 0 || !tin ? 0.3 : Math.max(0.3, tin * 0.8 + 0.05);
  }

  durationOf(i: number) {
    const d = this.got.get(i)?.audio?.duration ?? this.o.scenes[i]?.estimate ?? 8;
    return this.leadOf(i) + d + this.tailOf(i);
  }

  phrasesOf(i: number): CaptionPhrase[] {
    return this.got.get(i)?.phrases ?? [];
  }

  private tailOf(i: number) {
    return i === this.o.scenes.length - 1 ? FINAL_TAIL : TAIL;
  }

  frame(): FilmFrame {
    const lead = this.leadOf(this.idx);
    const nar = this.narrationLength();
    const t =
      this.mode === 'lead'
        ? Math.min(this.clock, lead)
        : this.mode === 'starting'
          ? lead + (this.resumeAt ?? 0)
          : this.mode === 'speaking'
            ? lead + this.said
            : lead + nar + this.clock;
    return {
      idx: this.idx,
      t,
      D: this.durationOf(this.idx),
      mode: this.mode,
      said: this.mode === 'speaking' ? this.said : this.mode === 'tail' ? nar + this.clock : null,
      waiting: (this.mode === 'lead' && this.clock >= lead && !this.got.has(this.idx)) || (this.mode === 'tail' && this.clock > this.tailOf(this.idx) + 0.8),
      blocked: this.blocked,
      paused: this.paused,
      liveCaption: this.liveMode ? this.liveCaption : null,
    };
  }

  private narrationLength() {
    if (this.silentMode) return this.o.scenes[this.idx].estimate;
    return this.liveMode ? this.said : this.got.get(this.idx)?.audio?.duration ?? this.said;
  }

  private tick() {
    const now = performance.now();
    // lead and rest follow real elapsed time: one slow frame (a level's first render) must not delay the voice;
    // only a suspended tab (> 2 s) is not counted
    // Round 15: a scene's first frames build its picture (backdrops, 3D layers); a stall there must not jump the clock
    // past its first words, so for the first 2 s a frame counts at most 0.25 s (picture and voice wait together; on a
    // multi-screen display the shared clock still places the film)
    const cap = now - this.enteredAt < 2000 ? 0.25 : 2;
    const dt = Math.min(cap, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    if (this.paused || this.blocked || this.mode === 'done') return;

    if (this.mode === 'lead') {
      this.clock += dt;
      if (this.clock >= this.leadOf(this.idx) && this.got.has(this.idx)) this.speak();
    } else if (this.mode === 'speaking') {
      if (this.silentMode) {
        // captions only: the scene's own clock; it reaches the rest exactly at the caption length
        this.said = Math.min(this.o.scenes[this.idx].estimate, this.said + dt);
        if (this.said >= this.o.scenes[this.idx].estimate) {
          this.note('captions-end');
          this.toTail();
        }
      } else if (this.liveMode) {
        if (globalAudioManager.getState() === 'PLAYING') this.said += dt;
      } else {
        const at = globalAudioManager.getNarrationTime();
        if (at !== null) this.said = at;
      }
    } else if (this.mode === 'tail') {
      this.clock += dt;
      if (this.clock >= this.tailOf(this.idx)) {
        if (!this.auto) {
          // manual: rest on the scene's last frame until the presenter moves on
          this.clock = this.tailOf(this.idx);
          if (!this.held) {
            this.held = true;
            this.note('held');
          }
        } else if (this.idx >= this.o.scenes.length - 1) this.finish();
        else if (this.got.has(this.idx + 1)) this.enter(this.idx + 1);
        else void this.prepare(this.idx + 1);
      }
    }
    this.emit();
  }

  // -------------------------------------------------------------- scene steps

  private enter(i: number) {
    this.run++;
    globalAudioManager.stopNarration();
    this.idx = i;
    this.mode = 'lead';
    this.clock = 0;
    this.said = 0;
    this.liveMode = false;
    this.silentMode = false;
    this.held = false;
    this.liveCaption = null;
    this.resumeAt = null;
    this.blocked = false;
    this.completed = false;
    this.last = performance.now();
    this.enteredAt = this.last;
    this.note('scene');
    void this.prepare(i);
    void this.prepare(i + 1);
    void this.prepare(i + 2);
    this.o.onScene?.(i);
    this.emit();
  }

  private speak(startAt = 0) {
    const r = this.got.get(this.idx);
    if (!r) return;
    const run = ++this.run;
    const mine = () => run === this.run && !this.disposed;
    this.mode = 'starting';
    if (r.silent) {
      // nothing to say: the captions start at once and the conductor's clock carries the scene
      this.silentMode = true;
      this.liveMode = false;
      this.mode = 'speaking';
      this.said = startAt;
      this.note('captions');
      return;
    }
    this.note('speak'); // asked to play (the 'voice' event follows when it is audible)
    if (!r.audio) return this.speakLive(run);
    this.liveMode = false;
    globalAudioManager.playNarration(
      this.o.scenes[this.idx].id,
      r.audio,
      {
        onPlaying: () => {
          if (!mine()) return;
          this.mode = 'speaking';
          this.resumeAt = null;
          this.blocked = false;
          this.note('voice');
        },
        onEnded: () => {
          if (!mine()) return;
          this.said = r.audio!.duration;
          this.note('voice-end');
          this.toTail();
        },
        onBlocked: () => {
          if (!mine()) return;
          this.blocked = true;
          this.note('blocked');
          this.emit();
        },
        onError: (e) => {
          if (!mine()) return;
          this.note('audio-error');
          console.warn('[Film] narration file failed, speaking live:', e);
          this.speakLive(++this.run);
        },
        onInterrupted: (at, reason) => {
          if (!mine()) return;
          // other audio took over (e.g. a voice test): hold the film here and continue from this word on resume
          this.resumeAt = at;
          this.mode = 'starting';
          this.paused = true;
          this.note(`interrupted:${reason}`);
          this.emit();
        },
      },
      startAt,
    );
  }

  /** No narration file can be had (voice engine unavailable): speak the text, and let the speech end the scene. */
  private speakLive(run: number) {
    const mine = () => run === this.run && !this.disposed;
    const sc = this.o.scenes[this.idx];
    this.liveMode = true;
    this.mode = 'speaking';
    this.note('live-voice');
    if (globalAudioManager.isMuteActive()) {
      // muted and no file: hold the scene for its estimated narration with the text on screen
      this.liveCaption = sc.caption;
      const began = performance.now();
      const wait = () => {
        if (!mine()) return;
        if (!this.paused) this.said = Math.max(this.said, Math.min(sc.estimate, (performance.now() - began) / 1000));
        if (this.said >= sc.estimate) this.toTail();
        else window.setTimeout(wait, 100);
      };
      wait();
      return;
    }
    void globalAudioManager.speak(sc.spoken, {
      category: 'cinematic',
      screenId: 'PRESENTATION',
      onSentenceStart: (s, i, n) => {
        if (!mine()) return;
        const shown = sc.caption.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) || [];
        this.liveCaption = shown.length === n ? shown[i].trim() : s;
      },
      onComplete: () => {
        if (!mine()) return;
        this.note('voice-end');
        this.toTail();
      },
      onError: () => {
        if (!mine()) return;
        this.note('audio-error');
        this.toTail();
      },
    });
  }

  private toTail() {
    this.mode = 'tail';
    this.clock = 0;
    this.emit();
  }

  private finish() {
    if (this.completed) return;
    this.completed = true;
    this.run++;
    globalAudioManager.stopNarration();
    this.mode = 'done';
    this.note('complete');
    this.emit();
    this.o.onComplete?.();
  }

  // -------------------------------------------------------------- narration files

  private prepare(i: number): Promise<Ready> | null {
    const sc = this.o.scenes[i];
    if (!sc) return null;
    const known = this.ready.get(i);
    if (known) return known;
    const job = this.fetchNarration(i).then((r) => {
      this.got.set(i, r);
      if (r.audio) primeLipSync(r.audio.src);
      return r;
    });
    this.ready.set(i, job);
    return job;
  }

  private async fetchNarration(i: number): Promise<Ready> {
    const sc = this.o.scenes[i];
    if (sc.silent) return { audio: null, phrases: sc.phrases || [], silent: true };
    const began = Date.now();
    for (;;) {
      if (this.disposed) return { audio: null, phrases: [] };
      let info: NarrationInfo = { audioUrl: sc.audioUrl, phrases: sc.phrases };
      if (!info.audioUrl && this.o.poll) {
        try {
          this.polling = this.polling || this.o.poll().finally(() => (this.polling = null));
          const all = await this.polling;
          info = all[i] || info;
          all.forEach((n, k) => {
            if (n.audioUrl && this.o.scenes[k]) {
              this.o.scenes[k].audioUrl = n.audioUrl;
              this.o.scenes[k].phrases = n.phrases;
            }
          });
        } catch {
          /* not reachable right now: try again below */
        }
      }
      if (info.audioUrl) {
        try {
          const audio = await globalAudioManager.prepareNarration(info.audioUrl);
          return { audio, phrases: info.phrases || [] };
        } catch (e) {
          console.warn('[Film] narration download failed:', e);
          if (Date.now() - began > 6000) return { audio: null, phrases: [] };
        }
      } else if (!this.o.poll || info.failed || Date.now() - began > WAIT_LIMIT_MS) {
        return { audio: null, phrases: [] };
      }
      await new Promise((r) => setTimeout(r, 500));
    }
  }

  private emit() {
    if (!this.disposed) this.o.onFrame?.(this.frame());
  }

  private note(ev: string) {
    this.log.push({ at: Math.round(performance.now()) / 1000, ev, scene: this.idx, said: Math.round(this.said * 100) / 100 });
    if (this.log.length > 400) this.log.shift();
  }
}
