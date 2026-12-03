/**
 * Industry footage for the company films: real photographs and films (public/footage, built by
 * scripts/build_footage.py from openly licensed sources), chosen for the company's industry and drawn into the canvas.
 *
 * The narration stays the only clock. A shot is asked for at a film time; the reel keeps the matching <video> near that
 * time and simply draws its current frame, so footage can never delay, stretch or interrupt the narration. While a clip
 * is not ready its still is drawn.
 */
import manifest from './footage.json';
import { W, H, clamp, hash, label, rgba, tw, vignette } from './core';
import { FilmPlan, Pal } from './types';

export interface Shot {
  id: string;
  kind: 'video' | 'photo' | 'twin';
  worlds: string[];
  tags: string[];
  use: string;
  /** a narrow subject (a quarry, an airport, a coconut farm): shown only to companies whose own words name it */
  only?: boolean;
  dur: number;
  credit: string;
  licence: string;
  licence_url?: string;
  page: string;
  title: string;
}

type Ctx = CanvasRenderingContext2D;
export const SHOTS: Shot[] = (manifest as { shots: Shot[] }).shots;
const BY_ID = new Map(SHOTS.map((s) => [s.id, s]));
const url = (id: string, ext: 'mp4' | 'jpg') => `/footage/${id}.${ext}`;

/** what a step of the business looks like, when the company's own industry shots do not show it */
const STEP_SHOTS: [RegExp, string[]][] = [
  [/mining|\bmines?\b|quarr|earth ?mov|\bores?\b/, ['ore_yard', 'quarry_plant', 'tipper']],
  [/engineering procurement|epc|install|project|site|erect|construct/, ['scaffold_team', 'survey_frame', 'rebar_hands']],
  [/metal|steel|fabricat/, ['slab_caster', 'arc_weld', 'workshop_welder', 'heavy_industry']],
  [/melt|pour|mould|mold|core shop|casting|furnace/, ['melt_crane', 'steelworks_ladle', 'slab_caster', 'melt_glow', 'heavy_industry']],
  [/biomedical|medical equipment/, ['imaging_suite', 'treatment_room', 'operating_room']],
  [/travel|tour|ticket|visa|passenger|booking|holiday/, ['airport_walk', 'coach', 'airport_hall']],
  [/corporate|strateg|acqui|business development|management|leadership|govern/, ['conference', 'strategy_talk', 'lounge_office']],
  [/research|r ?& ?d|design|engineering|product development|innovation/, ['design_hand', 'two_screens', 'keyboard_hands']],
  [/customer|support|service|client|consult|care desk|help/, ['strategy_talk', 'meeting_table', 'note_taking']],
  [/sales|market|brand|business development/, ['meeting_table', 'strategy_talk', 'lounge_office']],
  [/distribut|logistic|dispatch|export|supply|shipping|import|proof of delivery/, ['container_yard', 'forklift', 'port_approach']],
  [/warehous|packag|packing|inventor|stor(e|age)|procure|purchas|sourc/, ['warehouse_aisle', 'warehouse_racks']],
  [/train|learn|academ|teach|course/, ['computer_lab', 'students_laptops', 'classroom']],
  [/software|sprint|backlog|release|digital|platform|app\b|cloud|data|\bit\b|erp|sap|product studio/, ['code_monitor', 'laptop_coding', 'two_screens', 'code_lines', 'control_desk']],
  [/fleet|transport|truck|haul/, ['container_yard', 'freight_train', 'tipper']],
  [/financ|account|billing|invoice|claim|fees|audit|legal|compliance|admin|hr\b|recruit/, ['note_taking', 'keyboard_hands', 'conference']],
  [/weld|fabricat/, ['workshop_welder', 'arc_weld']],
];

/** shots that show things being made */
const MAKING = new Set(['machine', 'machining', 'cnc', 'factory', 'operator', 'assembly', 'drilling', 'frame', 'weaving', 'loom', 'spinning', 'carding', 'sewing', 'steel', 'foundry', 'furnace', 'welding', 'fabrication', 'electronics', 'laser', 'robot', 'food', 'sorting', 'construction']);

/** does `text` contain this tag as a word (short tags exactly, longer ones also as the start of a word)? */
const says = (text: string, tag: string) => new RegExp(tag.length <= 4 ? `\\b${tag}s?\\b` : `\\b${tag}`).test(text);

const words = (s: string) => s.toLowerCase().replace(/[^a-z0-9& ]/g, ' ');

interface Clip {
  shot: Shot;
  video: HTMLVideoElement | null;
  still: HTMLImageElement;
  want: number;
  frame: number; // last frame it was drawn in
}

export class FootageReel {
  private clips = new Map<string, Clip>();
  private frame = 0;
  private live = false;
  private order: Record<string, Shot[]> = {};
  private small: HTMLCanvasElement | null = null;
  private tiny: HTMLCanvasElement | null = null;
  /** shots drawn since the last clearCredits(), for on-screen attribution */
  readonly shown = new Set<Shot>();
  readonly twin: Shot | null;
  private narrow = new Set<Shot>();

  constructor(private plan: FilmPlan) {
    const c = plan.company;
    const world = plan.direction.world;
    const text = words(
      [c.name, c.sub_industry, c.industry_label, plan.direction.hint || '', ...plan.scenes.flatMap((s) => [...(s.payload.items || []), ...(s.payload.segments || [])])].join(' '),
    );
    const seed = plan.direction.seed || hash(c.name);
    const named = (s: Shot) => s.tags.some((t) => says(text, t));
    // shots the sector library names for this sector are used even when they belong to another world
    const prefer = new Set(plan.direction.prefer || []);
    // a world without shots of its own (a mine) takes the shots that show its work, wherever they are filed
    const ALIAS: Record<string, RegExp> = { mining: /^(mining|mine|quarry|ore|crusher|haul|earthmoving|tipper)$/ };
    const all = SHOTS.filter((s) => s.worlds.includes(world) || prefer.has(s.id) || (ALIAS[world] && s.tags.some((g) => ALIAS[world].test(g))));
    const fit = all.filter((s) => !s.only || named(s) || prefer.has(s.id));
    const own = fit.filter((s) => s.kind !== 'twin').length >= 4 ? fit : all;
    const score = (s: Shot) => s.tags.reduce((n, t) => n + (says(text, t) ? 1 : 0), 0) * 3 + (s.worlds[0] === world ? 1 : 0) + (prefer.has(s.id) ? 6 : 0);
    const tie = (s: Shot) => hash(s.id + seed) % 997;
    const rank = (list: Shot[]) => [...list].sort((a, b) => score(b) - score(a) || tie(a) - tie(b));
    const twins = rank(own.filter((s) => s.kind === 'twin'));
    this.twin = twins[0] || null;
    const films = own.filter((s) => s.kind !== 'twin');
    this.narrow = new Set(films.filter((s) => s.only));
    for (const use of ['establish', 'process', 'detail', 'people', 'data', 'hero']) this.order[use] = rank(films.filter((s) => s.use === use));
    this.order.any = rank(films);
  }

  get available() {
    return this.order.any.length > 0;
  }

  /** the n-th shot of a kind for this company, falling back to its other industry shots */
  pick(use: string, n = 0): Shot | null {
    const list = this.order[use] || [];
    if (n < list.length) return list[n];
    const rest = this.order.any.filter((s) => !list.includes(s));
    return rest.length ? rest[(n - list.length) % rest.length] : list[0] || null;
  }

  /** the closing wide shot, if the industry has one */
  hero(): Shot | null {
    return (this.order.hero || [])[0] || null;
  }

  /** shots of the company's industry that the given ones have not used yet */
  unused(used: Shot[], n: number): Shot[] {
    const list = this.order.any.filter((s) => !used.includes(s));
    const people = list.filter((s) => s.use === 'people' || s.use === 'data');
    return [...people, ...list.filter((s) => !people.includes(s))].slice(0, n);
  }

  /** opening sequence of the company's world: wide, work, people, detail, in the order that suits the company best */
  sequence(n: number): Shot[] {
    const out: Shot[] = [];
    for (const u of ['establish', 'process', 'detail', 'people', 'process', 'establish', 'data']) {
      const s = (this.order[u] || []).find((x) => !out.includes(x));
      if (s) out.push(s);
      if (out.length >= n) break;
    }
    for (const s of this.order.any) {
      if (out.length >= n) break;
      if (!out.includes(s)) out.push(s);
    }
    return out;
  }

  /** one shot per business step: the company's own industry first, then a shot that shows that kind of work */
  forSteps(steps: { name: string; detail?: string }[], used: Shot[] = []): Shot[] {
    const taken = new Set(used);
    let last: Shot | undefined;
    return steps.map(({ name, detail }) => {
      const t = words(name);
      const more = words(`${name} ${detail || ''}`);
      const free = (s: Shot | undefined): s is Shot => !!s && !taken.has(s);
      const production = /manufactur|production|quality|inspect|maintenance|machin|process|assembl|weav|spin|knit|cast|forg|care|treatment|surgery|farm|harvest|cultivat/.test(t);
      let s: Shot | undefined;
      const tagged = (x: Shot, text: string) => x.tags.some((g) => g.length > 3 && says(text, g));
      if (production) {
        const work = [...(this.order.process || []), ...(this.order.detail || []), ...(this.order.people || [])];
        s = work.find((x) => free(x) && x.tags.some((g) => MAKING.has(g)));
      }
      if (!s) s = this.order.any.find((x) => free(x) && tagged(x, t));
      const mapped = (text: string, ok: (x: Shot | undefined) => boolean) => {
        for (const [re, ids] of STEP_SHOTS) if (re.test(text)) { const row = ids.map((i) => BY_ID.get(i)); const x = row.find(ok) || row.find((y) => !!y && y !== last && this.narrow.has(y)); if (x) return x; }
        return undefined;
      };
      if (!s) s = mapped(t, free);
      if (!s && production) s = [...(this.order.process || []), ...(this.order.detail || [])].find(free);
      // a shot that really shows this kind of work, even if the opening used it, is better than an unrelated new one
      if (!s) s = mapped(t, (x) => !!x && x !== last && this.narrow.has(x)) || [...this.narrow].find((x) => x !== last && tagged(x, t));
      if (!s) s = mapped(more, free);
      if (!s) s = ['process', 'people', 'data', 'detail', 'any'].flatMap((u) => this.order[u] || []).find(free);
      if (!s) s = this.order.any[taken.size % Math.max(1, this.order.any.length)];
      if (s) taken.add(s);
      last = s;
      return s;
    }).filter(Boolean) as Shot[];
  }

  // -------------------------------------------------------------- media

  private clip(shot: Shot): Clip {
    let c = this.clips.get(shot.id);
    if (!c) {
      const still = new Image();
      still.src = url(shot.id, 'jpg');
      c = { shot, video: null, still, want: 0, frame: -1 };
      this.clips.set(shot.id, c);
    }
    return c;
  }

  private open(c: Clip): HTMLVideoElement {
    if (!c.video) {
      const v = document.createElement('video');
      v.muted = true; // footage is picture only; it never adds sound
      v.defaultMuted = true;
      v.playsInline = true;
      v.loop = true;
      v.preload = 'auto';
      v.src = url(c.shot.id, 'mp4');
      c.video = v;
    }
    return c.video;
  }

  /** load what the next scenes need, so a cut never waits */
  preload(shots: (Shot | null | undefined)[]) {
    for (const s of shots) if (s) this.open(this.clip(s));
  }

  /** wait until the stills of these shots are decoded (used before the first frame) */
  async ready(shots: (Shot | null)[]) {
    const list = shots.filter(Boolean) as Shot[];
    this.preload(list);
    await Promise.all(list.map((s) => this.clip(s).still.decode().catch(() => undefined)));
  }

  setLive(on: boolean) {
    this.live = on;
    if (!on) for (const c of this.clips.values()) c.video?.pause();
  }

  beginFrame() {
    this.frame++;
  }

  /** pause clips that were not drawn in this frame, and release ones unused for a long time */
  endFrame() {
    for (const c of this.clips.values()) {
      if (!c.video) continue;
      if (c.frame !== this.frame && !c.video.paused) c.video.pause();
      if (c.frame >= 0 && this.frame - c.frame > 2400) {
        c.video.removeAttribute('src');
        c.video.load();
        c.video = null;
        c.frame = -1;
      }
    }
  }

  dispose() {
    for (const c of this.clips.values()) {
      if (c.video) {
        c.video.pause();
        c.video.removeAttribute('src');
        c.video.load();
      }
    }
    this.clips.clear();
  }

  /** stills and exports: put every clip drawn in the last frame exactly on its time */
  async settle() {
    const jobs: Promise<void>[] = [];
    for (const c of this.clips.values()) {
      if (c.frame !== this.frame) continue;
      const v = this.open(c);
      v.pause();
      jobs.push(
        new Promise<void>((res) => {
          const done = () => res();
          const seek = () => {
            if (Math.abs(v.currentTime - c.want) < 0.02) return done();
            v.addEventListener('seeked', done, { once: true });
            v.currentTime = c.want;
          };
          if (v.readyState >= 2) seek();
          else v.addEventListener('loadeddata', seek, { once: true });
          setTimeout(done, 4000);
        }),
      );
    }
    await Promise.all(jobs);
  }

  /** the picture of a shot `t` seconds into it */
  private source(shot: Shot, t: number, rate: number): CanvasImageSource | null {
    const c = this.clip(shot);
    const v = this.open(c);
    const first = c.frame < this.frame - 1;
    c.frame = this.frame;
    const dur = Math.max(1, shot.dur - 0.06);
    c.want = (Math.max(0, t) * rate) % dur;
    if (this.live) {
      if (v.readyState >= 1) {
        const off = Math.abs(v.currentTime - c.want);
        if (first ? off > 0.12 : Math.min(off, dur - off) > 0.6) v.currentTime = c.want;
        if (v.playbackRate !== rate) v.playbackRate = rate;
      }
      if (v.paused) v.play().catch(() => {});
    }
    if (v.readyState >= 2 && v.videoWidth) return v;
    return c.still.complete && c.still.naturalWidth ? c.still : null;
  }

  // -------------------------------------------------------------- drawing

  /** full-frame (or x,y,w,h) draw. `len` is how long the shot is held: slow clips fill it without a visible loop. */
  draw(ctx: Ctx, shot: Shot | null, t: number, len: number, o: { a?: number; x?: number; y?: number; w?: number; h?: number; zoom?: number; credit?: boolean } = {}) {
    if (!shot || (o.a ?? 1) <= 0.003) return false;
    const rate = clamp((shot.dur - 0.1) / Math.max(1, len), 0.6, 1);
    const src = this.source(shot, t, rate);
    if (!src) return false;
    const over = 46; // the scene camera moves a little: the picture reaches past the frame
    const full = o.w === undefined;
    const x = full ? -over : o.x!;
    const y = full ? -over * (9 / 16) : o.y!;
    const w = full ? W + over * 2 : o.w!;
    const h = full ? H + over * (9 / 8) : o.h!;
    ctx.save();
    ctx.globalAlpha *= o.a ?? 1;
    const z = o.zoom ?? 1;
    ctx.drawImage(src, x - (w * (z - 1)) / 2, y - (h * (z - 1)) / 2, w * z, h * z);
    ctx.restore();
    if (o.credit !== false) this.shown.add(shot);
    return true;
  }

  /** shots cut one after another at the given times, with short dissolves */
  cut(ctx: Ctx, shots: Shot[], starts: number[], t: number, end: number, dissolve = 0.7) {
    let drawn = false;
    for (let i = 0; i < shots.length; i++) {
      const from = starts[i] - (i ? dissolve * 0.5 : 0);
      const to = i + 1 < starts.length ? starts[i + 1] + dissolve * 0.5 : end + 1.5;
      if (t < from || t > to) continue;
      const a = i ? tw(t, from, dissolve, (x) => x * x * (3 - 2 * x)) : 1;
      drawn = this.draw(ctx, shots[i], t - from, to - from, { a }) || drawn;
    }
    if (drawn) vignette(ctx, 0.42); // under the titles, so it never dims them
    return drawn;
  }

  /** the same footage far out of focus and dark, as depth behind an interface or text */
  soft(ctx: Ctx, shot: Shot | null, t: number, len: number, o: { a?: number; dark?: number; bg: string }) {
    if (!shot) return false;
    const rate = clamp((shot.dur - 0.1) / Math.max(1, len), 0.6, 1);
    const src = this.source(shot, t, rate);
    if (!src) return false;
    this.small = this.small || Object.assign(document.createElement('canvas'), { width: 256, height: 144 });
    this.tiny = this.tiny || Object.assign(document.createElement('canvas'), { width: 256, height: 144 });
    const k = this.tiny.getContext('2d')!;
    const s = this.small.getContext('2d')!;
    k.imageSmoothingQuality = 'medium';
    k.drawImage(src, 0, 0, 256, 144);
    s.filter = 'blur(6px)';
    s.drawImage(this.tiny, -8, -5, 272, 154);
    s.filter = 'none';
    // long scenes: let the loop point pass unseen
    const played = (t * rate) % shot.dur;
    const seam = len * rate > shot.dur ? Math.min(1, played / 0.9, (shot.dur - played) / 0.9) : 1;
    ctx.save();
    ctx.globalAlpha *= (o.a ?? 1) * clamp(seam);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(this.small, -60, -34, W + 120, H + 68);
    ctx.restore();
    ctx.save();
    ctx.globalAlpha *= o.a ?? 1;
    ctx.fillStyle = rgba(o.bg, o.dark ?? 0.8);
    ctx.fillRect(-60, -60, W + 120, H + 120);
    ctx.restore();
    return true;
  }

  /** what is on screen, and whose picture it is (CC BY asks for the author; the visitor should know it is not their site) */
  credits(ctx: Ctx, pal: Pal, a = 1) {
    if (!this.shown.size) return;
    const s = [...this.shown].pop()!;
    const by = `${s.credit.length > 30 ? s.credit.slice(0, 29) + '…' : s.credit}, ${s.licence}`;
    label(ctx, `Representative industry footage  ·  ${by}`, 60, H - 22, rgba(pal.ink, 0.5), 12, a);
    this.shown.clear();
  }
}

/** every author whose picture appears, for the end card */
export function creditLine(list: Shot[]) {
  const names = [...new Set(list.map((s) => s.credit))];
  return `Footage: ${names.slice(0, 3).join(', ')}${names.length > 3 ? ' and others' : ''} · Wikimedia Commons`;
}
