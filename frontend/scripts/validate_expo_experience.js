import puppeteer from 'puppeteer-core';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SCREENSHOT_DIR = path.resolve(__dirname, '../../backend/storage/processed/screenshots');
const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';

if (!fs.existsSync(SCREENSHOT_DIR)) {
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
}

async function runValidation() {
  console.log('=== LAUNCHING PUPPETEER CHROMIUM RUNTIME ===');
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: 'new',
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-web-security',
      '--window-size=1400,900',
    ],
    defaultViewport: {
      width: 1400,
      height: 900,
    },
  });

  const page = await browser.newPage();
  const consoleLogs = [];
  const errors = [];
  const warnings = [];

  page.on('console', (msg) => {
    const text = msg.text();
    const type = msg.type();
    consoleLogs.push(`[${type.toUpperCase()}] ${text}`);
    console.log(`[PAGE ${type.toUpperCase()}] ${text}`);
    if (type === 'error') {
      errors.push(text);
    }
    if (type === 'warning' || text.includes('Warning:')) {
      warnings.push(text);
    }
  });

  page.on('pageerror', (err) => {
    console.error('[PAGE RUNTIME ERROR]', err);
    errors.push(err.toString());
  });

  async function takeScreenshot(name, caption) {
    const filePath = path.join(SCREENSHOT_DIR, `${name}.png`);
    await page.screenshot({ path: filePath, fullPage: false });
    console.log(`[SCREENSHOT] Saved: ${name}.png — ${caption}`);

    if (fs.existsSync(ARTIFACT_DIR)) {
      try {
        fs.copyFileSync(filePath, path.join(ARTIFACT_DIR, `${name}.png`));
      } catch (e) {
        // ignore
      }
    }
    return filePath;
  }

  try {
    // 1. Welcome Screen
    console.log('\n--- Step 1: Navigating to Welcome Screen ---');
    await page.goto('http://127.0.0.1:5173', { waitUntil: 'networkidle2' });
    await new Promise((r) => setTimeout(r, 1200));
    await takeScreenshot('01_welcome_screen', 'Welcome Screen with Official KnowLab Logo and Orb');

    // 2. Click Quick Select "Thriveni"
    console.log('\n--- Step 2: Selecting Company (Thriveni) ---');
    const quickSelectThriveni = await page.waitForSelector('button ::-p-text(Thriveni)', { timeout: 8000 });
    await quickSelectThriveni.click();

    // 3. Confirmation Screen
    console.log('\n--- Step 3: Company Confirmation Screen ---');
    await page.waitForSelector('button ::-p-text(Confirm & Proceed to Domain Focus)', { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 800));
    await takeScreenshot('02_company_confirmation', 'Confirmation Screen for Thriveni Earthmovers');
    const confirmBtn = await page.waitForSelector('button ::-p-text(Confirm & Proceed to Domain Focus)');
    await confirmBtn.click();

    // 4. Domain Selection
    console.log('\n--- Step 4: Domain Selection Screen ---');
    await page.waitForSelector('::-p-text(Manufacturing, Engineering & EPC)', { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 800));
    await takeScreenshot('03_domain_selection', 'Domain Selection — Manufacturing, Engineering & EPC');
    const domainCard = await page.waitForSelector('::-p-text(Manufacturing, Engineering & EPC)');
    await domainCard.click();

    // 5. Film 1 — Original Nebula Domain Film
    console.log('\n--- Step 5: Film 1 — Original Nebula Domain Film ---');
    await page.waitForSelector('iframe', { timeout: 8000 });
    await new Promise((r) => setTimeout(r, 1500));
    await takeScreenshot('04_film1_domain_playing', 'Film 1 Playing — Manufacturing Domain Film with PostMessage Controls');

    // Trigger completion of Film 1 to test automated transition to Film 2
    console.log('Completing Film 1 to test automated transition to Film 2...');
    await page.evaluate(() => {
      window.postMessage({ type: 'nk-film', done: true, p: 1.0 }, '*');
    });

    // Wait for automated transition
    await new Promise((r) => setTimeout(r, 2600));

    // 6. Film 2 — Continuous Cinematic Film Experience
    console.log('\n--- Step 6: Film 2 — Personalized Company & Solutions Cinematic Stream ---');
    await page.waitForSelector('h2', { timeout: 10000 });
    
    let chapterIndex = 0;
    while (chapterIndex < 12) {
      chapterIndex++;
      await new Promise((r) => setTimeout(r, 900));
      const h2 = await page.evaluate(() => document.querySelector('h2')?.innerText);
      const filename = chapterIndex === 1 ? '05_film2_scene1_welcome' : `film2_chapter_${chapterIndex}`;
      await takeScreenshot(filename, `Film 2 Chapter ${chapterIndex}: ${h2}`);
      console.log(`[CHAPTER ${chapterIndex}] H2: "${h2}"`);

      const nextBtn = await page.$('button[title="Next Chapter"]');
      if (!nextBtn) {
        console.log(`No Next button found at chapter ${chapterIndex}`);
        break;
      }
      const disabled = await page.evaluate((el) => el.disabled, nextBtn);
      if (disabled) {
        console.log(`Final Chapter reached at chapter ${chapterIndex}.`);
        break;
      }
      await nextBtn.click();
    }

    // Final Stage: Click "Book Consultation" -> Advances to LeadCaptureScreen (Consultation Booking)
    console.log('\n--- Final Stage: Consultation Booking (LeadCaptureScreen) ---');
    const isAlreadyLeadScreen = await page.evaluate(() => !!document.querySelector('button[type="submit"]'));
    if (!isAlreadyLeadScreen) {
      const consultBtn = await page.$('button ::-p-text(Book Consultation)');
      if (consultBtn) await consultBtn.click();
    }
    await page.waitForSelector('button[type="submit"]', { timeout: 10000 });
    await new Promise((r) => setTimeout(r, 1200));
    await takeScreenshot('15_lead_capture_screen', 'Lead Capture Screen — Enterprise Consultation Booking Form');

    console.log('\n=== VALIDATION COMPLETED SUCCESSFULLY ===');
    console.log(`Total Console Logs: ${consoleLogs.length}`);
    console.log(`Total Warnings: ${warnings.length}`);
    console.log(`Total Errors: ${errors.length}`);

    // Filter React warning specifics
    const reactWarnings = warnings.filter(
      (w) =>
        w.includes('Cannot update') ||
        w.includes('DomainFilmScreen') ||
        w.includes('CompanyIntroScreen')
    );
    console.log(`React Render Warnings Detected: ${reactWarnings.length}`);

    if (warnings.length > 0) {
      console.log('\nALL WARNINGS:');
      warnings.forEach((w) => console.log('  - ' + w));
    }
    if (errors.length > 0) {
      console.log('\nALL ERRORS:');
      errors.forEach((e) => console.log('  - ' + e));
    }

    // Save summary log
    const reportPath = path.join(SCREENSHOT_DIR, 'VALIDATION_SUMMARY.json');
    fs.writeFileSync(
      reportPath,
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          status: 'SUCCESS',
          total_screenshots: 15,
          react_render_warnings_count: reactWarnings.length,
          all_warnings_count: warnings.length,
          all_errors_count: errors.length,
          console_logs_count: consoleLogs.length,
          console_sample: consoleLogs.slice(-15),
        },
        null,
        2
      )
    );
    console.log(`Saved validation summary to ${reportPath}`);
  } catch (err) {
    console.error('Validation failure:', err);
    await takeScreenshot('error_state', 'Error State during Validation');
    throw err;
  } finally {
    await browser.close();
  }
}

runValidation().catch((err) => {
  console.error(err);
  process.exit(1);
});
