// Speech recognition over the laptop's LAN address: a recorded spoken company name ("CRI Pumps", with room tone) as
// Chrome's fake microphone; the visitor taps "Say your company". Headless Chrome on this PC; not a physical microphone.
const path = require('path');
const fs = require('fs');
const puppeteer = require('D:/NEBULA/nebula-intelligence-evolution/frontend/node_modules/puppeteer-core');
const [outDir, base, clip, https] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const args = ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${clip}`, '--autoplay-policy=no-user-gesture-required'];
  if (https) args.push('--ignore-certificate-errors');
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args });
  const p = await b.newPage();
  const voiceCalls = [];
  p.on('request', (r) => { if (/voice\/(stream|transcribe)/.test(r.url())) voiceCalls.push(r.url().replace(/^https?:\/\/[^/]+/, '')); });
  await p.setViewport({ width: 1600, height: 1000 });
  await p.goto(base + '/kiosk', { waitUntil: 'networkidle2', timeout: 60000 });
  const t0 = Date.now();
  for (const btn of await p.$$('button')) if (/Say your company/.test(await btn.evaluate((e) => e.innerText))) { await btn.click(); break; }
  let ok = false;
  let err = '';
  for (let i = 0; i < 60 && !ok; i++) {
    await sleep(500);
    const body = await p.evaluate(() => document.body.innerText);
    err = await p.$eval('[data-testid="voice-mic-error"]', (e) => e.innerText).catch(() => '');
    ok = /CRI/i.test(body) && !!(await p.$('[data-testid="confirm-yes"]'));
    if (err && !https) break;
  }
  await p.screenshot({ path: path.join(outDir, `voice_${https ? 'https' : 'http'}.png`) });
  const r = https
    ? { name: 'spoken "CRI Pumps" recognised over https LAN, confirmation shown', ok, detail: `${((Date.now() - t0) / 1000).toFixed(1)} s from tapping the voice button; voice requests: ${[...new Set(voiceCalls)].join(', ') || 'browser speech'}` }
    : { name: 'plain http LAN: microphone blocked with a plain reason, typing kept', ok: !!err && !ok, detail: err };
  console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}  - ${r.detail}`);
  fs.writeFileSync(path.join(outDir, `voice_${https ? 'https' : 'http'}.json`), JSON.stringify(r, null, 2));
  await b.close();
})();
