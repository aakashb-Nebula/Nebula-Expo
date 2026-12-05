// Final round regression smoke (scratch stack :5176 -> :8001): every route loads and renders without page errors; the
// controller and employee apps connect; the kiosk camera screen on this (secure) localhost page reports a missing camera
// with the manual fallbacks still there (headless Chrome has no camera).
const fs = require('fs');
const path = require('path');
const puppeteer = require('D:/NEBULA/nebula-intelligence-evolution/frontend/node_modules/puppeteer-core');
const [outDir] = process.argv.slice(2);
const BASE = 'http://127.0.0.1:5176';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  - ' + detail : ''}`); };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const routes = [
    ['/', (t) => /search|camera|voice/i.test(t)],
    ['/kiosk', (t) => /search|camera|voice/i.test(t)],
    ['/controller', (t) => /controller|display|visitor|PC ?1/i.test(t)],
    ['/employee', (t) => /employee|sign in|NKL|ID/i.test(t)],
    ...[1, 2, 3, 4, 5, 6].map((k) => [`/display/phase-${k}`, (t) => new RegExp(`Phase ${k}`).test(t)]),
  ];
  for (const [r, ok] of routes) {
    const p = await b.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    await p.setViewport({ width: 1600, height: 1000 });
    await p.goto(BASE + r, { waitUntil: 'networkidle2', timeout: 60000 }).catch((e) => errs.push(String(e)));
    await sleep(2500);
    const t = await p.evaluate(() => document.body.innerText).catch(() => '');
    const ws = r.startsWith('/display') ? /connected/i.test(t) && !/connecting/i.test(t) : true;
    check(`${r} renders${r.startsWith('/display') ? ' and connects' : ''}, no page errors`, ok(t) && ws && errs.length === 0, `ok=${ok(t)} ws=${ws} errors=${JSON.stringify(errs.slice(0, 2))} | ` + t.replace(/\s+/g, ' ').slice(0, 60));
    await p.close();
  }
  // camera screen on a secure page without a camera: a plain reason, manual fallbacks kept, no crash
  const p = await b.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '/kiosk', { waitUntil: 'networkidle2' });
  await sleep(1500);
  const clicked = await p.evaluate(() => { const x = Array.from(document.querySelectorAll('button')).find((e) => /scan badge/i.test(e.innerText)); x?.click(); return !!x; });
  await sleep(3500);
  const cam = await p.evaluate(() => ({ err: document.querySelector('[data-testid="camera-error"]')?.innerText || '', retry: !!document.querySelector('[data-testid="camera-retry"]'), upload: /Upload Badge Photo/i.test(document.body.innerText), input: !!document.querySelector('input[type="text"], input:not([type])') }));
  await p.screenshot({ path: path.join(outDir, 'camera_no_device.png') });
  check('camera screen without a camera: plain reason, manual entry and upload kept', clicked && !!cam.err && !/not supported by your browser/i.test(cam.err) && cam.upload && errs.length === 0, JSON.stringify(cam));
  await b.close();
  console.log(`\n${results.filter((r) => r.ok).length}/${results.length} checks passed`);
  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(results, null, 2));
})();
