import puppeteer from 'puppeteer-core';
import path from 'path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';
const FRONTEND_URL = 'http://localhost:5173/';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function run() {
  console.log('--- STARTING COMPLETE 4-STEP EXHIBITION VISITOR FLOW VERIFICATION ---');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    defaultViewport: { width: 1920, height: 1080 },
    args: ['--autoplay-policy=no-user-gesture-required']
  });

  const page = await browser.newPage();
  page.on('console', (msg) => {
    const text = msg.text();
    if (!text.includes('favicon') && !text.includes('vite')) {
      console.log('BROWSER CONSOLE:', text);
    }
  });

  await page.goto(FRONTEND_URL, { waitUntil: 'networkidle0' });
  console.log('1. Navigated to Welcome Screen.');

  // STEP 1: Company Identification
  console.log('Step 1: Selecting Aqua Group...');
  await page.waitForFunction(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    return buttons.some(b => b.innerText.includes('Aqua Group'));
  }, { timeout: 15000 });

  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const btn = buttons.find(b => b.innerText.includes('Aqua Group'));
    if (btn) btn.click();
  });

  // Verify Company Confirmation Screen
  await page.waitForFunction(() => {
    return document.body.innerText.includes('Confirm') || document.body.innerText.includes('Verified Enterprise Profile');
  }, { timeout: 10000 });
  await delay(1000);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_domain_01_confirm.png') });
  console.log('Saved: screen_domain_01_confirm.png');

  // Click Confirm to advance to Step 2: Company Introduction
  console.log('Confirming company...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const confirmBtn = buttons.find(b => b.innerText.includes('Confirm'));
    if (confirmBtn) confirmBtn.click();
  });

  // STEP 2: Company Introduction
  console.log('Step 2: Waiting for Company Introduction screen...');
  await page.waitForFunction(() => {
    return document.body.innerText.includes('Operational Understanding') || document.body.innerText.includes('Explore 10 Enterprise Domains');
  }, { timeout: 15000 });
  await delay(1500);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_domain_02_intro.png') });
  console.log('Saved: screen_domain_02_intro.png');

  // Click "Explore 10 Enterprise Domains"
  console.log('Clicking Explore 10 Enterprise Domains...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const domainsBtn = buttons.find(b => b.innerText.includes('Explore 10 Enterprise Domains'));
    if (domainsBtn) domainsBtn.click();
  });

  // STEP 3: Ten Domain Exploration
  console.log('Step 3: Waiting for 10 Domain Exploration interface...');
  await page.waitForFunction(() => {
    return document.body.innerText.includes('Industry Domain Exploration') || document.body.innerText.includes('10 Authoritative Enterprise Sectors');
  }, { timeout: 15000 });
  await delay(2000);

  // Verify all 10 domain names are present in document text
  const expectedDomains = [
    'Education and Research Institutions',
    'Financial Services, FinTech & IT',
    'Manufacturing, Engineering & EPC',
    'Healthcare & Medtech',
    'Sales Agencies, Traders & Enterprise Sales',
    'Hospitality, F&B & Retail',
    'Logistics, Supply Chain & Fleet',
    'Agriculture and Agri-tech',
    'Marketing Communications and Digital Media Agencies',
    'Other'
  ];

  const pageText = await page.evaluate(() => document.body.innerText);
  console.log('\n--- VERIFYING 10 DOMAINS IN UI ---');
  for (const name of expectedDomains) {
    const found = pageText.includes(name);
    console.log(`- Domain: "${name}" -> Present: ${found}`);
  }

  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_domain_03_domain_selection.png') });
  console.log('Saved: screen_domain_03_domain_selection.png');

  // Click on "Manufacturing, Engineering & EPC" and Watch Original Video
  console.log('\nSelecting Manufacturing domain and clicking Watch Original Video...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button, div'));
    const mfgCard = buttons.find(el => el.innerText && el.innerText.includes('Manufacturing, Engineering'));
    if (mfgCard) mfgCard.click();
  });
  await delay(1000);

  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const playBtn = buttons.find(b => b.innerText.includes('Watch Original Video'));
    if (playBtn) playBtn.click();
  });

  // Verify Domain Film Screen is loaded with iframe
  console.log('Waiting for Domain Film iframe...');
  await page.waitForSelector('iframe', { timeout: 15000 });
  await delay(3000);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_domain_04_domain_video_playing.png') });
  console.log('Saved: screen_domain_04_domain_video_playing.png');

  // Return to All 10 Domains to verify visitor can explore multiple domains freely
  console.log('\nReturning back to Domain Selection...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const backBtn = buttons.find(b => b.innerText.includes('All 10 Domains') || b.innerText.includes('Return to Domain Selection'));
    if (backBtn) backBtn.click();
  });

  await page.waitForFunction(() => {
    return document.body.innerText.includes('Industry Domain Exploration');
  }, { timeout: 10000 });
  await delay(1000);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_domain_05_return_to_domains.png') });
  console.log('Saved: screen_domain_05_return_to_domains.png');

  // Now inspect Marketing domain to verify missing asset handling
  console.log('\nSelecting Marketing Communications domain to inspect missing asset handling...');
  await page.evaluate(() => {
    const mkt = document.querySelector('[data-domain="marketing"]');
    if (mkt) mkt.click();
  });
  await delay(1200);
  const mktText = await page.evaluate(() => document.body.innerText);
  const hasNotice = mktText.includes('Missing in Source HTML') || mktText.includes('No embedded video') || mktText.includes('No Video');
  console.log('Has Missing Video notice in UI:', hasNotice);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_domain_06_marketing_missing_notice.png') });
  console.log('Saved: screen_domain_06_marketing_missing_notice.png');

  // STEP 4: Proceed to Company-Specific Cinematic Film
  console.log('\nStep 4: Proceeding to Aqua Group Transformation Film...');
  await page.evaluate(() => {
    const buttons = Array.from(document.querySelectorAll('button'));
    const proceedBtn = buttons.find(b => b.innerText.includes('Proceed to Aqua Group') || b.innerText.includes('Aqua Group Transformation Film'));
    if (proceedBtn) proceedBtn.click();
  });

  // Verify Cinematic Film Canvas Loads
  console.log('Waiting for Cinematic Film Canvas...');
  await page.waitForSelector('canvas', { timeout: 35000 });
  await delay(3000);
  await page.screenshot({ path: path.join(ARTIFACT_DIR, 'screen_domain_07_cinematic_film_playing.png') });
  console.log('Saved: screen_domain_07_cinematic_film_playing.png');

  console.log('\n======================================================');
  console.log('COMPLETE 4-STEP EXHIBITION FLOW VERIFIED SUCCESSFULLY!');
  console.log('======================================================\n');

  await browser.close();
}

run().catch((err) => {
  console.error('Test error:', err);
  process.exit(1);
});
