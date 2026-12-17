import { chromium } from '../backend/node_modules/playwright/index.mjs';

async function runImageTest() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
    await page.waitForSelector('.status-dot.online', { timeout: 10000 });

    // 1. Ensure page header shows Anigent and subtitle
    const headerTitle = (await page.textContent('.header-title'))?.trim();
    const headerSubtitle = (await page.textContent('.header-subtitle'))?.trim();
    if (headerTitle !== 'Anigent') {
      throw new Error(`Expected header title "Anigent", got "${headerTitle}"`);
    }
    if (!headerSubtitle?.includes('Animation Generator Agent') || !headerSubtitle?.includes('by alvictor21 a.k.a Adnan Alvictor')) {
      throw new Error(`Unexpected header subtitle: "${headerSubtitle}"`);
    }

    // 2. Ensure Export sidebar has Video and Image tabs
    const tabs = await page.locator('.sidebar-tabs [role=tab]').allTextContents();
    if (tabs.join(',') !== 'Video,Image') {
      throw new Error(`Expected Video,Image tabs, got "${tabs.join(',')}"`);
    }

    // 3. Switch to Image tab and verify default 1920x1080 resolution
    await page.click('.sidebar-tabs button:has-text("Image")');
    const resVal = await page.inputValue('#image-export-resolution');
    if (resVal !== '1920x1080') {
      throw new Error(`Expected default image resolution 1920x1080, got "${resVal}"`);
    }

    // 4. Export PNG at 1920x1080
    await page.click('button:has-text("Export to PNG")');
    await page.waitForSelector('img.image-preview', { timeout: 25000 });
    const pngHref = await page.getAttribute('a:has-text("Download PNG")', 'href');
    if (!pngHref) throw new Error('Missing Download PNG link');

    const pngRes = await page.request.get(`http://localhost:5173${pngHref}`);
    const pngBuf = await pngRes.body();
    if (pngRes.headers()['content-type'] !== 'image/png') {
      throw new Error(`Expected image/png, got ${pngRes.headers()['content-type']}`);
    }
    const pngW = pngBuf.readUInt32BE(16);
    const pngH = pngBuf.readUInt32BE(20);
    if (pngW !== 1920 || pngH !== 1080) {
      throw new Error(`Expected PNG dimensions 1920x1080, got ${pngW}x${pngH}`);
    }

    // 5. Switch to JPG and export JPG at 1920x1080
    await page.click('button:has-text("JPG (.jpg)")');
    await page.click('button:has-text("Export to JPG")');
    await page.waitForSelector('a:has-text("Download JPG")', { timeout: 25000 });
    const jpgHref = await page.getAttribute('a:has-text("Download JPG")', 'href');
    if (!jpgHref) throw new Error('Missing Download JPG link');

    const jpgRes = await page.request.get(`http://localhost:5173${jpgHref}`);
    const jpgBuf = await jpgRes.body();
    if (jpgRes.headers()['content-type'] !== 'image/jpeg') {
      throw new Error(`Expected image/jpeg, got ${jpgRes.headers()['content-type']}`);
    }
    if (jpgBuf[0] !== 0xff || jpgBuf[1] !== 0xd8 || jpgBuf[2] !== 0xff) {
      throw new Error('Invalid JPEG magic bytes');
    }

    if (errors.length > 0) {
      throw new Error(`Page errors detected: ${JSON.stringify(errors)}`);
    }

    console.log('[IMAGE E2E PASS]', {
      headerTitle,
      tabs,
      pngDimensions: `${pngW}x${pngH}`,
      pngBytes: pngBuf.length,
      jpgBytes: jpgBuf.length,
      pngHref,
      jpgHref
    });
  } finally {
    await browser.close();
  }
}

runImageTest().catch((err) => {
  console.error('[IMAGE E2E FAIL]', err);
  process.exit(1);
});
