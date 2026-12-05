import { FootageReel } from './footage';
import { loadNebAssets } from '../../../mascot/neb';
import { backendApiUrl } from '../../../services/backendUrl';
/**
 * Brand handling: load the company's real logo, derive the brand colour from its ink, and reveal the mark
 * in a way that belongs to the company's industry (liquid fill for pumps, molten pour for foundries, ...).
 */
import { FONT, E, W, H, clamp, lerp, rgba, mix, glow, neon, circ, rr, rng, tw, font, fitSize, luminance, liftForDark, trim, Pt } from './core';
import { EciAssets, FilmAssets, FilmPlan, Pal } from './types';
import { familyOf } from './dioramas';
import { prepareCgi } from './cgi';

/** mascot sprites rendered offline by scripts/render_mascot.cjs (RobotExpressive.glb, CC0 Tomás Laulhé) */
export const MASCOT_POSES = ['idle', 'wave', 'thumbsup', 'yes', 'thinking', 'point', 'walking', 'cheer'] as const;
export type MascotPose = (typeof MASCOT_POSES)[number];

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** images are loaded once per kiosk session and reused by every film (logos, NEBULA and ECI marks) */
function loadImage(src: string, timeoutMs = 6000): Promise<HTMLImageElement | null> {
  const resolved = backendApiUrl(src);
  const hit = imageCache.get(resolved);
  if (hit) return hit;
  const job = loadImageOnce(resolved, timeoutMs);
  imageCache.set(resolved, job);
  job.then((img) => !img && imageCache.delete(resolved)); // a failed load may be tried again
  return job;
}

/** start loading a film's images while the visitor is still on the preparation screen */
export function warmFilmImages(logoUrl?: string | null) {
  ['/nebula-logo.png', '/eci/brand-orb.png', '/eci/brand-orb-light.png', ...(logoUrl ? [logoUrl] : [])].forEach((u) => void loadImage(u));
}

function loadImageOnce(src: string, timeoutMs: number): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), timeoutMs);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img.naturalWidth > 4 ? img : null);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

interface LogoInfo {
  brand: string | null;
  dark: boolean;
  transparent: boolean;
  /** the logo's own background colour when it is opaque (its corners), so its plate can match it exactly */
  ground?: string;
}

/** sample the logo: most frequent saturated ink colour, ink brightness, transparent background */
function analyseLogo(img: HTMLImageElement): LogoInfo {
  try {
    const c = document.createElement('canvas');
    const s = Math.min(1, 160 / Math.max(img.naturalWidth, img.naturalHeight));
    c.width = Math.max(1, Math.round(img.naturalWidth * s));
    c.height = Math.max(1, Math.round(img.naturalHeight * s));
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const corner = (x: number, y: number) => d[(y * c.width + x) * 4 + 3];
    const transparent = [corner(0, 0), corner(c.width - 1, 0), corner(0, c.height - 1), corner(c.width - 1, c.height - 1)].some((a) => a < 200);
    const px = (x: number, y: number) => [0, 1, 2].map((k) => d[(y * c.width + x) * 4 + k]);
    const cs = [px(0, 0), px(c.width - 1, 0), px(0, c.height - 1), px(c.width - 1, c.height - 1)];
    const avg = [0, 1, 2].map((k) => Math.round(cs.reduce((a, q) => a + q[k], 0) / 4));
    const even = cs.every((q) => q.every((v, k) => Math.abs(v - avg[k]) < 18));
    const ground = !transparent && even ? '#' + avg.map((v) => v.toString(16).padStart(2, '0')).join('') : undefined;
    const bins = new Map<string, number>();
    let lumSum = 0;
    let n = 0;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 160) continue;
      const r = d[i];
      const gg = d[i + 1];
      const b = d[i + 2];
      const mx = Math.max(r, gg, b);
      const mn = Math.min(r, gg, b);
      const lum = (0.2126 * r + 0.7152 * gg + 0.0722 * b) / 255;
      if (!(transparent === false && lum > 0.93)) {
        lumSum += lum;
        n++;
      }
      if (mx - mn < 40 || mx < 50 || lum > 0.92) continue; // skip greys, near-black, near-white
      const key = [r >> 4, gg >> 4, b >> 4].join(',');
      bins.set(key, (bins.get(key) || 0) + 1);
    }
    let best: string | null = null;
    let bestN = 0;
    bins.forEach((v, k) => {
      if (v > bestN) {
        bestN = v;
        best = k;
      }
    });
    let brand: string | null = null;
    if (best && bestN > 12) {
      const [r, gg, b] = (best as string).split(',').map((x) => (Number(x) << 4) + 8);
      brand = '#' + [r, gg, b].map((v) => Math.min(255, v).toString(16).padStart(2, '0')).join('');
    }
    return { brand, dark: n ? lumSum / n < 0.55 : true, transparent, ground };
  } catch {
    return { brand: null, dark: true, transparent: false };
  }
}

export async function loadFilmAssets(plan: FilmPlan): Promise<FilmAssets> {
  const fallbackBrand = plan.direction.grade.primary;
  const assets: FilmAssets = { logo: null, logoIsDark: true, brand: fallbackBrand, nebula: null, nebulaLogo: null, plates: {} };
  const jobs: Promise<void>[] = [];
  if (plan.company.logo_url) {
    jobs.push(
      loadImage(plan.company.logo_url).then((img) => {
        if (!img) return;
        assets.logo = img;
        const info = analyseLogo(img);
        assets.logoIsDark = info.dark || !info.transparent;
        assets.logoGround = info.ground;
        if (info.brand) assets.brand = liftForDark(info.brand);
      }),
    );
  }
  jobs.push(loadImage('/nebula-emblem.png').then((img) => void (assets.nebula = img)));
  // the official NEBULA logo, drawn as-is (no recolouring, cropping or redrawing) where ECI is introduced
  jobs.push(loadImage('/nebula-logo.png').then((img) => void (assets.nebulaLogo = img)));
  // genuine ECI imagery; every piece is optional and the drawing code falls back without it
  const eci: EciAssets = { orb: null, orbLight: null, icon: null, lockup: null, mascot: {} };
  assets.eci = eci;
  jobs.push(loadImage('/eci/brand-orb.png').then((img) => void (eci.orb = img)));
  jobs.push(loadImage('/eci/brand-orb-light.png').then((img) => void (eci.orbLight = img)));
  jobs.push(loadImage('/eci/eci-icon.png').then((img) => void (eci.icon = img)));
  jobs.push(loadImage('/eci/brand-light.png').then((img) => void (eci.lockup = img)));
  // industry footage for this company (real photographs and films)
  // The master presentation draws every visual in code (worlds.ts, dioramas.ts, industry icons) and never uses footage.
  const reel = plan.template === 'master' ? null : new FootageReel(plan);
  if (reel?.available) {
    assets.footage = reel;
    jobs.push(reel.ready([reel.pick('hero', 0), ...reel.sequence(4)]));
  }
  // The guide is now Neb, drawn in code (mascot/neb.ts); its emblem badge loads here so the first frame has it.
  // Neb's chest badge is small and local; the master presentation loads it alongside (Neb first appears in scene 1's
  // last sentence), so it never holds up the first frame
  if (plan.template !== 'master') jobs.push(new Promise<void>((res) => loadNebAssets(() => res())));
  else loadNebAssets(() => {});
  // Round 11: the sector's CGI scene (three.js loads on demand, the scene is built and its shaders compiled now so
  // the first frame does not stall). Never holds the film for long: after 5 s the original diorama is used instead.
  const fam = familyOf(plan.direction?.world || '', [plan.company?.sub_industry, plan.company?.industry_label].join(' ').toLowerCase());
  jobs.push(Promise.race([prepareCgi(fam, '#5fc9c0').then(() => undefined), new Promise<void>((res) => setTimeout(res, 5000))]));
  for (const s of plan.scenes) {
    if (s.keyframe?.url) jobs.push(loadImage(s.keyframe.url, 8000).then((img) => void (img && (assets.plates[s.scene_id] = img))));
  }
  await Promise.all(jobs);
  try {
    await Promise.all([
      document.fonts.load(font(FONT.display, 64, 700)),
      document.fonts.load(font(FONT.serif, 64, 600)),
      document.fonts.load(font(FONT.ui, 20, 500)),
      document.fonts.load(font(FONT.mono, 16, 500)),
      document.fonts.load(font(FONT.eci, 20, 600)),
      document.fonts.load(font(FONT.eci, 20, 400)),
      document.fonts.load(font(FONT.eciMono, 16, 400)),
    ]);
  } catch {
    /* system fallbacks are fine */
  }
  return assets;
}

export function makePal(plan: FilmPlan, assets: FilmAssets): Pal {
  const g = plan.direction.grade;
  const brand = assets.brand || g.primary;
  return {
    bg: g.bg,
    primary: g.primary,
    secondary: g.secondary,
    accent: g.accent,
    ink: g.ink,
    brand,
    dim: mix(g.bg, g.ink, 0.45),
  };
}

// ------------------------------------------------------------------ subject (logo plate or wordmark)

const subjCache = new Map<string, HTMLCanvasElement>();

/** render the brand subject once into an offscreen canvas (logo on a plate if it needs one, else a wordmark) */
export function brandSubject(plan: FilmPlan, assets: FilmAssets, pal: Pal, maxW: number, maxH: number): HTMLCanvasElement {
  const key = `${plan.company.name}|${maxW}|${maxH}|${!!assets.logo}|${pal.brand}`;
  const hit = subjCache.get(key);
  if (hit) return hit;
  const c = document.createElement('canvas');
  const g = c.getContext('2d')!;
  if (assets.logo) {
    const img = assets.logo;
    // The logo is drawn exactly as supplied. A logo that needs a light ground sits on a plate of its own background
    // colour (so no second box shows inside the plate), lifted off the dark stage by a soft shadow.
    const plate = assets.logoIsDark;
    const pad = plate ? 0.12 : 0.04;
    const ar = img.naturalWidth / img.naturalHeight;
    let w = maxW;
    let h = w / ar;
    if (h > maxH) {
      h = maxH;
      w = h * ar;
    }
    const m = plate ? 48 : 0; // room for the shadow
    const padPx = Math.max(w * pad, h * 0.22);
    const pw = w + padPx * 2;
    const ph = h + padPx * 2;
    c.width = Math.ceil(pw + m * 2);
    c.height = Math.ceil(ph + m * 2);
    if (plate) {
      const r = Math.min(22, ph * 0.16);
      g.save();
      g.shadowColor = 'rgba(0,0,0,0.55)';
      g.shadowBlur = 40;
      g.shadowOffsetY = 14;
      rr(g, m, m, pw, ph, r);
      g.fillStyle = assets.logoGround || '#f6f4ef';
      g.fill();
      g.restore();
      // a hairline of the brand colour and a soft top light, so the plate belongs to the scene
      rr(g, m + 0.5, m + 0.5, pw - 1, ph - 1, r);
      g.strokeStyle = rgba(pal.brand, 0.45);
      g.lineWidth = 1.5;
      g.stroke();
      const sh = g.createLinearGradient(0, m, 0, m + ph);
      sh.addColorStop(0, 'rgba(255,255,255,0.10)');
      sh.addColorStop(0.5, 'rgba(255,255,255,0)');
      sh.addColorStop(1, 'rgba(0,0,0,0.06)');
      rr(g, m, m, pw, ph, r);
      g.fillStyle = sh;
      g.fill();
    }
    g.drawImage(img, m + (pw - w) / 2, m + (ph - h) / 2, w, h);
  } else {
    const name = plan.company.name;
    const size = fitSize(g, name, FONT.display, 700, 150, maxW, 54);
    const f = font(FONT.display, size, 700);
    g.font = f;
    const w = g.measureText(name).width;
    c.width = Math.ceil(w + 40);
    c.height = Math.ceil(size * 1.35);
    g.font = f;
    g.textBaseline = 'alphabetic';
    const grad = g.createLinearGradient(0, 0, 0, c.height);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, mix(pal.ink, pal.brand, 0.25));
    g.fillStyle = grad;
    g.fillText(name, 20, size * 1.02);
  }
  subjCache.set(key, c);
  return c;
}

// ------------------------------------------------------------------ reveals

let _tmp: HTMLCanvasElement | null = null;
function tmpCanvas(w: number, h: number) {
  if (!_tmp) _tmp = document.createElement('canvas');
  if (_tmp.width < w) _tmp.width = Math.ceil(w);
  if (_tmp.height < h) _tmp.height = Math.ceil(h);
  const g = _tmp.getContext('2d')!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalCompositeOperation = 'source-over';
  g.globalAlpha = 1;
  g.clearRect(0, 0, _tmp.width, _tmp.height);
  return { c: _tmp, g };
}

/**
 * Company identity: the mark comes out of the dark behind a soft edge of light that travels across it once.
 * The same reveal for every company; the logo itself is never distorted, filled or decorated.
 */
export function revealSubject(ctx: CanvasRenderingContext2D, subj: HTMLCanvasElement, cx: number, cy: number, p: number, pal: Pal) {
  const w = subj.width;
  const h = subj.height;
  const x0 = cx - w / 2;
  const y0 = cy - h / 2;
  if (p >= 0.999) {
    ctx.drawImage(subj, x0, y0);
    return;
  }
  if (p <= 0.001) return;
  const { c, g } = tmpCanvas(w + 2, h + 2);
  g.drawImage(subj, 0, 0);
  g.globalCompositeOperation = 'destination-in';
  const feather = w * 0.35;
  const edge = -feather + p * (w + feather * 2);
  const mask = g.createLinearGradient(edge - feather, 0, edge + feather, 0);
  mask.addColorStop(0, 'rgba(0,0,0,1)');
  mask.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = mask;
  g.fillRect(0, 0, w + 2, h + 2);
  ctx.drawImage(c, 0, 0, w, h, x0, y0, w, h);
  // the light itself
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const lx = x0 + edge;
  const lg = ctx.createRadialGradient(lx, cy, 0, lx, cy, h * 0.9 + 60);
  lg.addColorStop(0, rgba(mix(pal.brand, '#ffffff', 0.45), 0.2 * Math.sin(Math.PI * p)));
  lg.addColorStop(1, rgba(pal.brand, 0));
  ctx.fillStyle = lg;
  ctx.fillRect(lx - h - 80, cy - h - 80, (h + 80) * 2, (h + 80) * 2);
  ctx.restore();
}

export { W, H, E, lerp, tw, circ, luminance };
