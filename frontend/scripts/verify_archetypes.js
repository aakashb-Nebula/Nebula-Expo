import puppeteer from 'puppeteer-core';
import path from 'path';

const ARTIFACT_DIR = 'C:\\Users\\AAKASH\\.gemini\\antigravity\\brain\\f8be2d9f-bd87-4884-b2b3-548886901550';
const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function verifyCompany(companyName, filename) {
  const browser = await puppeteer.launch({
    executablePath: CHROME_PATH,
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--window-size=1600,1000'],
    defaultViewport: { width: 1600, height: 1000 }
  });

  const page = await browser.newPage();
  try {
    console.log(`Testing company: ${companyName}...`);
    await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2' });

    // Click on company quick select chip
    const clicked = await page.evaluate((targetName) => {
      const btns = Array.from(document.querySelectorAll('button'));
      for (const b of btns) {
        if (b.textContent && b.textContent.includes(targetName)) {
          b.click();
          return true;
        }
      }
      return false;
    }, companyName);

    console.log(`Click result for ${companyName}:`, clicked);

    // Wait for the film scene header to appear
    await page.waitForFunction(() => {
      return document.body.innerText.includes('Scene 1 of 8') || document.body.innerText.includes('CINEMATIC EXPERIENCE');
    }, { timeout: 12000 });

    await new Promise(r => setTimeout(r, 2000));
    const shotPath = path.join(ARTIFACT_DIR, filename);
    await page.screenshot({ path: shotPath });
    console.log(`Saved screenshot: ${filename}`);
  } catch (err) {
    console.error(`Error verifying ${companyName}:`, err);
  } finally {
    await browser.close();
  }
}

async function run() {
  await verifyCompany('KaarTech', 'screen_07_kaartech_it_cloud.png');
  await verifyCompany('Thriveni', 'screen_08_thriveni_mining.png');
  await verifyCompany('LG', 'screen_09_lg_electronics.png');
  await verifyCompany('CRI Pumps', 'screen_10_cri_pumps_fluid.png');
}

run();
