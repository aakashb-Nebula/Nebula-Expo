// Round 15: the 66 sector / sub-sector presentations, one at a time, each in a fresh browser and a fresh visitor
// session, played in full (Welcome to Phase 6) in real time on the single-screen kiosk route, with its narration
// audible to the page (headless Chrome, autoplay allowed). For every narration line it records, from inside the page:
// when the clip really started (scene clock) and from where, the caption on screen at its start, middle and end, the
// text drawn on the film canvas at those moments, the scene it ended in, and whether the next clip cut it short.
// usage: node r15_sectors.cjs <outDir> [from] [to]
const fs = require('fs');
const path = require('path');
const puppeteer = require('D:/NEBULA/nebula-intelligence-evolution/frontend/node_modules/puppeteer-core');
const [outDir, fromArg = '0', toArg = '66'] = process.argv.slice(2);
const BASE = 'http://127.0.0.1:5176';
const API = 'http://127.0.0.1:8001/api/v1';
const TTS = 'D:/NEBULA/nebula-intelligence-evolution/backend/storage/processed/tts_cache';
const combos = JSON.parse(process.env.FINAL_COMBOS);
// how long the visitor looks at the confirmation screen before tapping YES (pass 1-2: 0.6 s; realistic: 4 s)
const CONFIRM_MS = +(process.env.R15_CONFIRM_MS || 600);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
fs.mkdirSync(outDir, { recursive: true });

const INSTRUMENT = () => {
  window.__WIPES__ = [];
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && /\bz-\[60\]/.test(n.className || '') && /\bfixed\b/.test(n.className || '')) window.__WIPES__.push(performance.now());
  }).observe(document, { childList: true, subtree: true });
  // every string drawn on a canvas (visible: alpha > 0.3), with its time
  const T = (window.__TXT__ = []);
  const orig = CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText = function (s, x, y, m) {
    try {
      if (this.globalAlpha > 0.3 && s != null && String(s) !== '') {
        T.push([performance.now(), String(s)]);
        if (T.length > 8000) T.splice(0, 4000);
      }
    } catch (e) {
      /* */
    }
    return m === undefined ? orig.call(this, s, x, y) : orig.call(this, s, x, y, m);
  };
  window.__drawn = (ms = 160) => {
    const now = performance.now();
    let out = '';
    let prev1 = false;
    const seen = new Set();
    for (const [t, s] of T) {
      if (t < now - ms) continue;
      const one = s.length === 1;
      if (!one && seen.has(s)) continue;
      if (!one) seen.add(s);
      out += one && prev1 ? s : ' ' + s;
      prev1 = one;
    }
    return out.replace(/\s+/g, ' ').trim();
  };
  // frame gaps (a stalled renderer delays every frame-driven event, including starting the next line)
  window.__GAPS__ = [];
  let lastRaf = 0;
  const raf = (t) => {
    if (lastRaf && t - lastRaf > 120) window.__GAPS__.push([t, t - lastRaf]);
    lastRaf = t;
    requestAnimationFrame(raf);
  };
  requestAnimationFrame(raf);
  window.__startSampler = (tag) => {
    const st = (window.__S__ = { ev: [], scenes: [], cur: null, lastIdx: -1, done: null, stray: [], tag });
    const cap = () => {
      const el = document.querySelector('[data-testid="film-caption-box"]');
      return el ? el.innerText.replace(/\s+/g, ' ').trim() : '';
    };
    window.__SAMPLER__ = setInterval(() => {
      const F = window.__NEBULA_FILM__;
      const S = window.__NEBULA_SOUND__;
      if (!S) return;
      const v = S.voiceNow();
      const now = performance.now();
      if (!F) {
        if (v) st.stray.push({ key: v.key, at: now, why: 'no film' });
        return;
      }
      const f = F.frame();
      if (f.mode === 'done' && !st.done) st.done = now;
      if (st.done && v) st.stray.push({ key: v.key, at: now, why: 'after the film' });
      if (f.idx !== st.lastIdx) {
        st.scenes.push({ idx: f.idx, at: now });
        st.lastIdx = f.idx;
      }
      const c = st.cur;
      if (v && (!c || c.key !== v.key)) {
        if (c && !c.ended) {
          c.ended = now;
          c.cutBy = v.key;
          c.cutLeft = c.lastLeft;
        }
        const stall = Math.max(0, ...window.__GAPS__.filter(([t]) => t > now - 1200).map((g) => g[1]));
        st.cur = { key: v.key, idx: f.idx, t: f.t, said: f.said, pos: v.pos, dur: v.pos + v.left, at: now, mode: f.mode, capStart: cap(), drawnStart: window.__drawn(), lastLeft: v.left, stall: Math.round(stall) };
        st.ev.push(st.cur);
      } else if (v && c) {
        c.lastLeft = v.left;
        if (!c.capSoon && v.pos >= 0.35) c.capSoon = cap();
        if (!c.mid && v.pos >= c.dur * 0.5) c.mid = { cap: cap(), drawn: window.__drawn(), t: f.t, idx: f.idx };
        // audio clock against real time: how far the clip has fallen behind since it started (an output stall)
        c.audioLag = Math.max(c.audioLag || 0, (now - c.at) / 1000 - (v.pos - c.pos));
        if (!c.endSnap && v.left < 0.4) c.endSnap = { cap: cap(), drawn: window.__drawn(), t: f.t, idx: f.idx, mode: f.mode };
      } else if (!v && c && !c.ended) {
        c.ended = now;
        if (!c.endSnap) c.endSnap = { cap: cap(), drawn: window.__drawn(), t: f.t, idx: f.idx, mode: f.mode, late: true };
      }
    }, 50);
  };
};

async function launch() {
  return puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    // no microphone: these runs test the presentation; a fake microphone's tone would keep speech recognition busy on
    // the same machine (voice and microphone paths are tested separately in r15_extra.cjs)
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--window-size=1920,1080'],
    protocolTimeout: 240000,
  });
}
const getJSON = async (u) => {
  const r = await fetch(u);
  if (!r.ok) throw new Error(`${u} ${r.status}`);
  return r.json();
};
const norm = (s) => String(s || '').toLowerCase().replace(/[“”"’']/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
function flatStrings(o, out = []) {
  if (typeof o === 'string') out.push(o);
  else if (Array.isArray(o)) o.forEach((x) => flatStrings(x, out));
  else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) if (!['beats', 'statements', 'approved'].includes(k)) flatStrings(v, out);
  return out;
}
function spokenName(n) {
  // narration.spoken_name (same rules)
  let s = String(n || '').replace(/\(.*?\)/g, ' ');
  s = s.replace(/[.,]?\s*\b(private\s+limited|pvt\.?\s*ltd\.?|limited|ltd\.?|llp|inc\.?|fzco|fzc|fze|plc)\s*$/i, '');
  s = s.replace(/\s+/g, ' ').replace(/^[ ,.-]+|[ ,.-]+$/g, '');
  const small = new Set(['OF', 'AND', 'THE', 'IN', 'ON', 'AT', 'TO', 'BY', 'FOR', 'OR', 'AN']);
  if (s && s === s.toUpperCase()) s = s.split(' ').map((w, i) => (i && small.has(w) ? w.toLowerCase() : w.length <= 2 || !/[AEIOU]/.test(w) ? w : w[0] + w.slice(1).toLowerCase())).join(' ');
  return s.length > 0 && s.length <= 48 ? s : '';
}
const PHASE = ['Welcome + Phase 0', 'Phase 1', 'Phase 2', 'Phase 3', 'Phase 4', 'Phase 5', 'Phase 6'];

async function runCombo(i, c) {
  const label = `${c.sector}/${c.sub || '-'}`;
  if (process.env.R15_NAME) { delete c.company; c.typed = process.env.R15_NAME; } // a name never recorded before (cold path)
  const visitor = c.company || c.typed;
  const R = { i, sector: c.sector, subsector: c.sub, sector_name: c.sector_name, subsector_name: c.sub_name, visitor, visitor_kind: c.company ? 'directory company (search + YES)' : 'typed name (sector + sub-sector chosen)', started: new Date().toISOString(), failures: [], notes: [] };
  const fail = (test, phase, beat, expected, actual, cause) => R.failures.push({ test, industry: c.sector_name, subsector: c.sub_name || '(whole sector)', phase, slide: beat, expected, actual, root_cause: cause });
  const b = await launch();
  let p;
  try {
    p = await b.newPage();
    const errors = [];
    const sids = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const consoleErrors = [];
    p.on('console', (m) => { if (m.type() === 'error' && /\[Film|\[FilmPrep/.test(m.text())) consoleErrors.push(m.text().slice(0, 200)); });
    p.on('dialog', (d) => d.accept());
    p.on('request', (r) => {
      const m = r.url().match(/\/api\/v1\/visitor\/(?:presentation|session|film-timeline)\/([0-9a-f-]{36})/);
      if (m && !sids.includes(m[1])) sids.push(m[1]);
    });
    await p.setViewport({ width: 1920, height: 1080 });
    await p.evaluateOnNewDocument(INSTRUMENT);
    await p.goto(BASE + '/kiosk', { waitUntil: 'networkidle2', timeout: 90000 });
    await p.waitForSelector('[data-testid="home-search-input"]', { timeout: 30000 });
    let yesWipes = null;
    if (c.switchFrom) {
      // rapid company switching: company A chosen and confirmed, abandoned on its preparation screen (New Visitor), then B
      await p.type('[data-testid="home-search-input"]', c.switchFrom, { delay: 20 });
      await p.waitForSelector('[data-testid="home-search-hit"]', { timeout: 15000 });
      await (await p.$$('[data-testid="home-search-hit"]'))[0].click();
      await p.waitForSelector('[data-testid="confirm-yes"]', { timeout: 20000, visible: true });
      await sleep(800);
      await p.click('[data-testid="confirm-yes"]');
      await p.waitForSelector('[data-testid="prep-message"]', { timeout: 20000 }).catch(() => {});
      await sleep(1200);
      await p.evaluate(() => Array.from(document.querySelectorAll('button')).find((x) => /new visitor/i.test(x.innerText))?.click());
      await sleep(1500);
      await p.waitForSelector('[data-testid="home-search-input"]', { timeout: 30000 });
      R.switched_from = c.switchFrom;
    }
    if (c.company) {
      await p.type('[data-testid="home-search-input"]', c.company, { delay: 20 });
      await p.waitForSelector('[data-testid="home-search-hit"]', { timeout: 15000 });
      const hits = await p.$$('[data-testid="home-search-hit"]');
      let clicked = false;
      for (const h of hits) {
        if (norm(await h.evaluate((e) => e.innerText)).includes(norm(c.company))) {
          await h.click();
          clicked = true;
          break;
        }
      }
      R.wipes_before_click = await p.evaluate(() => window.__WIPES__.length);
      if (!clicked) await hits[0].click();
      await p.waitForSelector('[data-testid="confirm-yes"]', { timeout: 20000, visible: true });
      R.wipes_on_company_entry = (await p.evaluate(() => window.__WIPES__.length)) - R.wipes_before_click;
      await sleep(CONFIRM_MS);
      const w0 = await p.evaluate(() => window.__WIPES__.length);
      const tYes = Date.now();
      R.yes_at_page = await p.evaluate(() => performance.now() / 1000);
      await p.click('[data-testid="confirm-yes"]');
      const msgs = new Set();
      const watch = setInterval(async () => { try { const m = await p.$eval('[data-testid="prep-message"]', (e) => e.innerText); if (m) msgs.add(m); } catch (e) { /* */ } }, 300);
      await p.waitForFunction('window.__NEBULA_FILM__', { timeout: 200000 });
      clearInterval(watch);
      R.prep_seconds = Math.round((Date.now() - tYes) / 100) / 10;
      R.prep_messages = [...msgs];
      yesWipes = (await p.evaluate(() => window.__WIPES__.length)) - w0;
    } else {
      await p.type('[data-testid="home-search-input"]', c.typed, { delay: 20 });
      await sleep(600);
      await p.keyboard.press('Enter');
      await p.waitForSelector('[data-testid="sector-select"]', { timeout: 20000 });
      if (c.sector === 'general') {
        await p.waitForSelector('[data-testid="sector-general"]', { timeout: 30000, visible: true });
        await p.click('[data-testid="sector-general"]');
      } else {
        await p.waitForSelector(`[data-testid="sector-${c.sector}"]`, { timeout: 30000, visible: true });
        await sleep(300);
        await p.click(`[data-testid="sector-${c.sector}"]`);
        const sel = c.sub ? `[data-testid="subsector-${c.sub}"]` : '[data-testid="subsector-other"]';
        // a sector with a single sub-sector starts at once (its whole-sector presentation is that sub-sector's)
        const next = await Promise.race([
          p.waitForSelector(sel, { timeout: 15000, visible: true }).then(() => 'sub'),
          p.waitForFunction('window.__NEBULA_FILM__', { timeout: 15000 }).then(() => 'film'),
        ]).catch(() => 'none');
        if (next === 'sub') await p.click(sel);
        else if (next === 'film') R.notes.push('single sub-sector: the sector card starts the presentation directly');
        else throw new Error(`neither ${sel} nor the film appeared`);
      }
      await p.waitForFunction('window.__NEBULA_FILM__', { timeout: 120000 });
    }
    const sid = sids[sids.length - 1];
    R.session = sid;
    await p.evaluate((tag) => window.__startSampler(tag), `@${sid}`);
    const t0 = Date.now();
    // the whole film: 180 s, then the closing; stop when the conductor reports done
    for (;;) {
      await sleep(300);
      const st = await p.evaluate(() => ({ done: !!(window.__S__ && window.__S__.done), film: !!window.__NEBULA_FILM__ }));
      if (st.done || !st.film || Date.now() - t0 > 240000) break;
    }
    // Final round: Phase 6 -> "Ready for takeoff?" -> airplane in and out -> the feedback form
    const tDone = Date.now();
    for (const ms of [700, 1700, 2700]) setTimeout(() => p.screenshot({ path: path.join(outDir, `takeoff_${i}_${ms}.png`) }).catch(() => {}), ms);
    const seq = await p.evaluate(async () => {
      const out = { takeoff_at: null, takeoff_text: '', plane_moved: false, takeoff_gone: null, feedback_at: null, feedback_during_takeoff: false, voice_during_takeoff: false };
      const t0 = performance.now();
      let lastT = null;
      while (performance.now() - t0 < 20000) {
        const tk = document.querySelector('[data-testid="takeoff"]');
        const fb = document.querySelector('[data-testid="feedback-screen"]');
        if (tk && out.takeoff_at === null) { out.takeoff_at = performance.now() - t0; out.takeoff_text = tk.innerText.replace(/\s+/g, ' ').trim(); }
        if (tk) {
          const g = tk.querySelector('svg g[style]');
          const tr = g && g.getAttribute('transform');
          if (tr && lastT && tr !== lastT) out.plane_moved = true;
          if (tr) { out.plane_path = out.plane_path || []; if (out.plane_path.length < 400) out.plane_path.push(tr); lastT = tr; }
          if (fb) out.feedback_during_takeoff = true;
          if (window.__NEBULA_SOUND__ && window.__NEBULA_SOUND__.voiceNow()) out.voice_during_takeoff = true;
        }
        if (!tk && out.takeoff_at !== null && out.takeoff_gone === null) out.takeoff_gone = performance.now() - t0;
        if (fb && out.feedback_at === null) { out.feedback_at = performance.now() - t0; break; }
        await new Promise((r) => setTimeout(r, 40));
      }
      if (out.plane_path) { const xs = out.plane_path.map((t) => +t.match(/translate\(([-\d.]+)/)[1]); out.plane_x_first = xs[0]; out.plane_x_last = xs[xs.length - 1]; out.plane_x_min = Math.min(...xs); out.plane_x_max = Math.max(...xs); delete out.plane_path; }
      return out;
    });
    R.end_sequence = seq;
    try { await p.screenshot({ path: path.join(outDir, `feedback_${i}.png`) }); } catch (e) { /* */ }
    await sleep(500);
    R.film_seconds = Math.round((Date.now() - t0) / 100) / 10;
    const S = await p.evaluate(() => {
      clearInterval(window.__SAMPLER__);
      return { ...window.__S__, voiceLog: window.__FILM_VOICE_LOG__ || [], wipes: window.__WIPES__ };
    });
    R.page_errors = errors;
    // YES -> first audible narration (the first clip the film actually started, read from the page's own clock)
    const firstClip = (S.voiceLog || []).find((v) => v.key.endsWith(`@${sid}`));
    R.yes_to_first_audio = firstClip && R.yes_at_page ? Math.round((firstClip.at - R.yes_at_page) * 100) / 100 : null;
    R.voice_keys_other_sessions = (S.voiceLog || []).filter((v) => !v.key.endsWith(`@${sid}`)).map((v) => v.key);
    R.console_errors = consoleErrors;
    // the presentation as the backend built it for this session (plan + narration clips)
    const content = await getJSON(`${API}/visitor/presentation/${sid}`);
    const plan = content.film_timeline.plan;
    const tl = await getJSON(`${API}/visitor/film-timeline/${sid}?narration_only=true`);
    R.company = plan.company;
    const scenes = plan.scenes;
    const evBy = new Map(S.ev.map((e) => [e.key, e]));
    // the engine's own record of each clip start (offset into the clip when it was started): exact even when the
    // page's sampler was itself held up by a stall
    const startOff = new Map();
    for (const v of S.voiceLog || []) if (!startOff.has(v.key)) startOff.set(v.key, v.offset);
    const allCaps = scenes.map((sc) => Object.fromEntries((sc.captions || []).map((x) => [x.id, x.text])));
    const rows = [];
    const lines = [];
    let maxErr = 0;
    scenes.forEach((sc, k) => {
      const clips = (tl.scenes[k] || {}).voice || [];
      const vs = sc.voice_script || [];
      const payloadStr = [...new Set(flatStrings(sc.payload).map((s) => s.trim()).filter((s) => s.length >= 4 && s.length <= 48))];
      clips.forEach((cl, ci) => {
        const key = `${k}|${ci}@${sid}`;
        const e = evBy.get(key);
        const v = vs[ci] || {};
        const beatCap = allCaps[k][cl.beat] || '';
        const L = { scene: k, phase: PHASE[k], beat: cl.beat, text: cl.text, start: cl.start, choice: v.choice, options: v.options, caption: beatCap, played: !!e };
        if (!e) {
          fail('missing narration', PHASE[k], cl.beat, cl.text, 'clip never played', cl.audio_url ? 'clip ready but not started' : 'clip not recorded');
          lines.push(L);
          return;
        }
        L.start_error = Math.round((e.said - cl.start) * 1000) / 1000;
        L.from = Math.round((startOff.has(key) ? startOff.get(key) : e.pos) * 100) / 100;
        L.seen_at_pos = Math.round(e.pos * 100) / 100;
        L.cap_start = e.capStart;
        L.cap_end = e.endSnap && e.endSnap.cap;
        L.end_scene = e.endSnap && e.endSnap.idx;
        L.cut = !!(e.cutBy && e.cutLeft > 0.25);
        maxErr = Math.max(maxErr, Math.abs(L.start_error));
        // the caption on screen as the line begins (or within 0.35 s) and as it ends belongs to the line's own beat
        const inBeat = (shown) => !!shown && !!beatCap && (norm(beatCap).includes(norm(shown)) || norm(shown).includes(norm(beatCap).slice(0, 40)));
        L.caption_at_start_ok = inBeat(e.capStart) || inBeat(e.capSoon);
        L.caption_at_end_ok = !e.endSnap || inBeat(e.endSnap.cap) || (e.endSnap.mode === 'tail');
        // what the line names from the scene's own content (sources, fields, teams, outcomes, platform...) is on screen
        // (canvas text or caption) while it is said
        const said = norm(cl.text);
        const seen = norm([e.drawnStart, e.mid && e.mid.drawn, e.endSnap && e.endSnap.drawn, e.capStart, e.capSoon, e.mid && e.mid.cap, e.endSnap && e.endSnap.cap].join(' '));
        const terms = payloadStr.filter((s) => {
          const n = norm(s);
          return n.length >= 4 && new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(said);
        });
        // the close's "Let's stay connected" is the title of the contact form that opens as the film ends (a hand-over
        // to the next screen, not a description of the picture): recorded, not required on the canvas
        L.handover = terms.filter((x) => norm(x) === norm("Let's stay connected"));
        terms.splice(0, terms.length, ...terms.filter((x) => norm(x) !== norm("Let's stay connected")));
        L.terms = terms;
        // kinetic headlines are drawn letter by letter without their spaces: compare without spaces as well
        const seenTight = seen.replace(/ /g, '');
        L.terms_missing = terms.filter((s) => !seen.includes(norm(s)) && !seenTight.includes(norm(s).replace(/ /g, '')));
        L.ok_timing = Math.abs(L.start_error) <= 0.35 && L.from <= 0.3;
        L.ok = L.ok_timing && L.caption_at_start_ok && L.caption_at_end_ok && L.end_scene === k && !L.cut && L.terms_missing.length === 0;
        L.frame_gap_ms = e.stall || 0;
        L.audio_lag = Math.round((e.audioLag || 0) * 1000) / 1000;
        if (!L.ok_timing) fail('narration timing', PHASE[k], cl.beat, `starts at ${cl.start.toFixed(2)} s from its first word`, `started at ${e.said.toFixed(2)} s from ${e.pos.toFixed(2)} s into the clip`, e.stall >= 250 ? `renderer frame gap of ${e.stall} ms just before the line (headless stall)` : 'late start without a frame gap');
        if (!L.caption_at_start_ok) fail('slide/audio sync (start)', PHASE[k], cl.beat, beatCap, `caption at line start: “${e.capStart}”`, 'caption of another beat on screen when the line began');
        if (!L.caption_at_end_ok) fail('slide/audio sync (end)', PHASE[k], cl.beat, beatCap, `caption at line end: “${e.endSnap && e.endSnap.cap}”`, (e.audioLag || 0) > 0.25 ? `audio output fell ${(e.audioLag).toFixed(2)} s behind real time while the line played (headless audio stall)` : 'slide advanced before the line finished');
        if (L.end_scene !== k) fail('narration ran into the next screen', PHASE[k], cl.beat, `ends in scene ${k}`, `ended in scene ${L.end_scene}`, 'line longer than its scene');
        if (L.cut) fail('audio overlap', PHASE[k], cl.beat, 'line plays to its end', `cut by ${e.cutBy} with ${e.cutLeft.toFixed(2)} s left`, 'next line started early');
        if (L.terms_missing.length) fail('narration names something not on screen', PHASE[k], cl.beat, cl.text, `not visible while said: ${L.terms_missing.join(', ')}`, 'visual/narration mismatch');
        lines.push(L);
      });
    });
    R.lines = lines;
    R.max_start_error = Math.round(maxErr * 1000) / 1000;
    // the audio files really are these lines in af_sarah (their own sidecar metadata)
    const fileIssues = [];
    for (const sc of tl.scenes) for (const cl of sc.voice || []) {
      const id = (cl.audio_url || '').split('/').pop().replace('.wav', '');
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(TTS, id + '.json'), 'utf8'));
        if (meta.voice !== 'af_sarah') fileIssues.push(`${cl.beat}: voice ${meta.voice}`);
        if (norm(meta.text).replace(/ e c i /g, ' eci ') !== norm(cl.text) && !norm(meta.text).includes(norm(cl.text).slice(0, 30))) fileIssues.push(`${cl.beat}: file text “${meta.text.slice(0, 60)}”`);
      } catch (err) {
        fileIssues.push(`${cl.beat}: no recording (${id || 'no url'})`);
      }
    }
    R.audio_file_issues = fileIssues;
    fileIssues.forEach((x) => fail('cached audio does not match the line', '-', x.split(':')[0], 'af_sarah recording of the exact line', x, 'stale or missing cache entry'));
    // isolation: no clip from another session, nothing before the film, nothing after it
    const foreign = S.ev.filter((e) => !e.key.endsWith(`@${sid}`));
    R.stray = S.stray.slice(0, 5);
    if (foreign.length) fail('stale audio', '-', '-', `only this session's clips (@${sid})`, foreign.map((e) => e.key).join(', '), 'clip from another session');
    if (S.stray.length) fail('stale audio', '-', '-', 'silence after the film', JSON.stringify(S.stray.slice(0, 3)), 'clip still playing after the film');
    // greeting
    const g = lines.find((l) => l.scene === 0 && l.beat === 'greet');
    const nm = spokenName(c.company || c.typed);
    const greetOk = !!g && g.played && /welcome/i.test(g.text) && (!nm || g.text.includes(nm)) && g.ok;
    if (g && nm && !g.text.includes(nm)) fail('company greeting', PHASE[0], 'greet', `greeting with “${nm}”`, g.text, 'name not in greeting');
    // storytelling: no caption read aloud as the narration; sector-specific lines carry their sector's terms
    const captionRead = lines.filter((l) => l.options > 1 && l.choice === l.options - 1);
    captionRead.forEach((l) => fail('caption read instead of story', l.phase, l.beat, 'a story wording', l.text, 'no story wording fitted the time'));
    const industryTerms = lines.filter((l) => (l.terms || []).length).length;
    const wipesAfterYes = yesWipes;
    if (c.company && wipesAfterYes) fail('company confirmation transition', '-', 'YES', 'no wipe after YES', `${wipesAfterYes} wipe(s)`, 'slab wipe still shown');
    const per = (k) => {
      const ls = lines.filter((l) => l.scene === k);
      return ls.length > 0 && ls.every((l) => l.played && l.ok) && !captionRead.some((l) => l.scene === k);
    };
    const T = (ok) => (ok ? 'Pass' : 'Fail');
    R.table = {
      'Welcome company greeting': T(greetOk),
      'Phase 0 narration': T(per(0)),
      'Phase 1 narration': T(per(1)),
      'Phase 2 narration': T(per(2)),
      'Phase 3 narration': T(per(3)),
      'Phase 4 narration': T(per(4)),
      'Phase 5 narration': T(per(5)),
      'Phase 6 narration': T(per(6)),
      'Slide and audio synchronisation': T(lines.every((l) => l.played && l.ok_timing && l.caption_at_start_ok && l.caption_at_end_ok && l.end_scene === l.scene)),
      'Industry-specific storytelling': T(captionRead.length === 0 && industryTerms >= 6 && lines.every((l) => !(l.terms_missing || []).length)),
      'Audio overlap': T(!lines.some((l) => l.cut) && foreign.length === 0 && S.stray.length === 0),
      'Missing or incorrect narration': T(lines.every((l) => l.played) && fileIssues.length === 0 && lines.length >= 30),
    };
    R.passed = Object.values(R.table).every((x) => x === 'Pass') && errors.length === 0;
    R.lines_total = lines.length;
    R.lines_played = lines.filter((l) => l.played).length;
    R.industry_term_lines = industryTerms;
    R.wipes_after_yes = wipesAfterYes;
    R.scene_changes = S.scenes.map((s) => s.idx).join(',');
  } catch (err) {
    R.error = String(err && err.stack || err);
    R.passed = false;
    try {
      if (p) await p.screenshot({ path: path.join(outDir, `err_${i}.png`) });
    } catch (e) {
      /* */
    }
  } finally {
    await b.close().catch(() => {});
  }
  R.finished = new Date().toISOString();
  fs.writeFileSync(path.join(outDir, `combo_${String(i).padStart(2, '0')}_${label.replace(/[\/]/g, '_')}.json`), JSON.stringify(R, null, 1));
  const failsShort = R.error ? 'ERROR ' + R.error.split('\n')[0] : R.failures.map((f) => `${f.test}@${f.phase}/${f.slide}`).slice(0, 6).join('; ');
  console.log(`${String(i).padStart(2)} ${label.padEnd(42)} ${R.passed ? 'PASS' : 'FAIL'}  lines ${R.lines_played}/${R.lines_total} maxErr ${R.max_start_error}s  ${failsShort}`);
  return R;
}

(async () => {
  const from = +fromArg;
  const to = Math.min(+toArg, combos.length);
  const only = process.env.R15_ONLY ? process.env.R15_ONLY.split(',').map(Number) : null;
  for (let i = from; i < to; i++) {
    if (only && !only.includes(i)) continue;
    await runCombo(i, combos[i]); // one at a time; the browser is closed (reset) before the next one starts
    await sleep(1500);
  }
  console.log('finished');
})();
