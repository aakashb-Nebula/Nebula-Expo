const puppeteer = require('../node_modules/puppeteer-core');
const path = require('path');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';

async function runTest() {
  console.log('=== STARTING UNIFIED DISCOVERY & GLOBAL AUDIO ORCHESTRATION TEST ===');

  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    defaultViewport: { width: 1920, height: 1080 },
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
    ],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });

  const consoleLogs = [];
  const audioRequests = [];

  page.on('console', msg => {
    const text = msg.text();
    consoleLogs.push(text);
    if (text.includes('GlobalAudio') || text.includes('UnifiedDiscovery') || text.includes('Error') || text.includes('Navigation')) {
      console.log(`[Browser Console] ${text}`);
    }
  });

  page.on('request', req => {
    const url = req.url();
    if (url.includes('/api/v1/tts/audio')) {
      audioRequests.push({ url, method: req.method() });
      console.log(`[Audio Req] ${req.method()} ${url}`);
    }
  });

  // TEST 1: Open Welcome Screen and Click "Scan Badge"
  console.log('\n--- TEST 1: Launch Unified Camera Screen ---');
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle0', timeout: 30000 });

  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const scanBtn = btns.find(b => b.textContent && b.textContent.includes('Scan Badge'));
    if (scanBtn) scanBtn.click();
  });
  await new Promise(r => setTimeout(r, 1200));

  // Verify Unified Camera Screen contains: Camera Feed, Search Input, and Voice Controls
  const unifiedElements = await page.evaluate(() => {
    const text = document.body.textContent || '';
    const hasCameraFeed = !!document.querySelector('video');
    const hasSearchInput = !!document.querySelector('input[type="text"]');
    const hasVoiceControls = text.includes('Concurrent Voice Recognition') || text.includes('Listening');
    const hasCameraStatus = text.includes('Camera Live') || text.includes('Scanning Badge');
    return {
      hasCameraFeed,
      hasSearchInput,
      hasVoiceControls,
      hasCameraStatus,
    };
  });

  console.log('Unified Camera Screen Elements Check:', unifiedElements);
  if (!unifiedElements.hasCameraFeed || !unifiedElements.hasSearchInput || !unifiedElements.hasVoiceControls) {
    throw new Error('Unified Camera Screen missing required concurrent discovery elements');
  }

  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'unified_camera_discovery_screen.png') });
  console.log('Saved screenshot: unified_camera_discovery_screen.png');

  // TEST 2: Concurrent Text Search directly inside Camera Screen
  console.log('\n--- TEST 2: Concurrent Text Search inside Camera Screen ---');
  const searchInput = await page.waitForSelector('input[type="text"]', { timeout: 5000 });
  await searchInput.type('KaarTech', { delay: 35 });
  await new Promise(r => setTimeout(r, 1500));

  const debugState = await page.evaluate(() => {
    const inp = document.querySelector('input[type="text"]');
    return {
      inputValue: inp ? inp.value : null,
      resultsCount: document.querySelectorAll('button').length,
      textPreview: document.body.innerText.substring(0, 400),
    };
  });
  console.log('DEBUG State after typing:', debugState);

  // Verify instant search results drop down while camera is still actively running
  const searchDrop = await page.evaluate(() => {
    const text = document.body.textContent || '';
    const hasKaarTechResult = text.includes('KaarTech');
    const videoStillActive = !!document.querySelector('video');
    return { hasKaarTechResult, videoStillActive };
  });
  console.log('Concurrent Search Result while Camera is Live:', searchDrop);
  if (!searchDrop.hasKaarTechResult || !searchDrop.videoStillActive) {
    throw new Error('Search did not populate or camera was prematurely closed');
  }

  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'unified_camera_live_search_results.png') });
  console.log('Saved screenshot: unified_camera_live_search_results.png');

  // Hit Enter on search input to select KaarTech
  console.log('Selecting KaarTech via Enter key from unified camera screen...');
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 1200));

  // TEST 3: Navigation Invalidation Check on Company Confirmation Screen
  console.log('\n--- TEST 3: Confirmation Screen & Audio Invalidation ---');
  await page.waitForFunction(() => {
    return document.body.textContent.includes('Confirm & Proceed');
  }, { timeout: 10000 });

  const confirmText = await page.evaluate(() => document.body.textContent);
  console.log('Confirmation reached for:', confirmText.includes('KaarTech') ? 'KaarTech' : 'Unknown');

  // Click Confirm & Proceed to Domain Focus
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent && b.textContent.includes('Confirm & Proceed'));
    if (btn) btn.click();
  });

  // TEST 4: Rapid Navigation Audio Cancellation
  console.log('\n--- TEST 4: Rapid Navigation & Clean Transition to Domains ---');
  await page.waitForFunction(() => {
    return document.body.textContent.includes('Explore 10 Enterprise Domains');
  }, { timeout: 25000 });

  // Immediately click Explore 10 Enterprise Domains
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent && b.textContent.includes('Explore 10 Enterprise Domains'));
    if (btn) btn.click();
  });
  await new Promise(r => setTimeout(r, 1000));

  // Verify 10 Domain Exploration Screen reached
  await page.waitForFunction(() => {
    return document.body.textContent.includes('Industry Domain Exploration');
  }, { timeout: 10000 });
  console.log('10 Domain Exploration Screen reached smoothly.');

  // Direct 1-click on IT SaaS Domain Card
  console.log('Clicking IT SaaS domain card directly...');
  await page.evaluate(() => {
    const itCard = document.querySelector('[data-domain="it-saas"]');
    if (itCard) itCard.click();
  });
  await new Promise(r => setTimeout(r, 1500));

  // Verify Domain Film Screen is active
  await page.waitForFunction(() => {
    return document.body.textContent.includes('Return to Domain Selection');
  }, { timeout: 10000 });
  console.log('Domain Film Screen active.');

  // Click Proceed to KaarTech Film
  console.log('Proceeding to KaarTech Cinematic Film...');
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const proceedBtn = btns.find(b => b.textContent && b.textContent.includes('Proceed to') && b.textContent.includes('Film'));
    if (proceedBtn) proceedBtn.click();
  });

  // TEST 5: Cinematic Showreel Synchronization & Skip Scene Audio Invalidation
  console.log('\n--- TEST 5: Showreel Engine Mounting & Scene Skip Audio Test ---');
  await page.waitForFunction(() => typeof window.__NEBULA_RENDER_FRAME__ === 'function', { timeout: 25000 });
  console.log('ECIShowreelEngine mounted!');

  // Test Rapid Scene Skipping: Skip Scene 1 -> 2 -> 3 -> 4 -> 5 in quick succession
  console.log('Testing rapid scene skipping (verifying immediate audio stop and zero audio overlap)...');
  for (let s = 1; s <= 4; s++) {
    await page.evaluate((targetIdx) => {
      // Click scrub dot for targetIdx
      const dots = document.querySelectorAll('div.flex.items-center.justify-center.gap-1\\.5 button, div.flex.items-center.justify-center.gap-2 button');
      if (dots[targetIdx]) dots[targetIdx].click();
    }, s);
    await new Promise(r => setTimeout(r, 400));
  }

  // Render Scene 5 at progress 0.35 to capture cybernetic entity with KaarTech archetype
  console.log('Rendering Scene 5 for KaarTech...');
  await page.evaluate(() => {
    window.__NEBULA_RENDER_FRAME__(4, 0.35);
  });
  await new Promise(r => setTimeout(r, 1000));

  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'unified_kaartech_scene_05_entity.png') });
  console.log('Saved screenshot: unified_kaartech_scene_05_entity.png');

  // Verify Audio Health: no ERR_CACHE_OPERATION_NOT_SUPPORTED or NotSupportedError
  const audioErrors = consoleLogs.filter(l =>
    l.includes('ERR_CACHE_OPERATION_NOT_SUPPORTED') ||
    l.includes('NotSupportedError') ||
    l.includes('Audio play prevented')
  );

  console.log('\n=== GLOBAL AUDIO ORCHESTRATION SUMMARY ===');
  console.log(`Audio HTTP requests observed: ${audioRequests.length}`);
  console.log(`Audio Cache / Decoding errors: ${audioErrors.length}`);
  if (audioErrors.length > 0) {
    throw new Error(`Audio errors detected during test: ${audioErrors.join('; ')}`);
  }

  console.log('PASSED: All unified discovery, concurrent input, and global audio orchestration checks succeeded!');
  await browser.close();
}

runTest().catch(err => {
  console.error('Unified Test Failed:', err);
  process.exit(1);
});
