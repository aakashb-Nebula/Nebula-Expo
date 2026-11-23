import puppeteer from 'puppeteer-core';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';
const FRONTEND_URL = 'http://localhost:5173/';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    defaultViewport: { width: 1920, height: 1080 },
    args: ['--autoplay-policy=no-user-gesture-required']
  });
  const page = await browser.newPage();
  await page.goto(FRONTEND_URL, { waitUntil: 'networkidle0' });

  console.log('Navigated to Welcome Screen.');
  
  // Click "Search Company" button
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const searchBtn = buttons.find(b => b.innerText.includes('Search Company'));
    if (searchBtn) searchBtn.click();
  });

  console.log('Clicked Search Company button. Waiting for input...');
  await page.waitForSelector('input[type="text"]');
  
  await delay(500);
  await page.type('input[type="text"]', 'Quantum Autonomous Robotics Inc');
  console.log('Typed Quantum Autonomous Robotics Inc into search...');

  // Wait for "Explore as Quantum Autonomous Robotics Inc" button
  await page.waitForFunction(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    return buttons.some(b => b.innerText.includes('Quantum Autonomous Robotics Inc'));
  }, { timeout: 15000 });

  console.log('Found unlisted enterprise exploration button. Clicking...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const exploreBtn = buttons.find(b => b.innerText.includes('Quantum Autonomous Robotics Inc'));
    if (exploreBtn) exploreBtn.click();
  });

  console.log('Waiting for Confirmation Screen...');
  await page.waitForFunction(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    return buttons.some(b => b.innerText.includes('Confirm'));
  }, { timeout: 15000 });

  await delay(500);
  console.log('Clicking Confirm button on Confirmation Screen...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const confirmBtn = buttons.find(b => b.innerText.includes('Confirm'));
    if (confirmBtn) confirmBtn.click();
  });

  console.log('Waiting for film presentation canvas to load...');
  await page.waitForFunction(() => {
    return document.querySelector('canvas') !== null;
  }, { timeout: 80000 });

  await delay(3000);

  const bodyText = await page.evaluate(() => document.body.innerText);
  const hasIllustrativeBadge = bodyText.includes('Illustrative');
  console.log('Scenario 4 Badge check - Has Illustrative Badge:', hasIllustrativeBadge);

  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_rebuild_13_unknown_company_illustrative.png') });
  console.log('Successfully saved: screen_rebuild_13_unknown_company_illustrative.png');

  await browser.close();
}

run().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
