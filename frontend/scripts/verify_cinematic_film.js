import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';

const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function run() {
  console.log('Launching headless browser at:', CHROME_PATH);
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1000'],
    defaultViewport: { width: 1600, height: 1000 }
  });

  const page = await browser.newPage();

  // Listen to console logs
  page.on('console', msg => console.log('PAGE LOG:', msg.text()));
  page.on('pageerror', err => console.error('PAGE ERROR:', err));

  try {
    console.log('Navigating to http://localhost:5173/ ...');
    await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 15000 });

    // 1. Welcome Screen
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_01_welcome.png') });
    console.log('Captured screen_01_welcome.png');

    // 2. Select Aqua Group via button/chip
    console.log('Selecting Aqua Group...');
    const quickChip = await page.waitForSelector('button:has-text("Aqua Group"), button[title*="Aqua Group"], button:has(span:has-text("Aqua Group"))', { timeout: 8000 }).catch(() => null);

    if (quickChip) {
      await quickChip.click();
    } else {
      // Find button containing text "Aqua Group"
      const buttons = await page.$$('button');
      for (const btn of buttons) {
        const text = await page.evaluate(el => el.textContent, btn);
        if (text && text.includes('Aqua Group')) {
          await btn.click();
          break;
        }
      }
    }

    console.log('Waiting for Cinematic Film Screen to load...');
    await page.waitForSelector('text/Scene 1 of 8', { timeout: 15000 }).catch(async () => {
      // Fallback selector
      await page.waitForSelector('text/CINEMATIC EXPERIENCE', { timeout: 10000 });
    });

    // Capture Scene 1: The Company
    await new Promise(r => setTimeout(r, 2000));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_02_aqua_scene1_company.png') });
    console.log('Captured screen_02_aqua_scene1_company.png');

    // Click Scene 3 dot: The Pain Point Emerges
    console.log('Navigating to Scene 3 (Pain Point Emerges)...');
    const dots = await page.$$('button[title*="Scene"]');
    console.log(`Found ${dots.length} scene navigation dots.`);
    if (dots.length >= 3) {
      await dots[2].click();
      await new Promise(r => setTimeout(r, 1500));
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_03_aqua_scene3_pain_point.png') });
      console.log('Captured screen_03_aqua_scene3_pain_point.png');
    }

    // Click Scene 5 dot: ECI Enters
    console.log('Navigating to Scene 5 (ECI Enters)...');
    if (dots.length >= 5) {
      await dots[4].click();
      await new Promise(r => setTimeout(r, 1500));
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_04_aqua_scene5_eci_enters.png') });
      console.log('Captured screen_04_aqua_scene5_eci_enters.png');
    }

    // Click Scene 7 dot: The Transformation
    console.log('Navigating to Scene 7 (The Transformation)...');
    if (dots.length >= 7) {
      await dots[6].click();
      await new Promise(r => setTimeout(r, 1500));
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_05_aqua_scene7_transformation.png') });
      console.log('Captured screen_05_aqua_scene7_transformation.png');
    }

    // Click Scene 8 dot: The Final Reveal
    console.log('Navigating to Scene 8 (The Final Reveal)...');
    if (dots.length >= 8) {
      await dots[7].click();
      await new Promise(r => setTimeout(r, 1500));
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_06_aqua_scene8_final_reveal.png') });
      console.log('Captured screen_06_aqua_scene8_final_reveal.png');
    }

    // Now test KaarTech for distinct IT/Cloud S/4HANA world
    console.log('Navigating back to Welcome to test KaarTech...');
    await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2' });
    const buttons = await page.$$('button');
    for (const btn of buttons) {
      const text = await page.evaluate(el => el.textContent, btn);
      if (text && text.includes('KaarTech')) {
        await btn.click();
        break;
      }
    }

    await page.waitForSelector('text/Scene 1 of 8', { timeout: 15000 });
    await new Promise(r => setTimeout(r, 2000));
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_07_kaartech_scene1_it_cloud.png') });
    console.log('Captured screen_07_kaartech_scene1_it_cloud.png');

    console.log('Verification completed successfully!');
  } catch (err) {
    console.error('Verification failed with error:', err);
    await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_error_debug.png') });
  } finally {
    await browser.close();
  }
}

run();
