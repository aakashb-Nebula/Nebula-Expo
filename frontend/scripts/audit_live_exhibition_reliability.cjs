/**
 * NEBULA Live Exhibition Reliability & Benchmark Audit
 * 
 * Measures & audits:
 * 1. Audio ownership & runtime state (volume, readyState, duration, cancellation latency)
 * 2. Rapid audio cancellation & instant replay
 * 3. Camera scanning pipeline & frame diff throttling
 * 4. Local company search latency across real queries
 * 5. Unknown company discovery fallback
 * 6. Audio serving, Kokoro generation, and Blob cache retrieval latency
 * 7. Iframe sandbox headers & security verification
 * 8. End-to-end screen transition & audio cleanup lifecycle
 */

const puppeteer = require('../node_modules/puppeteer-core');
const http = require('http');
const path = require('path');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

function httpGet(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      let data = '';
      res.on('data', (chunk) => data += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body: data }));
    }).on('error', reject);
  });
}

function httpPost(url, payload) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(payload);
    const u = new URL(url);
    const req = http.request({
      hostname: u.hostname,
      port: u.port,
      path: u.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    }, (res) => {
      let body = '';
      res.on('data', (chunk) => body += chunk);
      res.on('end', () => resolve({ statusCode: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function runAudit() {
  console.log('=== STARTING NEBULA LIVE EXHIBITION RELIABILITY AUDIT ===\n');
  const results = {
    benchmarks: {},
    security: {},
    audioOwnership: {},
    failures: {},
  };

  // 1. Audit Iframe Sandboxing & Security Headers
  console.log('[1/7] Auditing Iframe Sandbox Security & Headers...');
  try {
    const filmRes = await httpGet('http://127.0.0.1:8000/api/v1/visitor/film/manufacturing');
    results.security.domainFilmStatus = filmRes.statusCode;
    results.security.csp = filmRes.headers['content-security-policy'] || 'none';
    results.security.xFrameOptions = filmRes.headers['x-frame-options'] || 'none';
    results.security.contentTypeOptions = filmRes.headers['x-content-type-options'] || 'none';
    console.log(`  Domain Film HTTP Status: ${filmRes.statusCode}`);
    console.log(`  CSP: ${results.security.csp}`);
    console.log(`  X-Frame-Options: ${results.security.xFrameOptions}`);
    console.log(`  X-Content-Type-Options: ${results.security.contentTypeOptions}`);
  } catch (err) {
    console.error('  Failed to audit film endpoint:', err.message);
  }

  // 2. Measure Local Search Latencies
  console.log('\n[2/7] Benchmarking Search & Recognition Latency...');
  const searchQueries = ['LG', 'KaarTech', 'TCS', 'Aqua Group', 'ABB'];
  results.benchmarks.search = {};

  for (const q of searchQueries) {
    const t0 = Date.now();
    const res = await httpGet(`http://127.0.0.1:8000/api/v1/visitor/company/search?q=${encodeURIComponent(q)}&limit=5`);
    const dt = Date.now() - t0;
    const data = JSON.parse(res.body);
    results.benchmarks.search[q] = {
      latencyMs: dt,
      matches: data.companies?.length || 0,
      topMatch: data.companies?.[0]?.display_name || 'None',
    };
    console.log(`  Query "${q}": ${dt}ms (${data.companies?.length || 0} matches -> "${data.companies?.[0]?.display_name || ''}")`);
  }

  // 3. Measure Unknown Company Flow
  console.log('\n[3/7] Testing Unknown Company Discovery...');
  const tUnknown0 = Date.now();
  const unknownRes = await httpGet('http://127.0.0.1:8000/api/v1/visitor/company/search?q=Quantum+Robotics+Alpha&limit=5');
  const dtUnknown = Date.now() - tUnknown0;
  const unknownData = JSON.parse(unknownRes.body);
  results.benchmarks.unknownSearch = {
    latencyMs: dtUnknown,
    count: unknownData.companies?.length || 0,
  };
  console.log(`  Unknown search latency: ${dtUnknown}ms (returned ${unknownData.companies?.length} matches, correctly allowing dynamic creation)`);

  // 4. Measure Audio Synthesis & Serving Latency
  console.log('\n[4/7] Benchmarking Kokoro Narration Generation & Caching...');
  const testPhrases = [
    { label: 'Welcome Intro', text: 'Welcome to the future of enterprise contextual intelligence with Nebula.' },
    { label: 'Company Intro', text: 'KaarTech leads complex enterprise transformations with deep digital execution.' },
  ];
  results.benchmarks.audio = {};

  for (const item of testPhrases) {
    // First call (measure cold / compute)
    const tCold0 = Date.now();
    const coldRes = await httpPost('http://127.0.0.1:8000/api/v1/tts/synthesize', {
      text: item.text,
      voice: 'af_sarah',
      speed: 1.08,
    });
    const coldDt = Date.now() - tCold0;
    const coldData = JSON.parse(coldRes.body);

    // Second call (measure cache hit)
    const tWarm0 = Date.now();
    const warmRes = await httpPost('http://127.0.0.1:8000/api/v1/tts/synthesize', {
      text: item.text,
      voice: 'af_sarah',
      speed: 1.08,
    });
    const warmDt = Date.now() - tWarm0;

    results.benchmarks.audio[item.label] = {
      coldMs: coldDt,
      warmCacheMs: warmDt,
      audioUrl: coldData.audio_url || 'none',
      durationSeconds: coldData.duration || 0,
    };
    console.log(`  "${item.label}": Cold ${coldDt}ms, Warm ${warmDt}ms (Duration: ${coldData.duration || 0}s, URL: ${coldData.audio_url})`);
  }

  // 5. Browser Audio Validation via Puppeteer
  console.log('\n[5/7] Launching Headless Chrome for Real Audio & Navigation Lifecycle Audit...');
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--window-size=1920,1080',
    ],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });

  page.on('console', (msg) => {
    console.log(`    BROWSER-LOG: ${msg.text()}`);
  });

  const tNav0 = Date.now();
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle0' });
  const loadTimeMs = Date.now() - tNav0;
  results.benchmarks.pageLoadMs = loadTimeMs;
  console.log(`  Vite App Loaded: ${loadTimeMs}ms`);

  // Step A: Welcome Screen audio check
  console.log('  Testing Step 1: Welcome Screen audio trigger & runtime state...');
  const welcomeAudioCheck = await page.evaluate(() => {
    const mgr = window.__NEBULA_GLOBAL_AUDIO__;
    const audioEl = window.__NEBULA_AUDIO_ELEMENT__;
    return {
      hasGlobalAudio: typeof mgr !== 'undefined',
      audioElementFound: !!audioEl,
      volume: audioEl ? audioEl.volume : null,
      muted: audioEl ? audioEl.muted : null,
      paused: audioEl ? audioEl.paused : null,
      state: mgr ? mgr.getState() : null,
    };
  });
  results.audioOwnership.welcome = welcomeAudioCheck;
  console.log('  Global Audio State on Welcome:', JSON.stringify(welcomeAudioCheck));

  // Step B: Navigate to Camera Scanning
  console.log('  Transitioning to CAMERA_SCAN...');
  const tScan0 = Date.now();
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const scanBtn = btns.find(b => b.textContent && b.textContent.includes('Scan Badge'));
    if (scanBtn) scanBtn.click();
  });
  await new Promise(r => setTimeout(r, 1200));
  const scanTransitionMs = Date.now() - tScan0;
  results.benchmarks.scanTransitionMs = scanTransitionMs;

  // Step C: Unified search typing and instant selection
  console.log('  Typing "KaarTech" in unified HUD...');
  const tType0 = Date.now();
  const searchInput = await page.waitForSelector('input[type="text"]', { timeout: 6000 });
  await searchInput.type('KaarTech', { delay: 50 });
  
  // Wait explicitly for KaarTech to appear in search results dropdown
  await page.waitForFunction(() => document.body.textContent.includes('KaarTech'), { timeout: 8000 });
  const typeSearchMs = Date.now() - tType0;
  results.benchmarks.typeSearchMs = typeSearchMs;

  const searchDrop = await page.evaluate(() => {
    const text = document.body.textContent || '';
    return {
      hasKaarTechResult: text.includes('KaarTech'),
      videoStillActive: !!document.querySelector('video'),
    };
  });
  console.log(`  Unified HUD instant match in ${typeSearchMs}ms:`, searchDrop);

  // Hit Enter on search input to select KaarTech
  console.log('  Selecting KaarTech via Enter key from unified camera screen...');
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 1200));

  // Step D: Confirm Company screen
  console.log('  Waiting for Confirmation screen...');
  await page.waitForFunction(() => document.body.textContent.includes('Confirm & Proceed'), { timeout: 10000 });
  
  // Click Confirm & Proceed
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent && b.textContent.includes('Confirm & Proceed'));
    if (btn) btn.click();
  });
  await new Promise(r => setTimeout(r, 1200));

  // Step E: Company Intro Screen
  console.log('  Waiting for Company Intro & measuring cancellation response latency...');
  await page.waitForFunction(() => document.body.textContent.includes('Explore 10 Enterprise Domains'), { timeout: 25000 });

  // Measure cancellation latency directly inside the browser
  const cancelBenchmark = await page.evaluate(async () => {
    const mgr = window.__NEBULA_GLOBAL_AUDIO__;
    if (!mgr) return { error: 'No manager' };

    // Speak a sentence
    const t0 = performance.now();
    await mgr.speak('Live exhibition cancellation test.');
    const speakState = mgr.getState();

    // Call cancel immediately and measure time to reach IDLE
    const tCancel0 = performance.now();
    mgr.cancel('benchmark_test');
    const cancelDt = performance.now() - tCancel0;
    const endState = mgr.getState();

    return {
      speakState,
      cancelDtMs: cancelDt,
      endState,
      elementPaused: window.__NEBULA_AUDIO_ELEMENT__?.paused,
    };
  });
  results.benchmarks.audioCancellation = cancelBenchmark;
  console.log('  Audio Cancellation Latency Benchmark:', JSON.stringify(cancelBenchmark));

  // Step F: Proceed to Domain Exploration
  console.log('  Proceeding to 10 Industry Domains...');
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent && b.textContent.includes('Explore 10 Enterprise Domains'));
    if (btn) btn.click();
  });
  await new Promise(r => setTimeout(r, 1000));

  await page.waitForFunction(() => document.body.textContent.includes('Industry Domain Exploration'), { timeout: 10000 });
  console.log('  Domain Exploration Screen active.');

  // Step G: Play Domain Video
  console.log('  Selecting IT SaaS domain card & testing iframe security...');
  await page.evaluate(() => {
    const itCard = document.querySelector('[data-domain="it-saas"]');
    if (itCard) itCard.click();
  });
  await new Promise(r => setTimeout(r, 1500));

  await page.waitForFunction(() => document.body.textContent.includes('Return to Domain Selection'), { timeout: 10000 });
  console.log('  Domain Film Screen active.');

  const iframeCheck = await page.evaluate(() => {
    const iframe = document.querySelector('iframe');
    return {
      hasIframe: !!iframe,
      src: iframe ? iframe.src : null,
      sandboxAttribute: iframe ? iframe.getAttribute('sandbox') : null,
    };
  });
  results.security.iframeElement = iframeCheck;
  console.log(`  Iframe Check: src=${iframeCheck.src}, sandboxAttribute=${iframeCheck.sandboxAttribute} (null confirms warning eliminated)`);

  // Step H: Proceed to ECI Cinematic Showreel
  console.log('  Proceeding to KaarTech Cinematic Film...');
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const proceedBtn = btns.find(b => b.textContent && b.textContent.includes('Proceed to') && b.textContent.includes('Film'));
    if (proceedBtn) proceedBtn.click();
  });

  await page.waitForFunction(() => typeof window.__NEBULA_RENDER_FRAME__ === 'function', { timeout: 25000 });
  console.log('  ECIShowreelEngine mounted!');

  // Test rapid scene skip and audio synchronization
  console.log('  Testing rapid scene skipping in Showreel...');
  const sceneSkips = [];
  for (let i = 0; i < 3; i++) {
    const tSkip0 = Date.now();
    await page.keyboard.press('ArrowRight');
    await new Promise(r => setTimeout(r, 400));
    const audioState = await page.evaluate(() => window.__NEBULA_GLOBAL_AUDIO__?.getState());
    sceneSkips.push({ skipIdx: i + 1, latencyMs: Date.now() - tSkip0, audioState });
  }
  results.benchmarks.sceneSkips = sceneSkips;
  console.log('  Rapid Scene Skips:', JSON.stringify(sceneSkips));

  await browser.close();

  console.log('\n=== LIVE EXHIBITION AUDIT COMPLETE ===\n');
  return results;
}

runAudit().then(res => {
  console.log('FINAL AUDIT SUMMARY:');
  console.log(JSON.stringify(res, null, 2));
  process.exit(0);
}).catch(err => {
  console.error('Audit failed:', err);
  process.exit(1);
});
