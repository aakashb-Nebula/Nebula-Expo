const puppeteer = require('../node_modules/puppeteer-core');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

(async () => {
  console.log('Launching Chrome to test hands-free company flow...');
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--disable-web-security',
      '--no-sandbox'
    ]
  });

  const page = await browser.newPage();
  page.on('console', msg => {
    const txt = msg.text();
    if (txt.includes('GlobalAudioManager') || txt.includes('Navigation') || txt.includes('error') || txt.includes('Error')) {
      console.log('BROWSER LOG:', txt);
    }
  });

  try {
    await page.goto('http://localhost:5173', { waitUntil: 'networkidle2', timeout: 15000 });
    console.log('Page loaded');

    // Check home buttons
    const buttons = await page.$$eval('button', btns => btns.map(b => b.innerText.trim()).filter(Boolean));
    console.log('Home buttons:', buttons);

    // Click on Apex Coco chip directly on Home, or use text input
    const clickedChip = await page.evaluate(() => {
      const allBtns = Array.from(document.querySelectorAll('button'));
      const chip = allBtns.find(b => b.innerText.includes('Apex Coco'));
      if (chip) {
        chip.click();
        return true;
      }
      return false;
    });
    console.log('Clicked Apex Coco chip:', clickedChip);

    await new Promise(r => setTimeout(r, 1500));

    // Now check if we are on COMPANY_CONFIRM
    const confirmInfo = await page.evaluate(() => {
      const text = document.body.innerText;
      return {
        isCompanyConfirm: text.includes('Confirm your organisation') || text.includes('Step 2 of 3'),
        hasCountdown: text.includes('Auto-playing in') || text.includes('Say "Yes"'),
        hasApex: text.includes('Apex Coco')
      };
    });
    console.log('Company confirmation screen state:', confirmInfo);

    // Let's test hands-free auto-advance by waiting 7 seconds for the 6-second countdown to expire!
    console.log('Waiting 7 seconds for hands-free auto-advance countdown to finish...');
    await new Promise(r => setTimeout(r, 7000));

    const postAdvanceScreen = await page.evaluate(() => {
      const text = document.body.innerText;
      return {
        screenTextSnippet: text.slice(0, 300).replace(/\n/g, ' '),
        isFilmPrep: text.includes('preparing your film') || text.includes('A film for') || text.includes('Start Film Now'),
        isPresentation: text.includes('Enterprise Chat Interface') || text.includes('ECI') || text.includes('Diagnostic')
      };
    });
    console.log('Hands-free auto-advance result:', postAdvanceScreen);

    // Let's click "Start Film Now" or wait for FILM_PREP to transition to PRESENTATION
    console.log('Testing transition from FILM_PREP to PRESENTATION...');
    const clickedStartFilm = await page.evaluate(() => {
      const btns = Array.from(document.querySelectorAll('button'));
      const btn = btns.find(b => b.innerText.includes('Start Film Now'));
      if (btn) {
        btn.click();
        return true;
      }
      return false;
    });
    console.log('Clicked Start Film Now:', clickedStartFilm);

    await new Promise(r => setTimeout(r, 2000));

    const finalScreen = await page.evaluate(() => {
      const text = document.body.innerText;
      return {
        screenTextSnippet: text.slice(0, 300).replace(/\n/g, ' '),
        isPresentationActive: text.includes('Enterprise Chat Interface') || text.includes('ECI') || text.includes('PHASE') || text.includes('Diagnostics') || text.includes('Skip')
      };
    });
    console.log('Final Screen verification:', finalScreen);

    console.log('\n=== TEST COMPLETED SUCCESSFULLY ===');
  } catch (err) {
    console.error('Test error:', err);
  } finally {
    await browser.close();
  }
})();
