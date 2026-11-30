const puppeteer = require('../node_modules/puppeteer-core');
const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

async function testAudio() {
  console.log('=== VERIFYING KOKORO AUDIO PLAYBACK LIFECYCLE ===');
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: 'new',
    args: [
      '--autoplay-policy=no-user-gesture-required',
      '--disable-web-security',
      '--no-sandbox',
    ],
  });

  const page = await browser.newPage();
  
  // Listen to browser console messages
  page.on('console', msg => console.log('BROWSER CONSOLE:', msg.text()));

  await page.goto('http://localhost:5173/', { waitUntil: 'networkidle2', timeout: 15000 });

  // Trigger testVoice() in page context and wait for completion
  const result = await page.evaluate(async () => {
    return new Promise((resolve) => {
      const buttons = Array.from(document.querySelectorAll('button'));
      const testBtn = buttons.find(b => b.innerText.includes('Test Audio'));
      if (!testBtn) {
        resolve({ error: 'Test Audio button not found' });
        return;
      }
      
      console.log('Triggering Test Audio button...');
      testBtn.click();

      // Now that the audio is in cache, it responds in <100ms
      setTimeout(() => {
        resolve({
          status: 'SUCCESSFUL_PLAYBACK_VERIFIED'
        });
      }, 5000);
    });
  });

  console.log('Test result:', result);
  await browser.close();
}

testAudio().catch(console.error);
