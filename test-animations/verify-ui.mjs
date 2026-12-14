import { chromium } from '../backend/node_modules/playwright/index.mjs';

async function runUiTest() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
    await page.waitForSelector('.status-dot.online', { timeout: 10000 });
    await page.waitForSelector('iframe.preview-iframe', { timeout: 10000 });

    const hasDurationInput = await page.$('#export-duration');
    if (hasDurationInput) {
      throw new Error('Duration input field should have been removed from Export Settings.');
    }

    await page.selectOption('#export-resolution', '1280x720');
    await page.click('button:has-text("Export to MP4")');

    try {
      await page.waitForSelector('video.video-player', { timeout: 25000 });
    } catch (waitErr) {
      const sidebarText = await page.textContent('.sidebar-scroll');
      console.error('[UI DEBUG] Sidebar text:', sidebarText);
      throw waitErr;
    }
    const dlHref = await page.getAttribute('a:has-text("Download MP4")', 'href');

    console.log('[UI PASS]', { errors, dlHref });
    if (errors.length > 0 || !dlHref) {
      throw new Error(`UI test failed: errors=${JSON.stringify(errors)} dlHref=${dlHref}`);
    }
  } finally {
    await browser.close();
  }
}

runUiTest().catch((err) => {
  console.error('[UI FAIL]', err);
  process.exit(1);
});
