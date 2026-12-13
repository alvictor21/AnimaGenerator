import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchIsolatedBrowser, createIsolatedRenderPage } from '../backend/src/services/browser.service.js';
import { loadHtmlAndWaitForAssets } from '../backend/src/services/rendering.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function runPhase2Verification() {
  const browser = await launchIsolatedBrowser();
  try {
    // 1. Base64 + 1280x720 viewport
    {
      const html = await fs.readFile(path.join(__dirname, '03-gradient-and-base64.html'), 'utf8');
      const { context, page } = await createIsolatedRenderPage(browser, { width: 1280, height: 720 });
      const res = await loadHtmlAndWaitForAssets(page, html);
      console.log('Test 1 (Base64 + 1280x720):', res.diagnostics);
      if (res.diagnostics.innerWidth !== 1280 || res.diagnostics.innerHeight !== 720) {
        throw new Error('Viewport mismatch');
      }
      if (res.diagnostics.imageCount !== 1 || res.diagnostics.brokenImageCount !== 0) {
        throw new Error('Base64 image failed to load');
      }
      res.dispose();
      await context.close();
    }

    // 2. External Fonts + 1920x1080 viewport
    {
      const html = await fs.readFile(path.join(__dirname, '04-external-fonts.html'), 'utf8');
      const { context, page } = await createIsolatedRenderPage(browser, { width: 1920, height: 1080 });
      const res = await loadHtmlAndWaitForAssets(page, html);
      console.log('Test 2 (External Fonts + 1920x1080):', res.diagnostics);
      if (res.diagnostics.innerWidth !== 1920 || res.diagnostics.innerHeight !== 1080) {
        throw new Error('Viewport mismatch');
      }
      res.dispose();
      await context.close();
    }

    // 3. Security isolation probe (must block localhost)
    {
      const html = await fs.readFile(path.join(__dirname, '06-security-probe.html'), 'utf8');
      const { context, page } = await createIsolatedRenderPage(browser, { width: 1280, height: 720 });
      const res = await loadHtmlAndWaitForAssets(page, html);
      await page.waitForTimeout(200);
      const statusText = await page.textContent('#status');
      console.log('Test 3 (Security probe):', statusText);
      if (statusText !== 'BLOCKED_SAFE') {
        throw new Error(`Security probe failed: ${statusText}`);
      }
      res.dispose();
      await context.close();
    }

    console.log('Phase 2 verification PASSED');
  } finally {
    await browser.close();
  }
}

runPhase2Verification().catch((err) => {
  console.error('Phase 2 verification FAILED:', err);
  process.exit(1);
});
