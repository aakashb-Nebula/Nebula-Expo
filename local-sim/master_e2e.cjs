/**
 * LOCAL TEST ONLY - the automatic test of the master flow (start\Master.bat), with nothing real attached.
 *
 *   node master_e2e.cjs [--slide 5] [--lower 6] [--raise 5] [--sector manufacturing] [--subsector pumps]
 *                       [--company "Virtual Pumps"] [--tv http://<this PC>:5173] [--keep] [--visible]
 *
 * Run it through Test-Master.bat auto (it starts the dummy robots and the real Master.bat first, with the robot
 * addresses turned to the dummy robots and test visitors kept out of the real records).
 *
 * What it builds
 *   5 virtual robots   the dummy Kawasaki AS controllers of sim_robots.py (the robot brain talks to them over the real
 *                      AS terminal), driven here by a robot program with REAL TRAVEL TIMES: Cabin call on -> Steady
 *                      off, the monitor travels down for --lower seconds, only then Start video on; Cabin call off ->
 *                      Start video off, it travels up for --raise seconds, only then Steady on.
 *   5 virtual monitors the real display pages (/display/phase-1 .. phase-5), each in its own browser window, watched
 *                      several times a second: what does the monitor show right now?
 *   1 visitor          on the Phase Zero page, opened at this PC's NETWORK address as the TV does: picks a sector and
 *                      a sub-sector, types a company name and starts.
 *
 * What it checks (every sample, for the whole visit)
 *   A  a monitor shows its phase deck ONLY while its robot is down in the cabin - never while the robot is up,
 *      travelling down or travelling up
 *   B  the only signal the PC ever switches ON at a robot is Cabin call (IO 1)
 *   C  the phases play in order 1..5, each on its own robot's monitor, one at a time
 *   D  a monitor whose robot is not down shows a logo, and both logos (Nebula, EFFICA) are seen in turn
 *   E  the robot that is not one of the five (M1) is never contacted
 *   F  the timings (Phase 0 end -> Cabin call, Cabin call -> down, down -> deck on screen, deck length, Cabin call
 *      off -> back at Steady) are printed and checked against limits
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const puppeteer = require(path.join(__dirname, '..', 'frontend', 'node_modules', 'puppeteer-core'));

const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] !== undefined && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : dflt;
};
const flag = (name) => process.argv.includes('--' + name);

const REPO = path.join(__dirname, '..');
const SETTINGS = JSON.parse(fs.readFileSync(path.join(REPO, 'show-controller', 'settings.json'), 'utf8'));
const PIN = String(SETTINGS.panelPin || '');
const BRAIN = `http://127.0.0.1:${SETTINGS.port || 8787}`;
const BACKEND = 'http://127.0.0.1:8000';
const APP = 'http://localhost:5173';
const SIM = 'http://127.0.0.1:8790';
const lanAddress = () => {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254.')) return a.address;
  }
  return null;
};
const TV = arg('tv', lanAddress() ? `http://${lanAddress()}:5173` : APP);
const SLIDE = Number(arg('slide', '5'));          // seconds per slide on the robot phases during the test (the show: 30)
const LOWER = Number(arg('lower', '6'));          // the virtual robot's way down, seconds
const RAISE = Number(arg('raise', '5'));          // and its way back up
const SECTOR = arg('sector', 'manufacturing');
const SUBSECTOR = arg('subsector', 'pumps');
const COMPANY = arg('company', 'Virtual Pumps Test');
const CHROME = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google/Chrome/Application/chrome.exe')].find((p) => fs.existsSync(p));
const OUT = arg('out', path.join(os.tmpdir(), 'nebula-master-e2e'));
const ROBOTS = (SETTINGS.sequence && SETTINGS.sequence.robots) || ['M2', 'M3', 'M4', 'M5', 'M6'];   // Robot k = Phase k
const OTHERS = Object.keys(SETTINGS.robots || {}).filter((id) => !ROBOTS.includes(id));

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const now = () => (Date.now() - t0) / 1000;
const stamp = (t) => t.toFixed(1).padStart(6) + ' s';
const say = (msg) => console.log(`${stamp(now())}  ${msg}`);
const getJson = async (url, headers) => (await fetch(url, { headers })).json();
const postJson = async (url, body, headers) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(headers || {}) }, body: JSON.stringify(body || {}) });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${url}: ${r.status} ${JSON.stringify(data).slice(0, 200)}`);
  return data;
};

const failures = [];
const fail = (msg) => { failures.push(msg); say('FAIL  ' + msg); };

// ====================================================================== the five virtual robots
const robots = {};        // id -> { pos, since, map, pcOn, log }
const signalsOn = [];     // every signal the PC switched ON at a robot: { t, robot, n, key }
const robotLog = [];      // { t, robot, what }
let robotsRunning = true;

async function simSet(robot, n, on) { await postJson(`${SIM}/api/set`, { robot, n, on }); }

async function initRobots() {
  const st = await getJson(`${SIM}/api/state`);
  for (const id of ROBOTS) {
    const r = st.robots[id];
    if (!r) throw new Error(`the dummy robots have no ${id}: is sim_robots.py running?`);
    await postJson(`${SIM}/api/auto`, { robot: id, on: false });      // this file is the robot program
    robots[id] = { pos: 'up', since: now(), map: r.map, pcOn: new Set(), moveUntil: 0 };
    await simSet(id, r.map.video, false);
    await simSet(id, r.map.steady, true);
  }
}

/** one step of every virtual robot's program: what the real robot's AS program does, with travel time */
async function stepRobots() {
  const st = await getJson(`${SIM}/api/state`);
  const t = now();
  for (const id of ROBOTS) {
    const r = robots[id];
    const sim = st.robots[id];
    const on = new Set(sim.on);
    const m = r.map;
    // B: everything the PC switches on at this robot (the PC's signals are the "set" keys of the signal sheet)
    for (const key of ['cabin', 'tiltRight', 'tiltLeft', 'lightRight', 'lightLeft', 'quick', 'home', 'nebulaDance', 'efficaDance']) {
      const n = m[key];
      if (n == null) continue;
      if (on.has(n) && !r.pcOn.has(n)) {
        signalsOn.push({ t, robot: id, n, key });
        robotLog.push({ t, robot: id, what: `PC -> ${n} ${key} ON` });
      } else if (!on.has(n) && r.pcOn.has(n)) robotLog.push({ t, robot: id, what: `PC -> ${n} ${key} OFF` });
      if (on.has(n)) r.pcOn.add(n); else r.pcOn.delete(n);
    }
    const cabin = on.has(m.cabin);
    const go = async (pos) => { r.pos = pos; r.since = t; robotLog.push({ t, robot: id, what: `robot ${pos}` }); };
    if (r.pos === 'up' && cabin) {
      await simSet(id, m.steady, false);                 // it leaves Steady and travels down
      r.moveUntil = t + LOWER;
      await go('lowering');
    } else if (r.pos === 'lowering' && !cabin) {
      r.moveUntil = t + RAISE;
      await go('raising');
    } else if (r.pos === 'lowering' && t >= r.moveUntil) {
      await simSet(id, m.video, true);                   // down in the cabin: Start video
      await go('down');
    } else if (r.pos === 'down' && !cabin) {
      await simSet(id, m.video, false);
      r.moveUntil = t + RAISE;
      await go('raising');
    } else if (r.pos === 'raising' && t >= r.moveUntil) {
      await simSet(id, m.steady, true);                  // back up: Steady
      await go('up');
    }
  }
  return st;
}

async function robotLoop() {
  while (robotsRunning) {
    try { await stepRobots(); } catch (e) { say('robot program: ' + e.message); }
    await sleep(40);
  }
}

// ====================================================================== the five virtual monitors
const monitors = {};      // id -> { page, samples: [{t, deck, logo, company, state, robot}] }

const LOOK = () => {
  const root = document.querySelector('[data-testid=display-root]');
  const film = document.querySelector('[data-testid=display-film]');
  const seq = document.querySelector('[data-testid=sequence-layer]');
  const filmVisible = !!film && !film.classList.contains('invisible');
  return {
    state: root ? root.dataset.state : null,
    filmVisible,
    overlay: seq ? seq.dataset.mode || 'IDLE' : null,
    company: seq ? seq.dataset.company || null : null,
    // what a person standing in front of the monitor sees
    deck: filmVisible && !seq,
    logo: !!seq && seq.dataset.mode === 'LOGO',
  };
};

async function sampleMonitors() {
  await Promise.all(ROBOTS.map(async (id) => {
    const mon = monitors[id];
    const robot = robots[id].pos;                        // read BEFORE looking: a deck seen now with the robot not down is wrong
    const since = robots[id].since;
    let s;
    try { s = await mon.page.evaluate(LOOK); } catch { return; }
    mon.samples.push({ t: now(), robot, since, ...s });
  }));
}

// ====================================================================== the app's backend (the visitor's journey)
const journey = [];       // { t, state, station, robot, want }
let sessionId = null;

async function watchBackend() {
  const snap = await getJson(`${BACKEND}/api/v1/show/state`);
  const s = sessionId ? snap.sessions.find((x) => x.session_id === sessionId)
    : snap.sessions.find((x) => (x.company_name || '').toLowerCase() === COMPANY.toLowerCase() && !['COMPLETED', 'CANCELLED'].includes(x.state));
  if (!s) return null;
  sessionId = s.session_id;
  const key = [s.state, s.station, s.robot, s.want].join('|');
  if (!journey.length || journey[journey.length - 1].key !== key) {
    journey.push({ t: now(), key, state: s.state, station: s.station, robot: s.robot || null, want: s.want, durations: s.durations });
    say(`visitor: ${s.state}${s.station ? ' on monitor ' + s.station : ''}${s.robot ? ' (robot ' + s.robot + ')' : ''}${s.want ? ', waiting for Phase ' + s.want : ''}`);
  }
  return s;
}

// ====================================================================== the run
(async () => {
  if (!CHROME) throw new Error('Google Chrome was not found');
  fs.mkdirSync(OUT, { recursive: true });
  say(`master flow test: ${ROBOTS.length} virtual robots (${ROBOTS.join(', ')}), way down ${LOWER} s, way up ${RAISE} s, ${SLIDE} s per slide`);

  // ---- is the master flow running, on the dummy robots?
  const panel = await getJson(`${BRAIN}/api/panel/state`, { 'x-tunnel-pin': PIN }).catch(() => null);
  if (!panel) throw new Error('the robot brain does not answer: start it with Test-Master.bat');
  if (panel.showMode !== 'master') throw new Error(`the robot brain runs "${panel.showMode}", not the master flow: start it with Test-Master.bat`);
  const sim0 = await getJson(`${SIM}/api/state`).catch(() => null);
  if (!sim0) throw new Error('the dummy robots (sim_robots.py, port 8790) are not running: start with Test-Master.bat');
  for (const id of ROBOTS) if (!sim0.robots[id].connected) throw new Error(`the robot brain is not connected to dummy robot ${id}: was it started by Test-Master.bat (address translation)?`);
  for (const id of OTHERS) if (sim0.robots[id] && sim0.robots[id].connected) fail(`E  ${id} is not one of the five robots but the robot brain is connected to it`);
  say(`robot brain: master flow, connected to the five dummy robots; ${OTHERS.join(', ') || 'no other robot'} not connected`);

  const before = await getJson(`${BACKEND}/api/v1/show/state`);
  const oldSlide = before.slide_seconds;
  if (oldSlide !== SLIDE) await postJson(`${BACKEND}/api/v1/show/settings/slide-seconds`, { slide_seconds: SLIDE });

  await initRobots();
  robotLoop();

  const browser = await puppeteer.launch({ executablePath: CHROME, headless: flag('visible') ? false : 'new', defaultViewport: null,
    args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--mute-audio',
      '--window-size=1280,720', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  let exitCode = 1;
  try {
    // ---- five monitors, each its own window (as the kiosk windows are)
    for (let k = 1; k <= ROBOTS.length; k++) {
      const ctx = await browser.createBrowserContext();
      const page = await ctx.newPage();
      await page.setViewport({ width: 1280, height: 720 });
      await page.goto(`${APP}/display/phase-${k}`, { waitUntil: 'domcontentloaded', timeout: 60000 });
      monitors[ROBOTS[k - 1]] = { page, k, samples: [] };
    }
    say('five virtual monitors open: /display/phase-1 .. phase-5');
    let sampling = true;
    (async () => { while (sampling) { await sampleMonitors(); await sleep(120); } })();

    // ---- every robot at Steady, every station online
    const ready = async () => {
      const p = await getJson(`${BRAIN}/api/panel/state`, { 'x-tunnel-pin': PIN });
      const cards = p.status.sequence.robots;
      return ROBOTS.every((id) => { const c = cards.find((x) => x.id === id); return c && c.mode === 'hold' && c.screens > 0; });
    };
    for (let i = 0; i < 300 && !(await ready()); i++) await sleep(200);
    if (!(await ready())) throw new Error('the five robots did not all reach Steady with their screens connected');
    say('all five robots at Steady, their monitors connected');
    await sleep(2 * 1000);
    for (const id of ROBOTS) await monitors[id].page.screenshot({ path: path.join(OUT, `idle-monitor-${monitors[id].k}.png`) });

    // ---- the visitor, on the Phase Zero page at this PC's network address (as the TV opens it)
    const tvCtx = await browser.createBrowserContext();
    const tv = await tvCtx.newPage();
    await tv.setViewport({ width: 1280, height: 720 });
    say(`visitor: opens the Phase Zero page ${TV}/`);
    await tv.goto(`${TV}/`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const click = async (testid) => { await tv.waitForSelector(`[data-testid="${testid}"]`, { timeout: 30000 }); await sleep(600); await tv.click(`[data-testid="${testid}"]`); };
    await click('home-explore-by-industry');
    await click(`sector-${SECTOR}`);
    say(`visitor: picked the sector "${SECTOR}"`);
    // some sectors ask for a sub-sector next: the one asked for, else the first one offered
    await tv.waitForSelector('[data-testid="new-company-name"], [data-testid^="subsector-"]', { timeout: 30000 });
    if (await tv.$('[data-testid^="subsector-"]')) {
      const offered = await tv.$$eval('[data-testid^="subsector-"]', (els) => els.map((e) => e.dataset.testid.replace('subsector-', '')));
      const pick = offered.includes(SUBSECTOR) ? SUBSECTOR : offered[0];
      await click(`subsector-${pick}`);
      say(`visitor: picked "${pick}"`);
    }
    await tv.waitForSelector('[data-testid="new-company-name"]', { timeout: 30000 });
    await tv.type('[data-testid="new-company-name"]', COMPANY, { delay: 25 });
    await tv.screenshot({ path: path.join(OUT, 'tv-company-name.png') });
    await click('new-company-continue');
    say(`visitor: typed "${COMPANY}" and pressed Show the presentation`);

    // ---- follow the visit to the end of Phase 5 (and Phase 6 on the TV page)
    const shots = new Set();
    const deadline = Date.now() + 20 * 60 * 1000;
    let s = null;
    let phase5Done = false;
    while (Date.now() < deadline) {
      s = await watchBackend();
      if (s) {
        if (s.state === 'INTRO_PLAYING' && !shots.has('p0')) { shots.add('p0'); await sleep(2500); await tv.screenshot({ path: path.join(OUT, 'tv-phase-0.png') }); }
        if (s.state === 'PRESENTING' && s.station >= 1 && s.station <= 5) {
          const id = ROBOTS[s.station - 1];
          if (s.robot === 'lowering' && !shots.has('l' + s.station) && robots[id].pos === 'lowering' && now() - robots[id].since > LOWER / 2) {
            shots.add('l' + s.station);       // half way down: what is on the monitor?
            await monitors[id].page.screenshot({ path: path.join(OUT, `phase-${s.station}-robot-coming-down.png`) });
          }
          if (s.robot === 'down' && !shots.has('d' + s.station) && now() - robots[id].since > 3) {
            shots.add('d' + s.station);
            await monitors[id].page.screenshot({ path: path.join(OUT, `phase-${s.station}-deck-playing.png`) });
          }
        }
        if ((s.station === 6 || s.want === 6 || s.state === 'FEEDBACK' || s.state === 'COMPLETED') && ROBOTS.every((id) => robots[id].pos === 'up')) { phase5Done = true; }
        if (phase5Done && (s.state === 'FEEDBACK' || s.state === 'COMPLETED')) break;
        if (s.state === 'CANCELLED' || s.state === 'INTERRUPTED') { fail(`the visit ended as ${s.state}`); break; }
      } else if (now() > 90 && !sessionId) { fail('the visitor never appeared in the backend (Phase 0 did not start)'); break; }
      await sleep(150);
    }
    if (!phase5Done) fail('the visit did not get through Phase 5 in time');
    await tv.screenshot({ path: path.join(OUT, 'tv-end.png') });
    await sleep(1500);
    sampling = false;
    // the contact form at the end would wait a minute for an answer: closed, as a team member would
    if (s && s.state === 'FEEDBACK') await postJson(`${BACKEND}/api/v1/show/close`, { session_id: sessionId }).catch(() => {});

    // ================================================================== the checks
    console.log('\n================ RESULT ================');
    // A: deck only while the robot is down (1 s of grace after it starts back up: the page hears of it over the network)
    for (const id of ROBOTS) {
      const mon = monitors[id];
      const bad = mon.samples.filter((x) => x.deck && !(x.robot === 'down' || (x.robot === 'raising' && x.t - x.since < 1.0)));
      const shown = mon.samples.filter((x) => x.deck).length;
      if (bad.length) fail(`A  monitor ${mon.k} showed its deck while robot ${mon.k} was "${bad[0].robot}" (at ${bad[0].t.toFixed(1)} s, ${bad.length} samples)`);
      else if (!shown) fail(`A  monitor ${mon.k} never showed its deck`);
      else console.log(`  ok  A  monitor ${mon.k}: deck on screen only while robot ${mon.k} was down (${shown} samples, 0 outside)`);
    }
    // B: only Cabin call was ever switched on
    const other = signalsOn.filter((x) => x.key !== 'cabin');
    if (other.length) fail(`B  the PC switched on other signals: ${other.map((x) => `${x.robot} ${x.n} ${x.key}`).join(', ')}`);
    else console.log(`  ok  B  the only signal the PC switched on was Cabin call (IO ${robots[ROBOTS[0]].map.cabin}): ${signalsOn.length} times, once per phase`);
    // C: order
    const order = signalsOn.filter((x) => x.key === 'cabin').map((x) => x.robot);
    if (order.join() !== ROBOTS.join()) fail(`C  Cabin call order was ${order.join(', ')} (expected ${ROBOTS.join(', ')})`);
    else console.log(`  ok  C  Cabin call order: ${order.map((id, i) => `Robot ${i + 1} (${id})`).join(' -> ')}`);
    const downs = robotLog.filter((x) => x.what === 'robot down' || x.what === 'robot raising');
    let downNow = 0; let overlap = false;
    for (const e of downs) { downNow += e.what === 'robot down' ? 1 : -1; if (downNow > 1) overlap = true; }
    if (overlap) console.log('  note  two monitors were down at the same moment (a phase ending while the next starts)');
    // D: logos while not down, both in turn
    for (const id of ROBOTS) {
      const mon = monitors[id];
      const up = mon.samples.filter((x) => x.robot !== 'down' && !(x.robot === 'raising' && x.t - x.since < 1.0) && !(x.robot === 'lowering' && false));
      const noLogo = up.filter((x) => !x.logo);
      const companies = new Set(up.filter((x) => x.logo).map((x) => x.company));
      let changes = 0;
      const logos = up.filter((x) => x.logo);
      for (let i = 1; i < logos.length; i++) if (logos[i].company !== logos[i - 1].company) changes += 1;
      if (noLogo.length > up.length * 0.02) fail(`D  monitor ${mon.k} showed no logo in ${noLogo.length} of ${up.length} samples while its robot was not down`);
      else if (!(companies.has('nebula') && companies.has('effica'))) fail(`D  monitor ${mon.k} showed only ${[...companies].join(', ')}`);
      else console.log(`  ok  D  monitor ${mon.k}: Nebula / EFFICA logos in turn while robot ${mon.k} was not down (${changes} changes)`);
    }
    // E: nobody else
    const sim1 = await getJson(`${SIM}/api/state`);
    for (const id of OTHERS) {
      if (sim1.robots[id] && (sim1.robots[id].connected || sim1.robots[id].reads > (sim0.robots[id].reads || 0))) fail(`E  ${id} was contacted`);
      else console.log(`  ok  E  ${id} (not one of the five) was never contacted`);
    }

    // F: the timings
    console.log('\n  Timings (seconds)');
    const intro = journey.find((x) => x.state === 'INTRO_PLAYING');
    const introEnd = journey.find((x) => x.state !== 'INTRO_PLAYING' && x.t > (intro ? intro.t : 0) && x.state !== 'QUEUED');
    if (intro && introEnd) console.log(`    Phase 0 on the TV: ${(introEnd.t - intro.t).toFixed(1)} s`);
    console.log('    phase | prev. phase end -> Cabin call | Cabin call -> down | down -> deck on screen | deck on screen | Cabin call off -> Steady');
    let prevEnd = introEnd ? introEnd.t : null;
    ROBOTS.forEach((id, i) => {
      const k = i + 1;
      const ev = robotLog.filter((x) => x.robot === id);
      const call = ev.find((x) => x.what.endsWith('cabin ON'));
      const down = ev.find((x) => x.what === 'robot down');
      const off = ev.find((x) => x.what.endsWith('cabin OFF'));
      const up = ev.filter((x) => x.what === 'robot up').pop();
      const deck = monitors[id].samples.filter((x) => x.deck);
      const first = deck.length ? deck[0].t : null;
      const last = deck.length ? deck[deck.length - 1].t : null;
      const f = (a, b) => (a != null && b != null ? (b - a).toFixed(1).padStart(5) : '    ?');
      console.log(`      ${k}   | ${f(prevEnd, call && call.t)}                         | ${f(call && call.t, down && down.t)}              | ${f(down && down.t, first)}                  | ${f(first, last)}          | ${f(off && off.t, up && up.t)}`);
      if (call && prevEnd != null && call.t - prevEnd > 3) fail(`F  Phase ${k}: Cabin call came ${(call.t - prevEnd).toFixed(1)} s after the phase before ended (limit 3 s)`);
      if (call && prevEnd != null && call.t - prevEnd < -0.5) fail(`F  Phase ${k}: Cabin call came before the phase before had ended`);
      if (down && first != null && first - down.t > 2.5) fail(`F  Phase ${k}: the deck appeared ${(first - down.t).toFixed(1)} s after the monitor was down (limit 2.5 s)`);
      if (down && first != null && first < down.t) fail(`F  Phase ${k}: the deck appeared before the monitor was down`);
      prevEnd = off ? off.t : null;
    });

    fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ at: new Date().toISOString(), settings: { SLIDE, LOWER, RAISE, SECTOR, SUBSECTOR, COMPANY, TV },
      failures, journey, robotLog, signalsOn, monitors: Object.fromEntries(ROBOTS.map((id) => [id, monitors[id].samples])) }, null, 1));
    console.log(`\n  Screenshots and report.json: ${OUT}`);
    console.log(failures.length ? `\n  FAILED: ${failures.length} problem(s)\n` + failures.map((x) => '    - ' + x).join('\n') : '\n  PASSED: every check held for the whole visit');
    exitCode = failures.length ? 1 : 0;
  } finally {
    robotsRunning = false;
    if (oldSlide !== SLIDE) await postJson(`${BACKEND}/api/v1/show/settings/slide-seconds`, { slide_seconds: oldSlide }).catch((e) => say('could not restore the slide timing: ' + e.message));
    if (!flag('keep')) await browser.close().catch(() => {});
    // the dummy robots answer by themselves again (the panel's "auto robot"), at Steady
    for (const id of ROBOTS) {
      await simSet(id, robots[id] ? robots[id].map.video : 6, false).catch(() => {});
      await simSet(id, robots[id] ? robots[id].map.steady : 33, true).catch(() => {});
      await postJson(`${SIM}/api/auto`, { robot: id, on: true }).catch(() => {});
    }
  }
  process.exit(exitCode);
})().catch((e) => { console.error('\nTEST ERROR: ' + (e && e.stack ? e.stack : e)); process.exit(2); });
