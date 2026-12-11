/**
 * Render the seven common phase decks (frontend/public/phase-decks/common) as videos, two of each phase:
 *     frontend/public/sequence/phase-<n>-silent.mp4   no sound, no captions: every slide stays up for its reading time
 *                                                     (the loop's default)
 *     frontend/public/sequence/phase-<n>.mp4          narrated (AAC), with captions, at the narration's pace
 *     frontend/public/sequence/phase-videos.json      per phase and version: file, exact length, where each slide starts
 * 1920x1080, 30 fps, H.264.
 *
 * Frame by frame on a virtual clock (headless Chrome: the page's clock, its animation frames and every CSS animation
 * are stepped exactly 1/30 s per frame), so a video never drops or stutters however slow the PC is.
 *
 * Reading time of a slide (silent version): long enough to read its text and to see its animations finish, no longer:
 *     max(READ_BASE + words / WORDS_PER_SECOND, last animation end + SETTLE), between SLIDE_MIN and SLIDE_MAX seconds.
 *
 *     node phase-loop\render_videos.mjs                all seven, both versions
 *     node phase-loop\render_videos.mjs 3 5            only Phases 3 and 5
 *     node phase-loop\render_videos.mjs --silent       only the silent versions (--sound: only the narrated ones)
 *
 * Needs Google Chrome and ffmpeg on the PATH; puppeteer-core comes from frontend/node_modules.
 */
import { createRequire } from 'node:module';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, '..');
const PUBLIC = join(ROOT, 'frontend', 'public');
const DECKS = join(PUBLIC, 'phase-decks', 'common');
const OUT = join(PUBLIC, 'sequence');
const require = createRequire(join(ROOT, 'frontend', 'package.json'));
const puppeteer = require('puppeteer-core');

const W = 1920, H = 1080, FPS = 30;
// reading time per slide (silent version)
const WORDS_PER_SECOND = 3.4;   // an adult reading display text on a screen
const READ_BASE = 1.5;          // to find where the text starts
const SETTLE = 1.5;             // after the slide's last animation
const SLIDE_MIN = 6, SLIDE_MAX = 15;

function chromePath() {
  const bases = [process.env['ProgramFiles'], process.env['ProgramFiles(x86)'], process.env['LOCALAPPDATA']];
  for (const b of bases) {
    if (!b) continue;
    const p = join(b, 'Google', 'Chrome', 'Application', 'chrome.exe');
    if (existsSync(p)) return p;
  }
  throw new Error('Google Chrome is not installed');
}

// frontend/public over http (fonts, images and scripts load as they do on the screens)
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png',
  '.woff2': 'font/woff2', '.ogg': 'audio/ogg', '.json': 'application/json', '.svg': 'image/svg+xml' };
function serve() {
  return new Promise((ok) => {
    const srv = createServer((req, res) => {
      const rel = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      const f = resolve(PUBLIC, '.' + rel);
      if (!f.startsWith(PUBLIC + sep) || !existsSync(f) || !statSync(f).isFile()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[extname(f).toLowerCase()] || 'application/octet-stream' });
      res.end(readFileSync(f));
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

// runs in the page before its own scripts: a clock that only moves when the renderer says so
const VIRTUAL_CLOCK = () => {
  let now = 0;
  const epoch = Date.now();
  let queue = [];
  performance.now = () => now;
  Date.now = () => epoch + now;
  window.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  window.cancelAnimationFrame = () => {};
  const seen = new Map(); // animation -> virtual time it started
  window.__step = (ms) => {
    now += ms;
    const q = queue;
    queue = [];
    for (const cb of q) { try { cb(now); } catch (e) { console.error(e); } }
    // every CSS animation / transition: paused, and set to the time since it started
    for (const a of document.getAnimations()) {
      if (!seen.has(a)) { seen.set(a, now); a.pause(); }
      a.currentTime = now - seen.get(a);
    }
  };
  // drive the deck at once (a posted message would arrive later)
  window.__deck = (t, playing) =>
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'nebula-deck', t, playing } }));
};

function ffmpegOk() {
  const r = spawnSync('ffmpeg', ['-version'], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error('ffmpeg is not on the PATH');
}

function probeSeconds(file) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file], { encoding: 'utf8' });
  return Math.round(parseFloat(r.stdout) * 100) / 100;
}

function deckOf(n) {
  return JSON.parse(readFileSync(join(DECKS, `phase-${n}.html`), 'utf8').match(/window\.DECK = (\{.*\});<\/script>/)[1]);
}

async function openDeck(browser, base, n, silent) {
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(VIRTUAL_CLOCK);
  // embedded: driven by the renderer, muted, no play button, white background
  // 'load' (not network idle: the narration's audio element may keep its connection open)
  await page.goto(`${base}/phase-decks/common/phase-${n}.html?embed=1&muted=1`, { waitUntil: 'load' });
  await page.evaluate(async (silent) => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => { i.onload = i.onerror = r; }))));
    const st = document.createElement('style');
    // no company in a common video; silent: no captions (nothing is spoken) and no deck progress bar (its own clock)
    st.textContent = '#company{display:none!important}' + (silent ? '#caption,#bar{display:none!important}' : '');
    document.head.appendChild(st);
  }, silent);
  return page;
}

// the deck time at which slide k is on (its narration cue, a hair later so the deck is surely on that slide)
const slideTime = (deck, k) => (k ? deck.timing.cues[k] + 0.05 : 0);

/** each slide's reading time: its words, and when its animations are over */
async function readingTimes(browser, base, n, deck) {
  const page = await openDeck(browser, base, n, true);
  const out = [];
  for (let k = 0; k < deck.timing.cues.length; k++) {
    await page.evaluate((t) => { window.__deck(t, false); window.__step(0); window.__step(0); }, slideTime(deck, k));
    const m = await page.evaluate((k) => {
      const s = document.querySelectorAll('.slide')[k];
      const c = s.cloneNode(true);
      c.querySelectorAll('.sfoot,.sbrand,.rail,.phase-big').forEach((e) => e.remove());   // not read
      const words = (c.textContent || '').split(/\s+/).filter((w) => /\w/.test(w)).length;
      let end = 0;
      for (const a of s.getAnimations({ subtree: true })) {
        const e = a.effect && a.effect.getComputedTiming().endTime;
        if (isFinite(e)) end = Math.max(end, e / 1000);
      }
      return { words, end, on: s.classList.contains('on') };
    }, k);
    if (!m.on) throw new Error(`Phase ${n}: slide ${k + 1} did not come up`);
    const t = Math.max(READ_BASE + m.words / WORDS_PER_SECOND, m.end + SETTLE);
    out.push({ seconds: Math.min(SLIDE_MAX, Math.max(SLIDE_MIN, Math.ceil(t * 2) / 2)), words: m.words, anim: +m.end.toFixed(1) });
  }
  await page.close();
  return out;
}

function encoder(mp4, ogg, seconds) {
  const audio = ogg ? ['-i', ogg, '-map', '0:v', '-map', '1:a', '-c:a', 'aac', '-b:a', '192k', '-af', 'apad'] : ['-an'];
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
    ...audio,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-t', String(seconds), '-movflags', '+faststart', mp4], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((ok, no) => ff.on('close', (c) => (c === 0 ? ok() : no(new Error(`ffmpeg exited ${c}`)))));
  return {
    async frame(jpg) { if (!ff.stdin.write(jpg)) await new Promise((r) => ff.stdin.once('drain', r)); },
    async end() { ff.stdin.end(); await done; },
  };
}

/**
 * One version of a phase. `plan` = [{at: deck time, seconds}] per slide (silent: each slide held for its reading time,
 * the deck's clock standing still on it) or null (narrated: the deck runs on its own clock with its narration).
 */
async function render(browser, base, n, label, plan) {
  const deck = deckOf(n);
  const silent = !!plan;
  const total = silent ? plan.reduce((s, p) => s + p.seconds, 0) : deck.timing.duration;
  const frames = Math.ceil(total * FPS);
  const mp4 = join(OUT, silent ? `phase-${n}-silent.mp4` : `phase-${n}.mp4`);
  const page = await openDeck(browser, base, n, silent);
  // the frame numbers at which each slide starts
  const starts = [];
  if (silent) {
    let acc = 0;
    for (const p of plan) { starts.push(Math.round(acc * FPS)); acc += p.seconds; }
  }
  if (!silent) await page.evaluate(() => { window.__deck(0, true); window.__step(0); });
  const enc = encoder(mp4, silent ? null : join(DECKS, `phase-${n}.ogg`), frames / FPS);
  const t0 = Date.now();
  for (let f = 0; f < frames; f++) {
    const k = starts.indexOf(f);
    if (silent && k >= 0) await page.evaluate((t) => { window.__deck(t, false); }, plan[k].at); // the next slide comes up
    await page.evaluate((ms) => window.__step(ms), f || (silent && k >= 0) ? 1000 / FPS : 0);
    await enc.frame(await page.screenshot({ type: 'jpeg', quality: 95, optimizeForSpeed: true }));
    if (f % FPS === 0) process.stdout.write(`\r  Phase ${n} ${label}: ${(f / FPS).toFixed(0)} / ${total.toFixed(0)} s   `);
  }
  await enc.end();
  await page.close();
  const seconds = probeSeconds(mp4);
  const slides = silent ? starts.map((s) => +(s / FPS).toFixed(2)) : deck.timing.cues.map((c) => +c.toFixed(2));
  console.log(`\r  Phase ${n} ${label}: ${seconds} s, slides at ${slides.join(' / ')} s  (${((Date.now() - t0) / 1000).toFixed(0)} s to render)`);
  return { file: mp4.slice(OUT.length + 1), seconds, slides };
}

async function main() {
  ffmpegOk();
  const index = JSON.parse(readFileSync(join(DECKS, 'decks.json'), 'utf8'));
  const args = process.argv.slice(2);
  const only = args.filter((a) => /^\d$/.test(a)).map(Number);
  const doSilent = !args.includes('--sound'), doSound = !args.includes('--silent');
  const list = [0, 1, 2, 3, 4, 5, 6].filter((n) => !only.length || only.includes(n));
  mkdirSync(OUT, { recursive: true });
  const jsonPath = join(OUT, 'phase-videos.json');
  const old = existsSync(jsonPath) ? JSON.parse(readFileSync(jsonPath, 'utf8')) : {};
  const out = { name: index.name, phases: {} };
  for (const [k, v] of Object.entries(old.phases || {})) if (v.silent || v.sound) out.phases[k] = v; // keep the others
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await puppeteer.launch({ executablePath: chromePath(), headless: true,
    args: ['--hide-scrollbars', '--force-color-profile=srgb', '--mute-audio'] });
  try {
    console.log(`Rendering ${list.length} phase(s), ${W}x${H} ${FPS} fps:`);
    for (const n of list) {
      const info = index.phases[String(n)];
      const deck = deckOf(n);
      const entry = { ...(out.phases[String(n)] || {}), title: info.title, accent: info.accent };
      if (doSilent) {
        const times = await readingTimes(browser, base, n, deck);
        console.log(`  Phase ${n} reading times: ` + times.map((t) => `${t.seconds} s (${t.words} words, animated ${t.anim} s)`).join(' · '));
        entry.silent = await render(browser, base, n, 'silent  ', times.map((t, k) => ({ at: slideTime(deck, k), seconds: t.seconds })));
      }
      if (doSound) entry.sound = await render(browser, base, n, 'narrated', null);
      out.phases[String(n)] = entry;
      writeFileSync(jsonPath, JSON.stringify(out, null, 1));
    }
  } finally {
    await browser.close();
    srv.close();
  }
  console.log(`Done: ${OUT}`);
}

main().catch((e) => { console.error(e); process.exit(1); });
