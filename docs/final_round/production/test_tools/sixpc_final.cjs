// Final round, six-screen simulation (one headless Chrome per screen on this one PC; not physical display PCs):
// a company never presented before goes laptop (Welcome + Phase 0) -> PC1 ... PC6. Checks: no wipe when the company is
// entered on the laptop; each screen plays its own scene's narration (this visitor's clips, from their first word);
// PC6: Phase 6 -> "Ready for takeoff?" (airplane moving in and out) -> the existing contact form, never the form first;
// reloading PC6 on the form does not replay the takeoff. Uses the running scratch stack (:5176 -> :8001).
// usage: node sixpc_final.cjs <outDir> "<company search text>" "<match>"
const path = require('path');
const fs = require('fs');
const puppeteer = require('D:/NEBULA/nebula-intelligence-evolution/frontend/node_modules/puppeteer-core');
const [outDir, query = 'Cistron Biological', match = 'cistron'] = process.argv.slice(2);
const BASE = 'http://127.0.0.1:5176';
const API = 'http://127.0.0.1:8001/api/v1';
const SCREENS = ['phase-1', 'phase-2', 'phase-3', 'phase-4', 'phase-5', 'phase-6'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + detail : ''}`); };
const call = async (method, p, body) => {
  const r = await fetch(`${API}/${p}`, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const state = async () => (await call('GET', 'show/state')).data;
const WIPES = () => {
  window.__WIPES__ = [];
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && /\bz-\[60\]/.test(n.className || '') && /\bfixed\b/.test(n.className || '')) window.__WIPES__.push({ at: performance.now(), kind: n.childElementCount >= 3 ? 'slab' : 'iris', url: location.pathname, screen: (document.querySelector('[data-testid="confirm-yes"]') ? 'confirm' : document.querySelector('[data-testid="prep-message"]') ? 'prep' : document.querySelector('input[placeholder^="Type or speak company name"]') ? 'search' : 'other') }); })
    .observe(document, { childList: true, subtree: true });
};

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const ARGS = ['--autoplay-policy=no-user-gesture-required', '--no-sandbox', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
  const browsers = [];
  const errors = [];
  const open = async (url, w = 1280, h = 720) => {
    const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ARGS, protocolTimeout: 180000 });
    browsers.push(b);
    const p = (await b.pages())[0] || (await b.newPage());
    await p.setViewport({ width: w, height: h });
    p.on('dialog', (d) => d.accept());
    p.on('pageerror', (e) => errors.push(`${url}: ${e.message}`));
    await p.evaluateOnNewDocument(WIPES);
    // every WebSocket the page opens, so a test can cut this device's connection (a network drop on this PC only)
    await p.evaluateOnNewDocument(() => {
      const W = window.WebSocket;
      window.__WS__ = [];
      window.WebSocket = function (...a) { const ws = new W(...a); window.__WS__.push(ws); return ws; };
      window.WebSocket.prototype = W.prototype;
      Object.assign(window.WebSocket, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
    });
    await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    return p;
  };
  const waitFor = async (fn, ms, label) => {
    const t = Date.now();
    while (Date.now() - t < ms) { const v = await fn().catch(() => null); if (v) return v; await sleep(250); }
    throw new Error(`timeout: ${label}`);
  };
  const disp = {};
  const dstate = (s) => disp[s].evaluate(() => {
    const r = document.querySelector('[data-testid="display-root"]');
    return { state: r?.dataset.state, session: r?.dataset.session || null };
  });
  try {
    for (const s of SCREENS) disp[s] = await open(`${BASE}/display/${s}`);
    const lap = await open(`${BASE}/`, 1600, 1000);
    await sleep(4000);
    let st = await state();
    check('six display stations online', st.stations.length === 6 && st.stations.every((s) => s.state === 'AVAILABLE'), st.stations.map((s) => `PC${s.station}:${s.state}`).join(' '));

    // identify on the laptop (search), confirm YES
    await waitFor(() => lap.evaluate(() => !!Array.from(document.querySelectorAll('button')).find((x) => /search/i.test(x.innerText.trim()))), 90000, 'homepage');
    const w0 = await lap.evaluate(() => window.__WIPES__.length);
    await lap.evaluate(() => Array.from(document.querySelectorAll('button')).find((x) => /search/i.test(x.innerText.trim()))?.click());
    await lap.waitForSelector('input[placeholder^="Type or speak company name"]', { timeout: 20000 });
    await lap.type('input[placeholder^="Type or speak company name"]', query, { delay: 25 });
    await sleep(2500);
    const wSel = await lap.evaluate(() => performance.now());
    await lap.evaluate((m) => Array.from(document.querySelectorAll('div.cursor-pointer')).find((x) => x.innerText.toLowerCase().includes(m))?.click(), match);
    const tSel = Date.now();
    await lap.waitForSelector('[data-testid="confirm-yes"]', { timeout: 30000, visible: true }).then(() => sleep(1500)).then(() => lap.click('[data-testid="confirm-yes"]')).catch(() => { /* may auto-advance */ });
    const v = await waitFor(async () => { const s = (await state()).sessions.filter((x) => x.company_name.toLowerCase().includes(match)).sort((a, b) => b.created_at - a.created_at)[0]; return s && s.state === 'INTRO_PLAYING' ? s : null; }, 240000, 'intro');
    const SID = v.session_id;
    const wl = (await lap.evaluate(() => window.__WIPES__)).slice(w0);
    const entry = wl.filter((w) => w.at > wSel);
    check('no wipe from choosing the company to its presentation (confirmation -> preparation -> presentation)', entry.length === 0, `${entry.length} wipe(s) after the company was chosen; before it: ${wl.filter((w) => w.at <= wSel).map((w) => w.kind + ' into ' + w.screen).join(', ') || 'none'}; entry took ${((Date.now() - tSel) / 1000).toFixed(1)} s incl. preparation`);
    await waitFor(() => lap.evaluate(() => (window.__FILM_VOICE_LOG__ || []).length > 0), 20000, 'laptop narration');

    if (process.env.INCIDENTS) {
      // 1. network drop on PC2 only (its WebSocket closed and the PC offline for 6 s) while it plays Phase 2; the
      //    backend keeps running. The visitor must carry on by itself.
      await waitFor(async () => { const r = await dstate('phase-2'); return r.session === SID && r.state === 'playing'; }, 120000, 'PC2 playing');
      await sleep(4000);
      const d2 = disp['phase-2'];
      await d2.setOfflineMode(true);
      await d2.evaluate(() => (window.__WS__ || []).forEach((w) => { try { w.close(); } catch (e) { /* */ } }));
      let sawDown = false;
      for (let i = 0; i < 20 && !sawDown; i++) { sawDown = await d2.evaluate(() => (window.__WS__ || []).every((w) => w.readyState !== 1)); if (!sawDown) await sleep(150); }
      await sleep(6000);
      const tBack = Date.now();
      await d2.setOfflineMode(false);
      const reconnected = await waitFor(async () => (await d2.evaluate(() => (window.__WS__ || []).some((w) => w.readyState === 1))) && Date.now(), 30000, 'PC2 socket back').catch(() => null);
      const r2 = await dstate('phase-2');
      check('PC2 loses its network for 6 s mid-Phase 2: reconnects by itself and keeps playing this visitor', sawDown && !!reconnected && r2.session === SID && r2.state === 'playing',
        `socket closed=${sawDown}; reconnected ${reconnected ? ((reconnected - tBack) / 1000).toFixed(1) + ' s after the network returned' : 'NOT within 30 s'}; PC2 ${r2.state}`);

      // 2. the laptop's backend restarts while PC4 plays Phase 4: by design the visitor becomes INTERRUPTED (never resumed
      //    silently); the admin recovers it and Phase 4 replays on PC4, then the journey continues to PC6.
      await waitFor(async () => { const r = await dstate('phase-4'); return r.session === SID && r.state === 'playing'; }, 180000, 'PC4 playing');
      await sleep(4000);
      const { execSync, spawn } = require('child_process');
      execSync('powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 8001 -State Listen -ErrorAction SilentlyContinue; if ($c) { Stop-Process -Id $c.OwningProcess -Force }"');
      const tDown = Date.now();
      await sleep(3000);
      spawn('D:/NEBULA/nebula-intelligence-evolution/backend/.venv/Scripts/python.exe', ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', '8001'],
        { cwd: 'D:/NEBULA/nebula-intelligence-evolution/backend', env: { ...process.env, NEBULA_EXHIBITION_DIR: process.env.NET_EXH, EXHIBITION_SUPABASE_SYNC: '0' }, detached: true, stdio: 'ignore' }).unref();
      const up = await waitFor(async () => (await fetch(`${API}/show/state`)).ok && Date.now(), 60000, 'backend back');
      const interrupted = await waitFor(async () => (await state()).sessions.find((x) => x.session_id === SID && x.state === 'INTERRUPTED'), 20000, 'interrupted').catch(() => null);
      // the displays come back online before the admin acts
      const online = await waitFor(async () => { const s2 = await state(); return s2.stations.every((x) => x.state !== 'OFFLINE') && Date.now(); }, 60000, 'stations online').catch(() => null);
      const rec = await call('POST', 'show/recover', { session_id: SID });
      const replay = await waitFor(async () => { const r = await dstate('phase-4'); return r.session === SID && r.state === 'playing' && Date.now(); }, 90000, 'Phase 4 replays').catch(() => null);
      check('backend restart mid-Phase 4: visitor INTERRUPTED (by design), displays back online, admin Recover replays Phase 4 on PC4',
        !!interrupted && !!online && rec.status === 200 && !!replay,
        `backend back ${((up - tDown) / 1000).toFixed(1)} s after it stopped; stations online ${online ? ((online - up) / 1000).toFixed(1) + ' s later' : 'NOT'}; recover HTTP ${rec.status}; PC4 replaying ${replay ? ((replay - up) / 1000).toFixed(1) + ' s after the backend was back' : 'NO'}`);
    }
    // follow the visitor through PC6
    const seenPc6 = [];
    let plane = { moved: false, xs: [] };
    const tEnd = Date.now();
    let formAt = null;
    while (Date.now() - tEnd < 400000) {
      const r = await dstate('phase-6');
      if (r.session === SID || r.state === 'takeoff' || r.state === 'feedback') {
        if (!seenPc6.length || seenPc6[seenPc6.length - 1] !== r.state) seenPc6.push(r.state);
        if (r.state === 'takeoff') {
          const tr = await disp['phase-6'].evaluate(() => document.querySelector('[data-testid="takeoff"] svg g[style]')?.getAttribute('transform') || '');
          const x = +(tr.match(/translate\(([-\d.]+)/) || [])[1];
          if (!Number.isNaN(x)) plane.xs.push(x);
          if (plane.xs.length === 8) await disp['phase-6'].screenshot({ path: path.join(outDir, 'pc6_takeoff.png') }).catch(() => {});
        }
        if (r.state === 'feedback') { formAt = Date.now(); break; }
      }
      await sleep(r.state === 'takeoff' ? 60 : 400);
    }
    plane.moved = plane.xs.length > 3 && Math.max(...plane.xs) - Math.min(...plane.xs) > 600;
    const order = seenPc6.filter((s) => s === 'playing' || s === 'takeoff' || s === 'feedback').join(' -> ');
    check('PC6: Phase 6 -> takeoff -> contact form (never the form first)', /playing -> takeoff -> feedback$/.test(order) && !/feedback.*takeoff/.test(order), order);
    check('PC6: the airplane flies across (in at the left, out at the right)', plane.moved && Math.min(...plane.xs) < 0 && Math.max(...plane.xs) > 1600, `x from ${Math.min(...plane.xs).toFixed(0)} to ${Math.max(...plane.xs).toFixed(0)} (${plane.xs.length} samples; viewBox width 1600)`);
    const form = await disp['phase-6'].evaluate(() => !!document.querySelector('[data-testid="display-feedback"]') && /Let.s Stay Connected/i.test(document.body.innerText));
    check('PC6: the existing contact form ("Let\'s Stay Connected") is shown after the takeoff', form);
    await disp['phase-6'].screenshot({ path: path.join(outDir, 'pc6_form.png') }).catch(() => {});
    const logs = { laptop: await lap.evaluate(() => window.__FILM_VOICE_LOG__ || []) };
    for (const s of SCREENS) logs[s] = await disp[s].evaluate(() => window.__FILM_VOICE_LOG__ || []);
    // reload PC6 on the form: straight back to the form, no second takeoff
    await disp['phase-6'].reload({ waitUntil: 'domcontentloaded' });
    const after = [];
    const tR = Date.now();
    while (Date.now() - tR < 8000) { const r = await dstate('phase-6').catch(() => ({})); if (r.state && after[after.length - 1] !== r.state) after.push(r.state); await sleep(100); }
    check('PC6 reload on the form: the form again, the takeoff not replayed', !after.includes('takeoff') && after.includes('feedback'), after.join(' -> '));

    // narration per screen: this visitor's clips of each screen's own scene, each from its first word
    const per = [];
    const tl = (await call('GET', `visitor/film-timeline/${SID}?narration_only=true`)).data;
    fs.writeFileSync(path.join(outDir, 'voice_logs.json'), JSON.stringify({ SID, logs, clips: (tl.scenes || []).map((sc) => (sc.voice || []).map((c) => ({ start: c.start, dur: c.duration, text: c.text.slice(0, 60) }))) }, null, 1));
    const want = (tl.scenes || []).map((sc) => (sc.voice || []).length);
    const screens = ['laptop', ...SCREENS];
    screens.forEach((s, k) => {
      const mine = (logs[s] || []).filter((e) => e.key.endsWith(`@${SID}`));
      const scene = mine.filter((e) => e.key.startsWith(`${k}|`));
      const foreign = mine.length - scene.length;
      const late = scene.filter((e) => e.offset > 0.3).length;
      const uniq = new Set(scene.map((e) => e.key)).size;
      per.push(`${s}: ${uniq}/${want[k]}${late ? ` (${late} joined late)` : ''}${foreign ? ` (${foreign} other)` : ''}`);
    });
    const allOk = screens.every((s, k) => {
      const scene = (logs[s] || []).filter((e) => e.key.endsWith(`@${SID}`) && e.key.startsWith(`${k}|`));
      return new Set(scene.map((e) => e.key)).size === want[k] && scene.every((e) => e.offset <= 0.3);
    });
    check('every screen played every line of its own scene for this visitor, from the first word', allOk, per.join('; '));
    const tr = (await call('GET', `show/transitions/${SID}`)).data.transitions || [];
    const comp = tr.filter((t) => t.kind === 'PHASE_COMPLETED');
    check('phases 0-6 all completed in order (a recovered phase may appear twice)', [...new Set(comp.map((t) => t.from_phase))].join(',') === '0,1,2,3,4,5,6', comp.map((t) => `${t.from_phase}:${Math.round(t.played)}`).join(','));
    await call('POST', 'show/close', { session_id: SID }); // staff closes the contact step: no test contact record
    check('no page errors', errors.length === 0, errors.slice(0, 3).join(' | '));
  } catch (e) {
    check('run finished', false, e.message);
  } finally {
    for (const b of browsers) await b.close().catch(() => {});
    const failed = results.filter((r) => !r.ok);
    console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
    fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
    process.exit(0);
  }
})();
