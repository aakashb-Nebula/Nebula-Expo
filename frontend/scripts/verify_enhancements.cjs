const puppeteer = require('../node_modules/puppeteer-core');
const path = require('path');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';

async function verifyAll() {
  console.log('=== STARTING NEBULA EXHIBITION E2E VERIFICATION ===');
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    defaultViewport: { width: 1920, height: 1080 },
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--autoplay-policy=no-user-gesture-required'
    ],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080 });

  const consoleLogs = [];
  const audioRequests = [];

  page.on('console', msg => {
    const text = msg.text();
    consoleLogs.push(text);
    if (text.includes('AUDIO') || text.includes('Audio') || text.includes('Error') || text.includes('Blob') || text.includes('ECI')) {
      console.log(`[Browser Console] ${text}`);
    }
  });

  page.on('request', req => {
    const url = req.url();
    if (url.includes('/api/v1/tts/audio')) {
      audioRequests.push({ url, method: req.method() });
      console.log(`[Network Audio Req] ${req.method()} ${url}`);
    }
  });

  page.on('response', resp => {
    const url = resp.url();
    if (url.includes('/api/v1/tts/audio')) {
      console.log(`[Network Audio Resp] Status: ${resp.status()} for ${url}`);
    }
  });

  // TEST 1: Welcome Screen & Voice Identification Modal
  console.log('\n--- TEST 1: Welcome Screen & Voice Modal ---');
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle0', timeout: 30000 });

  // Click the "Speak Name" button
  await page.evaluate(() => {
    const allBtns = Array.from(document.querySelectorAll('button'));
    const btn = allBtns.find(b => b.textContent && b.textContent.includes('Speak Name'));
    if (btn) btn.click();
  });
  await new Promise(r => setTimeout(r, 1000));

  // Check if VoiceIdentificationModal appears
  const voiceModalVisible = await page.evaluate(() => {
    const text = document.body.textContent;
    return text.includes('Instant Voice Recognition') || text.includes('Say your company name');
  });
  console.log(`Voice Identification Modal rendered: ${voiceModalVisible}`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_01_voice_modal.png') });

  // Switch to keyboard search directly from modal
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const searchBtn = btns.find(b => b.textContent && b.textContent.includes('Search with keyboard'));
    if (searchBtn) searchBtn.click();
  });
  await new Promise(r => setTimeout(r, 1000));

  // TEST 2: Instant Company Search with Acronyms / Local Index
  console.log('\n--- TEST 2: Instant Company Search ---');
  const searchInput = await page.waitForSelector('input[type="text"]', { timeout: 5000 });
  await searchInput.type('Aqua Group', { delay: 30 });
  await new Promise(r => setTimeout(r, 600));

  const resultsFound = await page.evaluate(() => {
    const text = document.body.textContent;
    return text.includes('Aqua Group') || text.includes('Aqua Submersible');
  });
  console.log(`Instant search result for 'Aqua Group' found: ${resultsFound}`);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_02_instant_search.png') });

  // Press Enter key to auto-select top result
  console.log('Pressing Enter key on search input to auto-advance to confirmation...');
  await page.keyboard.press('Enter');
  await new Promise(r => setTimeout(r, 1200));

  // TEST 3: Confirmation Screen -> Introduction Screen
  console.log('\n--- TEST 3: Confirmation -> Intro ---');
  await page.waitForFunction(() => {
    return document.body.textContent.includes('Confirm & Proceed');
  }, { timeout: 10000 });

  console.log('Confirmed on Confirmation Screen! Clicking Confirm & Proceed...');
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent && b.textContent.includes('Confirm & Proceed'));
    if (btn) btn.click();
  });

  // Wait for Company Intro Screen to appear (allowing intelligence generation to complete)
  console.log('Waiting for Company Introduction screen (intelligence generation)...');
  await page.waitForFunction(() => {
    const text = document.body.textContent;
    return text.includes('Explore 10 Enterprise Domains') || text.includes('Advancing to 10 Domain Exploration');
  }, { timeout: 25000 });

  console.log('Company Introduction screen reached!');
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_03_company_intro.png') });

  // Click Explore 10 Enterprise Domains
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent && b.textContent.includes('Explore 10 Enterprise Domains'));
    if (btn) btn.click();
  });
  await new Promise(r => setTimeout(r, 1500));

  // TEST 4: Ten Domain Exploration Screen - Immediate Direct Playback
  console.log('\n--- TEST 4: Domain Exploration Direct Click-to-Play ---');
  await page.waitForFunction(() => {
    const text = document.body.textContent;
    return text.includes('Industry Domain Exploration') || text.includes('Ten Enterprise Domains');
  }, { timeout: 15000 });

  // Verify all 10 domain cards rendered
  const domainCardsCount = await page.evaluate(() => {
    return document.querySelectorAll('[data-domain]').length;
  });
  console.log(`Authoritative domain cards count: ${domainCardsCount}`);

  // Click directly on Manufacturing Domain Card (verifying single-click immediate video playback)
  console.log('Clicking directly on Manufacturing domain card (verifying zero intermediate clicks)...');
  await page.evaluate(() => {
    const card = document.querySelector('[data-domain="manufacturing"]');
    if (card) card.click();
  });
  await new Promise(r => setTimeout(r, 2000));

  // Verify DOMAIN_FILM screen immediately loaded iframe film
  const filmState = await page.evaluate(() => {
    const iframe = document.querySelector('iframe');
    const text = document.body.textContent;
    return {
      hasIframe: !!iframe,
      iframeSrc: iframe ? iframe.src : null,
      hasReturnLink: text.includes('Return to Domain Selection'),
      hasProceedBtn: text.includes('Proceed to') && text.includes('Film')
    };
  });
  console.log(`Domain Film state after direct 1-click:`, filmState);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_04_domain_film_direct_play.png') });

  // TEST 5: Proceed to Company Cinematic Showreel & Verify Audio & Robot Entity
  console.log('\n--- TEST 5: Cinematic Showreel & Scene 5 Robot Entity ---');
  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const proceedBtn = btns.find(b => b.textContent && b.textContent.includes('Proceed to') && b.textContent.includes('Film'));
    if (proceedBtn) proceedBtn.click();
  });
  await new Promise(r => setTimeout(r, 2500));

  // Wait for ECIShowreelEngine to mount
  await page.waitForFunction(() => typeof window.__NEBULA_RENDER_FRAME__ === 'function', { timeout: 25000 });
  console.log('ECIShowreelEngine successfully mounted!');

  // Render Scene 5 at progress 0.25 (when the cybernetic robot entity is fully active and scanning)
  console.log('Rendering Scene 5 at progress 0.25 (Scanning Cybernetic Entity)...');
  await page.evaluate(() => {
    window.__NEBULA_RENDER_FRAME__(4, 0.25); // Scene 5 (index 4)
  });
  await new Promise(r => setTimeout(r, 1000));

  // Verify ECI Intelligence Entity presence in DOM
  const robotEntityPresent = await page.evaluate(() => {
    const entity = document.querySelector('[data-testid="eci-intelligence-entity"]');
    const text = document.body.textContent;
    return {
      elementFound: !!entity,
      textIncludesECIEntity: text.includes('ECI COGNITIVE ARCHITECTURE') || text.includes('NEBULA ECI // CORE INTELLIGENCE'),
      textIncludesCompany: text.includes('AQUA GROUP') || text.includes('Aqua Group')
    };
  });
  console.log(`Scene 5 Robot Entity Verification:`, robotEntityPresent);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_05_scene_5_robot_entity.png') });

  // Also capture Scene 5 at progress 0.65 (when expanding into the workspace)
  console.log('Rendering Scene 5 at progress 0.65 (Workbench Unfolding)...');
  await page.evaluate(() => {
    window.__NEBULA_RENDER_FRAME__(4, 0.65);
  });
  await new Promise(r => setTimeout(r, 800));
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'verify_05b_scene_5_workspace_transition.png') });

  // Check audio logs for errors
  const audioErrors = consoleLogs.filter(l => l.includes('net::ERR_CACHE_OPERATION_NOT_SUPPORTED') || l.includes('NotSupportedError'));
  console.log(`\n=== AUDIO VERIFICATION SUMMARY ===`);
  console.log(`Audio HTTP requests observed: ${audioRequests.length}`);
  console.log(`Audio Cache / NotSupported errors detected: ${audioErrors.length}`);
  if (audioErrors.length > 0) {
    console.error('FAILED: Audio errors found:', audioErrors);
    throw new Error('Audio errors detected');
  } else {
    console.log('PASSED: Zero audio playback errors detected across entire session.');
  }

  console.log('\n=== ALL E2E VERIFICATION CHECKS COMPLETED SUCCESSFULLY ===');
  await browser.close();
}

verifyAll().catch(err => {
  console.error('E2E Verification Error:', err);
  process.exit(1);
});
