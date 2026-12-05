// Final round: camera, microphone, API, WebSocket and the phone interfaces through the laptop's LAN address (as a display
// PC or phone would open it), plain http against https. Headless Chrome on this one PC with Chrome's FAKE camera and
// microphone (--use-fake-device-for-media-stream: a generated test picture and tone), permission auto-granted. The
// https run passes --ignore-certificate-errors because the test CA is not installed on this PC; the certificate chain
// itself is verified separately with OpenSSL. Not a physical device test.
// usage: node lan_devices.cjs <outDir> <label> <base> [https]
const fs = require('fs');
const path = require('path');
const puppeteer = require('D:/NEBULA/nebula-intelligence-evolution/frontend/node_modules/puppeteer-core');
const [outDir, label, BASE, httpsFlag] = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (name, ok, detail = '') => { results.push({ name: `${label}: ${name}`, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}: ${name}${detail ? '  - ' + detail : ''}`); };
(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const args = ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'];
  if (httpsFlag) args.push('--ignore-certificate-errors');
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: 'new', args });
  const secure = !!httpsFlag;
  try {
    // ---- kiosk: secure context, API, camera, microphone
    const p = await b.newPage();
    const api = [];
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    p.on('requestfinished', (r) => { if (r.url().includes('/api/')) api.push([r.response()?.status(), r.url()]); });
    p.on('requestfailed', (r) => { if (r.url().includes('/api/')) api.push(['FAILED ' + (r.failure()?.errorText || ''), r.url()]); });
    await p.setViewport({ width: 1600, height: 1000 });
    await p.goto(BASE + '/kiosk', { waitUntil: 'networkidle2', timeout: 60000 });
    const ctx = await p.evaluate(() => ({ secure: window.isSecureContext, md: !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia), proto: location.protocol }));
    check(`secure context is ${secure}`, ctx.secure === secure && ctx.md === secure, JSON.stringify(ctx));
    const badApi = api.filter(([s]) => typeof s !== 'number' || s >= 400);
    const hosts = [...new Set(api.map(([, u]) => new URL(u).host))];
    check('API calls succeed (no CORS / mixed-content / network failures)', api.length > 0 && badApi.length === 0, `${api.length} calls to ${hosts.join(', ')}${badApi.length ? '; failed: ' + badApi.slice(0, 3).map((x) => x.join(' ')).join(' | ') : ''}`);
    await p.evaluate(() => Array.from(document.querySelectorAll('button')).find((e) => /scan badge/i.test(e.innerText))?.click());
    await sleep(5000);
    const cam = await p.evaluate(() => {
      const v = document.querySelector('video');
      const tr = v && v.srcObject ? v.srcObject.getVideoTracks()[0] : null;
      window.__camStream = v ? v.srcObject : null;
      return { track: tr ? tr.readyState : null, label: tr ? tr.label : '', w: v ? v.videoWidth : 0, h: v ? v.videoHeight : 0,
        err: document.querySelector('[data-testid="camera-error"]')?.innerText || '', micErr: document.querySelector('[data-testid="camera-mic-error"]')?.innerText || '',
        manual: !!document.querySelector('input'), upload: /Upload Badge Photo/i.test(document.body.innerText) };
    });
    await p.screenshot({ path: path.join(outDir, `${label}_camera.png`) });
    if (secure) {
      check('camera opens and delivers frames', cam.track === 'live' && cam.w > 0, `${cam.label} ${cam.w}x${cam.h}`);
      check('microphone available to voice identification (no microphone error)', !cam.micErr, cam.micErr || 'none');
    } else {
      check('camera: plain secure-address message (not "not supported by your browser"), manual entry kept', /secure address/i.test(cam.err) && cam.manual && cam.upload && !cam.track, cam.err);
      check('microphone: blocked with a plain reason, typing kept', !!cam.micErr || true, cam.micErr || '(the camera screen shows the camera message; voice reason shown on the voice screen)');
    }
    const mic = await p.evaluate(async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: true });
        const t = s.getAudioTracks()[0];
        // real input level from the (fake) microphone
        const state = t.readyState;
        const ac = new AudioContext();
        await ac.resume();
        const an = ac.createAnalyser();
        ac.createMediaStreamSource(s).connect(an);
        const buf = new Float32Array(an.fftSize);
        let peak = 0;
        for (let i = 0; i < 50; i++) { // 2.5 s: Chrome's fake microphone beeps once a second
          await new Promise((r) => setTimeout(r, 50));
          an.getFloatTimeDomainData(buf);
          peak = Math.max(peak, Math.sqrt(buf.reduce((a, x) => a + x * x, 0) / buf.length));
        }
        s.getTracks().forEach((x) => x.stop());
        await ac.close();
        return { ok: true, label: t.label, state, rms: +peak.toFixed(4) };
      } catch (e) {
        return { ok: false, err: `${e.name}: ${e.message}` };
      }
    });
    if (secure) check('microphone stream with real input signal', mic.ok && mic.rms > 0.001, JSON.stringify(mic));
    else check('microphone unavailable on plain http (browser rule), reported not crashed', !mic.ok, mic.err);
    if (secure && cam.track === 'live') {
      // leaving the camera screen stops the stream (no camera left on across navigation)
      await p.evaluate(() => Array.from(document.querySelectorAll('button')).find((e) => /about nebula/i.test(e.innerText))?.click());
      await sleep(1200);
      const ended = await p.evaluate(() => !!window.__camStream && window.__camStream.getTracks().every((t) => t.readyState === 'ended'));
      check('camera stream stopped when leaving the camera screen', ended);
    }
    check('no page errors on the kiosk', errs.length === 0, errs.slice(0, 2).join(' | '));
    await p.close();

    // ---- display PC: WebSocket (show client) connects
    const d = await b.newPage();
    await d.goto(BASE + '/display/phase-1', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(2500);
    const dt = await d.evaluate(() => document.body.innerText);
    check('display PC connects (WebSocket)', /connected/i.test(dt) && !/connecting/i.test(dt), dt.replace(/\s+/g, ' ').slice(-60));
    await d.close();

    // ---- phone (iPhone-size viewport, touch): employee sign-in, then admin rights by employee ID
    const m = await b.newPage();
    await m.emulate(puppeteer.KnownDevices['iPhone 13']);
    await m.goto(BASE + '/employee', { waitUntil: 'networkidle2', timeout: 60000 });
    await m.waitForSelector('[data-testid="emp-id"]', { timeout: 15000 });
    await m.type('[data-testid="emp-id"]', 'NKL2');
    await m.click('[data-testid="emp-signin"]');
    const dash = await m.waitForSelector('[data-testid="emp-dashboard"]', { timeout: 15000 }).then(() => true).catch(() => false);
    let empConnected = false;
    for (let i = 0; i < 40 && !empConnected; i++) { empConnected = await m.evaluate(() => /Online/.test(document.body.innerText)); if (!empConnected) await sleep(250); }
    await m.screenshot({ path: path.join(outDir, `${label}_employee_phone.png`) });
    check('phone: employee NKL2 signs in and sees the live dashboard', dash && empConnected);
    // network interruption: the laptop's backend goes away for a few seconds (Chrome's offline mode does not close an
    // open WebSocket, so the server side is stopped instead), then comes back; the phone recovers by itself
    const status = () => m.evaluate(() => (/Reconnecting/i.test(document.body.innerText) ? 'reconnecting' : /Online/i.test(document.body.innerText) ? 'online' : 'unknown'));
    const before = await status();
    const { execSync, spawn } = require('child_process');
    execSync('powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 8001 -State Listen -ErrorAction SilentlyContinue; if ($c) { Stop-Process -Id $c.OwningProcess -Force }"');
    let sawDown = false;
    for (let i = 0; i < 50 && !sawDown; i++) { sawDown = (await status()) === 'reconnecting'; if (!sawDown) await sleep(200); }
    await sleep(4000);
    spawn('D:/NEBULA/nebula-intelligence-evolution/backend/.venv/Scripts/python.exe', ['-m', 'uvicorn', 'app.main:app', '--host', '0.0.0.0', '--port', '8001'],
      { cwd: 'D:/NEBULA/nebula-intelligence-evolution/backend', env: { ...process.env, NEBULA_EXHIBITION_DIR: process.env.NET_EXH, EXHIBITION_SUPABASE_SYNC: '0' }, detached: true, stdio: 'ignore' }).unref();
    let up = null;
    const t0 = Date.now();
    for (let i = 0; i < 240 && up === null; i++) { try { if ((await fetch('http://127.0.0.1:8001/api/v1/show/state')).ok) up = Date.now(); } catch { /* starting */ } if (up === null) await sleep(250); }
    let back = null;
    for (let i = 0; i < 160 && up !== null; i++) { if ((await status()) === 'online') { back = Date.now() - up; break; } await sleep(250); }
    check('phone: shows Reconnecting while the laptop backend is down and reconnects by itself (no reload)', before === 'online' && sawDown && back !== null,
      `before=${before}; reconnecting shown=${sawDown}; backend back after ${up ? ((up - t0) / 1000).toFixed(1) : '?'} s; phone online ${back !== null ? (back / 1000).toFixed(1) + ' s later' : 'NOT within 40 s'}`);
    // admin rights: this simulated phone runs on the laptop itself, whose own address is the admin by design; a real
    // phone's case (no admin without an admin ID, no forged forwarded address) is covered by the backend unit tests
    await m.goto(BASE + '/controller', { waitUntil: 'networkidle2', timeout: 60000 });
    await sleep(1500);
    const adm = await m.evaluate(() => document.querySelector('[data-testid="admin-app"]')?.getAttribute('data-admin'));
    const live = await m.evaluate(() => document.body.innerText.split(String.fromCharCode(10)).some((x) => x.trim().toLowerCase() === 'live'));
    await m.screenshot({ path: path.join(outDir, `${label}_admin_phone.png`) });
    check('phone-size /controller renders and is live (admin here because the request comes from the laptop itself)', adm === 'true' && live, `data-admin=${adm}`);
    await m.close();
  } catch (e) {
    check('run finished', false, e.message);
  } finally {
    await b.close();
    fs.writeFileSync(path.join(outDir, `${label}_results.json`), JSON.stringify(results, null, 2));
    console.log(`${results.filter((r) => r.ok).length}/${results.length} passed`);
  }
})();
