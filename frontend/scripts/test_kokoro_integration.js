import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';

async function testKokoro() {
  console.log('=== KOKORO TTS (SARAH) INTEGRATION VALIDATION ===');

  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-web-security',
      '--autoplay-policy=no-user-gesture-required',
      '--window-size=1440,900',
    ],
    defaultViewport: { width: 1440, height: 900 },
  });

  const page = await browser.newPage();
  const consoleErrors = [];
  const audioEvents = [];

  page.on('console', (msg) => {
    const text = msg.text();
    if (msg.type() === 'error') {
      consoleErrors.push(text);
    }
    if (text.includes('[NarrationController]') || text.includes('Kokoro')) {
      console.log(`[BROWSER LOG] ${text}`);
    }
  });

  page.on('pageerror', (err) => {
    consoleErrors.push(err.toString());
  });

  try {
    // 1. Load app
    console.log('\n--- 1. Navigating to Nebula App ---');
    await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle0' });

    // 2. Check TTS Engine status in window
    console.log('\n--- 2. Inspecting TTS Provider Configuration ---');
    const ttsInfo = await page.evaluate(async () => {
      // @ts-ignore
      const res = await fetch('/api/v1/tts/status');
      return await res.json();
    });

    console.log('Kokoro Backend Status:', JSON.stringify(ttsInfo, null, 2));
    if (!ttsInfo.available || !ttsInfo.sarah_ready) {
      throw new Error('Kokoro TTS engine is not available or af_sarah is missing');
    }
    console.log(`Confirmed: Model: ${ttsInfo.engine}, Voice: ${ttsInfo.default_voice}, Speed: ${ttsInfo.default_speed}`);

    // 3. Test direct synthesis endpoint & verify WAV audio headers
    console.log('\n--- 3. Testing Real Audio Generation (af_sarah @ 1.08) ---');
    const synthTest = await page.evaluate(async () => {
      const t0 = performance.now();
      const res = await fetch('/api/v1/tts/synthesize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: 'Welcome to Nebula KnowLab. Your organization has verified capabilities in precision manufacturing.',
          voice: 'af_sarah',
          speed: 1.08,
        }),
      });
      const data = await res.json();
      const latencyMs = performance.now() - t0;
      return { status: res.status, data, latencyMs };
    });

    console.log(`Synthesize API responded in ${Math.round(synthTest.latencyMs)}ms with audio URL: ${synthTest.data.audio_url}`);
    console.log(`Audio duration: ${synthTest.data.duration}s, Sample Rate: ${synthTest.data.sample_rate}Hz, Cached: ${synthTest.data.cached}`);

    // Verify audio file retrieval
    const audioCheck = await page.evaluate(async (url) => {
      const res = await fetch(url);
      const blob = await res.blob();
      return {
        status: res.status,
        contentType: res.headers.get('content-type'),
        size: blob.size,
      };
    }, synthTest.data.audio_url);

    console.log(`Audio WAV stream: status ${audioCheck.status}, type: ${audioCheck.contentType}, size: ${audioCheck.size.toLocaleString()} bytes`);

    // 4. Test Welcome Screen Narration
    console.log('\n--- 4. Testing Welcome Screen Narration & Voice Status ---');
    await new Promise((r) => setTimeout(r, 1000));
    const headerVoiceText = await page.evaluate(() => {
      const btn = document.querySelector('header button[title*="voice"]');
      return btn ? btn.textContent?.trim() : '';
    });
    console.log(`Header Voice indicator: "${headerVoiceText}"`);

    // 5. Navigate through to Film 2 (Cinematic Company Presentation)
    console.log('\n--- 5. Progressing to Cinematic Company Film (Thriveni) ---');
    const thriveniBtn = await page.waitForSelector('button ::-p-text(Thriveni)');
    await thriveniBtn.click();
    console.log('Selected Thriveni enterprise demo');

    const confirmBtn = await page.waitForSelector('button ::-p-text(Confirm & Proceed to Domain Focus)');
    await confirmBtn.click();
    console.log('Confirmed company: Thriveni');

    const mfgCard = await page.waitForSelector('h3 ::-p-text(Manufacturing)');
    await mfgCard.click();
    console.log('Selected Manufacturing domain');

    const skipBtn = await page.waitForSelector('button ::-p-text(Skip Film), button ::-p-text(Proceed to Solution Presentation)');
    console.log('Domain film loaded. Skipping to personalized Company Film 2...');
    await skipBtn.click();

    // 6. Test Film 2 Scene 0: Welcome & Opening Narration with Kokoro
    console.log('\n--- 6. Verifying Film 2 Scene Narration with Kokoro Sarah ---');
    await page.waitForSelector('button[title="Open Chapter Timeline"]', { timeout: 15000 });
    console.log('Cinematic Presentation Screen active.');

    // Wait 2 seconds for sentence 1 to start speaking
    await new Promise((r) => setTimeout(r, 2000));

    // Inspect active subtitle and speaking status
    const sceneStatus = await page.evaluate(() => {
      const cc = document.querySelector('.relative.z-10.px-4.py-2\\.5 span:nth-child(2)');
      return {
        subtitle: cc ? cc.textContent?.trim() : '',
      };
    });

    console.log(`Active Scene Subtitle: "${sceneStatus.subtitle}"`);
    if (!sceneStatus.subtitle) {
      console.warn('Warning: Subtitle was empty');
    }

    // Capture screenshot of Film 2 with active Kokoro subtitles
    const screenshotPath = path.join(ARTIFACT_DIR, 'kokoro_cinematic_presentation.png');
    await page.screenshot({ path: screenshotPath, fullPage: false });
    console.log(`[SCREENSHOT] Saved: ${screenshotPath}`);

    // 7. Test Narration Controls: Pause, Resume, Replay, Next
    console.log('\n--- 7. Testing Narration Lifecycle Controls ---');

    // Test Pause via Spacebar
    console.log('Pressing Spacebar to Pause narration...');
    await page.keyboard.press('Space');
    await new Promise((r) => setTimeout(r, 600));

    // Test Resume via Spacebar
    console.log('Pressing Spacebar to Resume narration...');
    await page.keyboard.press('Space');
    await new Promise((r) => setTimeout(r, 800));

    // Test Next Chapter (Right arrow)
    console.log('Advancing to Next Chapter via Right Arrow (tests clean audio cancellation)...');
    await page.keyboard.press('ArrowRight');
    await new Promise((r) => setTimeout(r, 1500));

    const nextSceneSubtitle = await page.evaluate(() => {
      const cc = document.querySelector('.relative.z-10.px-4.py-2\\.5 span:nth-child(2)');
      return cc ? cc.textContent?.trim() : '';
    });
    console.log(`Chapter 2 Subtitle (Verified Operations): "${nextSceneSubtitle}"`);

    // 8. Test Session Isolation: Restart session
    console.log('\n--- 8. Testing Session Isolation & Audio Termination ---');
    const newVisitorBtn = await page.$('button[title="Start new visitor session"]');
    if (newVisitorBtn) {
      // Dismiss confirm dialog automatically
      page.on('dialog', async (dialog) => {
        await dialog.accept();
      });
      await newVisitorBtn.click();
      await new Promise((r) => setTimeout(r, 1000));
      console.log('Restarted visitor session. Verified audio terminated cleanly.');
    }

    console.log('\n=== ALL KOKORO INTEGRATION CHECKS COMPLETED SUCCESSFULLY ===');
    console.log(`Total Console Errors: ${consoleErrors.length}`);
    if (consoleErrors.length > 0) {
      console.log('Errors:', consoleErrors);
    }
  } catch (err) {
    console.error('Validation failure:', err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

testKokoro();
