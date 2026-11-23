const puppeteer = require('../node_modules/puppeteer-core');
const path = require('path');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';

const SCENE_NAMES = [
  'showreel_scene_01_company_establishing.png',
  'showreel_scene_02_operational_world.png',
  'showreel_scene_03_pain_point.png',
  'showreel_scene_04_friction_consequence.png',
  'showreel_scene_05_eci_workspace.png',
  'showreel_scene_06_phase_0_diagnostic.png',
  'showreel_scene_07_phase_1_foundation.png',
  'showreel_scene_08_phase_2_knowledge.png',
  'showreel_scene_09_phase_3_assistants.png',
  'showreel_scene_10_phase_4_agents.png',
  'showreel_scene_11_phase_5_operations.png',
  'showreel_scene_12_phase_6_simulation.png',
  'showreel_scene_13_transformation.png',
  'showreel_scene_14_final_reveal.png',
];

async function renderShowreel() {
  console.log('Launching headless Chrome for 1080p showreel still capture...');
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    defaultViewport: { width: 1920, height: 1080 },
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--autoplay-policy=no-user-gesture-required'],
  });

  const page = await browser.newPage();
  await page.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });

  console.log('Navigating to http://localhost:5173/ ...');
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle0', timeout: 30000 });

  // 1. Welcome Screen: Click Aqua Group
  console.log('Selecting Aqua Group on Welcome Screen...');
  await page.waitForFunction(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.some(b => b.textContent && b.textContent.includes('Aqua Group'));
  }, { timeout: 15000 });

  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const aquaBtn = btns.find(b => b.textContent && b.textContent.includes('Aqua Group'));
    if (aquaBtn) aquaBtn.click();
  });

  // 2. Confirmation Screen: Click Confirm & Proceed to Domain Focus
  console.log('Waiting for Confirmation Screen...');
  await page.waitForFunction(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.some(b => b.textContent && b.textContent.includes('Confirm & Proceed'));
  }, { timeout: 15000 });

  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent && b.textContent.includes('Confirm & Proceed'));
    if (btn) btn.click();
  });

  // 3. Intro Screen: Click Direct to Aqua Group Film
  console.log('Waiting for Intro Screen...');
  await page.waitForFunction(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    return btns.some(b => b.textContent && (b.textContent.includes('Direct to') || b.textContent.includes('Explore 10')));
  }, { timeout: 15000 });

  await page.evaluate(() => {
    const btns = Array.from(document.querySelectorAll('button'));
    const btn = btns.find(b => b.textContent && b.textContent.includes('Direct to'));
    if (btn) btn.click();
    else {
      const btn2 = btns.find(b => b.textContent && b.textContent.includes('Explore 10'));
      if (btn2) btn2.click();
    }
  });

  // 4. Cinematic Film Screen: Wait for __NEBULA_RENDER_FRAME__
  console.log('Waiting for ECIShowreelEngine to mount...');
  await page.waitForFunction(() => typeof window.__NEBULA_RENDER_FRAME__ === 'function', { timeout: 25000 });
  console.log('ECIShowreelEngine mounted! Capturing all 14 scenes...');

  // 5. Capture each scene at progress = 0.5
  for (let i = 0; i < SCENE_NAMES.length; i++) {
    const filename = SCENE_NAMES[i];
    const outPath = path.join(ARTIFACT_DIR, filename);

    await page.evaluate((sceneIdx) => {
      window.__NEBULA_RENDER_FRAME__(sceneIdx, 0.5);
    }, i);

    // Wait 500ms for camera transforms and animations to settle
    await new Promise(r => setTimeout(r, 500));

    await page.screenshot({ path: outPath, fullPage: false });
    console.log(`[${i + 1}/14] Captured: ${filename}`);
  }

  console.log('All 14 scenes captured successfully!');
  await browser.close();
}

renderShowreel().catch((err) => {
  console.error('Render error:', err);
  process.exit(1);
});
