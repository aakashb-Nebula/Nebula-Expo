const puppeteer = require('./frontend/node_modules/puppeteer-core');
const path = require('path');

const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';

async function run() {
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    defaultViewport: { width: 1920, height: 1080 }
  });
  const page = await browser.newPage();
  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle0' });
  
  await page.waitForSelector('input[type="text"]');
  await page.type('input[type="text"]', 'Quantum Autonomous Robotics Inc');
  await page.keyboard.press('Enter');

  console.log('Submitted Quantum Autonomous Robotics Inc...');
  
  // Wait for presentation to load and film screen to appear
  await page.waitForFunction(() => {
    return document.querySelector('canvas') !== null;
  }, { timeout: 35000 });

  await new Promise(r => setTimeout(r, 2000));
  
  const hasBadge = await page.evaluate(() => document.body.innerText.includes('Illustrative'));
  console.log('Scenario 4 Badge check - Has Illustrative Badge:', hasBadge);
  
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_rebuild_13_unknown_company_illustrative.png') });
  console.log('Saved screen_rebuild_13_unknown_company_illustrative.png');
  
  await browser.close();
}

run().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
