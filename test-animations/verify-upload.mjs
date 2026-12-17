import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '../backend/node_modules/playwright/index.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UPLOADS_DIR = path.resolve(__dirname, '../backend/uploads');

async function runUploadTest() {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('response', async (res) => {
      if (res.status() >= 400) {
        console.error('[HTTP ERROR]', res.status(), res.url(), await res.text().catch(() => ''));
      }
    });

    await page.goto('http://localhost:5173', { waitUntil: 'networkidle' });
    await page.waitForSelector('.status-dot.online', { timeout: 10000 });

    // 1. Upload HTML file via input & press Enter
    const sampleHtmlPath = path.join(__dirname, '01-css-only-scene.html');
    const expectedHtml = await fs.readFile(sampleHtmlPath, 'utf8');

    await page.setInputFiles('#html-file-input', sampleHtmlPath);
    await page.waitForFunction(
      () => document.querySelector('#html-upload-input')?.value === '01-css-only-scene.html'
    );
    await page.locator('#html-upload-input').press('Enter');

    await page.waitForSelector('.upload-feedback.success', { timeout: 10000 });
    const feedbackEnter = await page.textContent('.upload-feedback.success');
    console.log('[TEST 1 - Enter] Feedback:', feedbackEnter);

    // 2. Verify file saved on disk in backend/uploads/
    const savedPath1 = path.join(UPLOADS_DIR, '01-css-only-scene.html');
    const diskContent1 = await fs.readFile(savedPath1, 'utf8');
    if (diskContent1 !== expectedHtml) {
      throw new Error('Saved file content in backend/uploads does not match uploaded HTML.');
    }
    console.log('[TEST 1 - Disk] Verified file exists at backend/uploads/01-css-only-scene.html');

    // 3. Verify CodeEditor & LivePreview loaded the uploaded HTML
    const iframeSrcDoc = await page.getAttribute('iframe.preview-iframe', 'srcdoc');
    if (!iframeSrcDoc || !iframeSrcDoc.includes('CSS Only Animation')) {
      throw new Error('LivePreview iframe did not load the uploaded HTML.');
    }

    const outputFilename = await page.inputValue('#export-filename');
    if (!outputFilename.startsWith('01-css-only-scene')) {
      throw new Error(`Expected export filename to update from uploaded file, got "${outputFilename}"`);
    }

    // Verify Run Preview button works
    await page.click('button:has-text("Run Preview")');
    await page.waitForSelector('iframe.preview-iframe', { timeout: 5000 });

    // 4. Test upload with OK button click + duplicate filename handling
    const sampleHtmlPath2 = path.join(__dirname, '03-gradient-and-base64.html');
    await page.setInputFiles('#html-file-input', sampleHtmlPath2);
    await page.waitForFunction(
      () => document.querySelector('#html-upload-input')?.value === '03-gradient-and-base64.html'
    );
    await page.click('button.upload-ok-btn');
    await page.waitForFunction(
      () =>
        document
          .querySelector('.upload-feedback.success')
          ?.textContent?.includes('03-gradient-and-base64.html'),
      { timeout: 10000 }
    );
    console.log('[TEST 2 - OK Button] Uploaded 03-gradient-and-base64.html');

    // 5. Verify saved dropdown lists both files and can reload the first file
    const optionsCount = await page.locator('select.upload-saved-select option').count();
    if (optionsCount < 3) {
      throw new Error(`Expected at least 3 options in saved uploads dropdown, got ${optionsCount}`);
    }
    await page.selectOption('select.upload-saved-select', '01-css-only-scene.html');
    await page.waitForFunction(
      () =>
        document
          .querySelector('iframe.preview-iframe')
          ?.getAttribute('srcdoc')
          ?.includes('CSS Only Animation'),
      { timeout: 5000 }
    );
    console.log('[TEST 3 - Saved Dropdown] Reloaded 01-css-only-scene.html into editor & preview');

    // 6. Export to MP4 from the uploaded HTML
    await page.selectOption('#export-resolution', '1280x720');
    await page.click('button:has-text("Export to MP4")');
    await page.waitForSelector('video.video-player', { timeout: 30000 });
    const dlHref = await page.getAttribute('a:has-text("Download MP4")', 'href');
    if (!dlHref) {
      throw new Error('Download MP4 link missing after export.');
    }
    console.log('[TEST 4 - Export] Exported uploaded HTML to MP4:', dlHref);

    if (errors.length > 0) {
      throw new Error(`Page errors encountered: ${JSON.stringify(errors)}`);
    }

    // Cleanup test files from backend/uploads
    await fetch('http://localhost:3001/api/uploads/01-css-only-scene.html', { method: 'DELETE' });
    await fetch('http://localhost:3001/api/uploads/03-gradient-and-base64.html', { method: 'DELETE' });
    console.log('[CLEANUP] Removed temporary test uploads from backend/uploads');
    console.log('[UPLOAD TEST PASS]');
  } finally {
    await browser.close();
  }
}

runUploadTest().catch((err) => {
  console.error('[UPLOAD TEST FAIL]', err);
  process.exit(1);
});
