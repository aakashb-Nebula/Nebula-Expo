// Round 15 extra checks (headless Chrome, scratch stack): company confirmation YES without the slab wipe, microphone
// denied / insecure page with manual fallback, and visitor-to-visitor audio isolation on the kiosk.
// usage: node r15_extra.cjs <outDir> <base e.g. http://127.0.0.1:5177> <lanBase e.g. http://192.168.1.7:5177> [only]
const fs = require('fs');
const path = require('path');
const puppeteer = require('D:/NEBULA/nebula-intelligence-evolution/frontend/node_modules/puppeteer-core');
const [outDir, BASE, LAN, only = ''] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok: !!ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  — ' + detail : ''}`);
};
fs.mkdirSync(outDir, { recursive: true });
const run = (k) => !only || only.split(',').includes(k);

const WIPES = () => {
  window.__WIPES__ = [];
  new MutationObserver((ms) => {
    for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && /\bz-\[60\]/.test(n.className || '') && /\bfixed\b/.test(n.className || '')) window.__WIPES__.push({ at: performance.now(), path: location.pathname });
  }).observe(document, { childList: true, subtree: true });
};
async function launch(extra = [], fakeUi = true) {
  return puppeteer.launch({
    executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    headless: 'new',
    args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', ...(fakeUi ? ['--use-fake-ui-for-media-stream'] : []), '--use-fake-device-for-media-stream', ...extra],
    protocolTimeout: 180000,
  });
}
async function open(b, url) {
  const p = await b.newPage();
  p.errors = [];
  p.consoleLines = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  p.on('console', (m) => p.consoleLines.push(`${m.type()}: ${m.text()}`));
  p.on('dialog', (d) => d.accept());
  await p.setViewport({ width: 1600, height: 1000 });
  await p.evaluateOnNewDocument(WIPES);
  await p.goto(url, { waitUntil: 'networkidle2', timeout: 90000 });
  await p.waitForSelector('[data-testid="home-search-input"]', { timeout: 30000 });
  return p;
}
const visible = (p, sel) => p.$(sel).then(async (h) => !!h && (await h.evaluate((e) => !!(e.offsetWidth || e.offsetHeight))));
async function pickCompany(p, name) {
  await p.type('[data-testid="home-search-input"]', name, { delay: 20 });
  await p.waitForSelector('[data-testid="home-search-hit"]', { timeout: 15000 });
  await (await p.$('[data-testid="home-search-hit"]')).click();
  await p.waitForSelector('[data-testid="confirm-yes"]', { timeout: 20000, visible: true });
}
async function typedVisitor(p, name, sector, sub) {
  await p.type('[data-testid="home-search-input"]', name, { delay: 20 });
  await sleep(600);
  await p.keyboard.press('Enter');
  await p.waitForSelector(`[data-testid="sector-${sector}"]`, { timeout: 30000, visible: true });
  await sleep(300);
  await p.click(`[data-testid="sector-${sector}"]`);
  await p.waitForSelector(`[data-testid="subsector-${sub}"]`, { timeout: 8000, visible: true });
  await p.click(`[data-testid="subsector-${sub}"]`);
}

(async () => {
  // ------------------------------------------------------------ 1. YES goes straight on (kiosk and the laptop route)
  if (run('yes')) {
    for (const [route, label] of [['/kiosk', 'kiosk'], ['/', 'laptop (multi-screen visitor app)']]) {
      const b = await launch();
      const p = await open(b, BASE + route);
      await pickCompany(p, 'CRI Pumps');
      await sleep(800);
      const before = await p.evaluate(() => window.__WIPES__.length);
      await p.screenshot({ path: path.join(outDir, `yes_${label.split(' ')[0]}_1_confirm.png`) });
      const t0 = Date.now();
      await p.click('[data-testid="confirm-yes"]');
      // sample the screen for 6 s after YES: any wipe, and what is shown
      const seen = [];
      for (let i = 0; i < 24; i++) {
        await sleep(250);
        seen.push(await p.evaluate(() => ({ wipes: window.__WIPES__.length, film: !!window.__NEBULA_FILM__, prep: /Preparing|Reading public information/i.test(document.body.innerText) })));
        if (i === 2) await p.screenshot({ path: path.join(outDir, `yes_${label.split(' ')[0]}_2_after_yes.png`) });
      }
      const wipes = seen[seen.length - 1].wipes - before;
      check(`${label}: YES on the company confirmation goes straight on with no left-to-right wipe`, wipes === 0, `${wipes} wipe(s) in 6 s after YES; film started: ${seen.some((s) => s.film)}; ${Date.now() - t0} ms`);
      check(`${label}: the next existing step follows YES (preparation, then the presentation)`, seen.some((s) => s.film || s.prep));
      await p.screenshot({ path: path.join(outDir, `yes_${label.split(' ')[0]}_3_next.png`) });
      check(`${label}: no page errors in the YES flow`, p.errors.length === 0, p.errors.join(' | '));
      await b.close();
    }
    // the other way out of the confirmation keeps its behaviour
    const b = await launch();
    const p = await open(b, BASE + '/kiosk');
    await pickCompany(p, 'CRI Pumps');
    await p.click('[data-testid="confirm-no"]');
    await sleep(1500);
    check('“Select another company” still returns to the company search', !(await p.$('[data-testid="confirm-yes"]')) && /search|company/i.test(await p.evaluate(() => document.body.innerText)));
    await b.close();
  }

  // ------------------------------------------------------------ 2. microphone denied: message, no recogniser error, manual entry
  if (run('mic')) {
    for (const mode of ['denied', 'dismissed']) {
      const b = await launch([], mode !== 'dismissed'); // 'dismissed': no fake UI, the permission prompt is refused by headless Chrome
      const ctx = b.defaultBrowserContext();
      const origin = new URL(BASE).origin;
      if (mode === 'denied') {
        const cdp = await b.target().createCDPSession();
        await cdp.send('Browser.setPermission', { origin, permission: { name: 'microphone' }, setting: 'denied' });
      }
      const p = await open(b, BASE + '/kiosk');
      // the voice modal
      const btns = await p.$$('button');
      for (const x of btns) if (/Say your company/i.test(await x.evaluate((e) => e.innerText))) { await x.click(); break; }
      await sleep(3000);
      const msg = await p.$eval('[data-testid="voice-mic-error"]', (e) => e.innerText).catch(() => '');
      await p.screenshot({ path: path.join(outDir, `mic_${mode}_voice_modal.png`) });
      check(`microphone ${mode}: the voice screen says why voice is unavailable`, /blocked|denied|type your company/i.test(msg), msg);
      const notAllowed = p.consoleLines.filter((l) => /Speech recognition error/i.test(l));
      check(`microphone ${mode}: no “Speech recognition error: not-allowed” warning`, notAllowed.length === 0, notAllowed.join(' | ') || p.consoleLines.filter((l) => /\[voice\]/.test(l)).join(' | '));
      check(`microphone ${mode}: nothing is taken as a recognised company`, !(await p.$('[data-testid="confirm-yes"]')) && !(await p.$('[data-testid="sector-select"]')));
      // manual entry remains: switch to search and pick a company by typing
      const sw = await p.$$('button');
      for (const x of sw) if (/Search with keyboard instead/i.test(await x.evaluate((e) => e.innerText))) { await x.click(); break; }
      await sleep(800);
      const input = (await p.$('input[type="text"], input:not([type])'));
      if (input) {
        await input.type('CRI Pumps', { delay: 20 });
        await sleep(2500);
      }
      const typed = await p.evaluate(() => document.body.innerText);
      check(`microphone ${mode}: typing the company name still works`, /CRI Pumps/i.test(typed), '');
      await p.screenshot({ path: path.join(outDir, `mic_${mode}_manual_search.png`) });
      // the confirmation screen: says voice answers are off, and the buttons work
      const p2 = await open(b, BASE + '/kiosk');
      await pickCompany(p2, 'CRI Pumps');
      await sleep(2500);
      const cm = await p2.$eval('[data-testid="confirm-mic-error"]', (e) => e.innerText).catch(() => '');
      const pill = await p2.evaluate(() => document.body.innerText);
      await p2.screenshot({ path: path.join(outDir, `mic_${mode}_confirmation.png`) });
      check(`microphone ${mode}: the confirmation screen explains it and asks for a tap`, /blocked|denied|type your company/i.test(cm) && /Tap Yes/i.test(pill), cm);
      await p2.click('[data-testid="confirm-yes"]');
      const film = await p2.waitForFunction('window.__NEBULA_FILM__', { timeout: 60000 }).then(() => true).catch(() => false);
      check(`microphone ${mode}: tapping YES continues to the presentation`, film);
      check(`microphone ${mode}: no page errors`, p.errors.length === 0 && p2.errors.length === 0, [...p.errors, ...p2.errors].join(' | '));
      await b.close();
    }
    // a LAN address over plain http is not a secure page: the microphone is never requested
    if (LAN) {
      const b = await launch();
      const p = await open(b, LAN + '/kiosk');
      const secure = await p.evaluate(() => window.isSecureContext);
      const btns = await p.$$('button');
      for (const x of btns) if (/Say your company/i.test(await x.evaluate((e) => e.innerText))) { await x.click(); break; }
      await sleep(2500);
      const msg = await p.$eval('[data-testid="voice-mic-error"]', (e) => e.innerText).catch(() => '');
      await p.screenshot({ path: path.join(outDir, 'mic_insecure_lan_voice_modal.png') });
      check('LAN address over http (not a secure page): the reason is shown (https or localhost needed)', secure === false && /secure page|localhost/i.test(msg), `isSecureContext=${secure}; ${msg}`);
      check('LAN address over http: no recogniser “not-allowed” error is raised', !p.consoleLines.some((l) => /Speech recognition error/i.test(l)), p.consoleLines.filter((l) => /voice|Speech/i.test(l)).join(' | '));
      await b.close();
    }
  }

  // ------------------------------------------------------------ 3. visitor isolation: a new visitor never hears the previous one
  if (run('isolation')) {
    const b = await launch();
    const p = await open(b, BASE + '/kiosk');
    const sids = [];
    p.on('request', (r) => {
      const m = r.url().match(/\/api\/v1\/visitor\/(?:presentation|session|film-timeline)\/([0-9a-f-]{36})/);
      if (m && !sids.includes(m[1])) sids.push(m[1]);
    });
    await typedVisitor(p, 'Orvian Labs', 'healthcare', 'hospitals');
    await p.waitForFunction('window.__NEBULA_FILM__', { timeout: 120000 });
    const sidA = sids[sids.length - 1];
    // a sampler of what is audible, with the time
    await p.evaluate(() => {
      window.__AUD__ = [];
      setInterval(() => {
        const v = window.__NEBULA_SOUND__ && window.__NEBULA_SOUND__.voiceNow();
        window.__AUD__.push([performance.now(), v ? v.key : null]);
      }, 50);
    });
    await p.waitForFunction(() => { const v = window.__NEBULA_SOUND__.voiceNow(); return v && v.key.startsWith('0|0@') && v.pos > 1.5; }, { timeout: 30000 });
    const tNew = await p.evaluate(() => performance.now());
    const btns = await p.$$('button');
    for (const x of btns) if (/New Visitor/i.test(await x.evaluate((e) => e.innerText))) { await x.click(); break; }
    await p.waitForSelector('[data-testid="home-search-input"]', { timeout: 20000 });
    await sleep(1500);
    const quiet = await p.evaluate((t) => window.__AUD__.filter(([at, k]) => at > t + 400 && k), tNew);
    check('“New Visitor” in the middle of a line: the previous visitor’s voice stops (within 0.4 s)', quiet.length === 0, quiet.slice(0, 3).map((x) => x[1]).join(', '));
    await typedVisitor(p, 'Kestrel Valley Foods', 'agri', 'farming');
    await p.waitForFunction((a) => window.__NEBULA_FILM__ && performance.now() > 0, { timeout: 120000 }, sidA);
    await sleep(30000); // the new visitor's Welcome and Phase 0
    const sidB = sids[sids.length - 1];
    const aud = await p.evaluate((t) => window.__AUD__.filter(([at, k]) => at > t && k), tNew);
    const keys = [...new Set(aud.map((x) => x[1]))];
    check('the new visitor hears only their own clips (no clip of the previous session)', sidB !== sidA && keys.length > 0 && keys.every((k) => k.endsWith('@' + sidB)), keys.join(' '));
    const tl = await (await fetch(`${BASE}/api/v1/visitor/film-timeline/${sidB}?narration_only=true`)).json();
    const greet = (tl.scenes[0].voice || [])[0];
    check('the new visitor’s welcome names the new visitor', !!greet && /Kestrel Valley Foods/.test(greet.text) && !/Orvian/.test(JSON.stringify(tl)), greet && greet.text);
    const log = await p.evaluate(() => (window.__FILM_VOICE_LOG__ || []).map((x) => x.key));
    const dup = log.filter((k, i) => k.endsWith('@' + sidB) && log.indexOf(k) !== i);
    check('no line of the new visitor is played twice (no duplicate narration)', dup.length === 0, dup.join(' '));
    check('isolation: no page errors', p.errors.length === 0, p.errors.join(' | '));
    await b.close();
  }
  fs.writeFileSync(path.join(outDir, 'extra_results.json'), JSON.stringify(results, null, 1));
  console.log(`${results.filter((r) => r.ok).length}/${results.length} passed`);
})();
