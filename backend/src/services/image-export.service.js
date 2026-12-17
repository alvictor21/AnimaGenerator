import { ensureBaseDirectories, getFileSize } from '../utils/file-manager.js';
import { launchIsolatedBrowser, createIsolatedRenderPage } from './browser.service.js';
import { loadHtmlAndWaitForAssets } from './rendering.service.js';

export async function renderHtmlToImage({
  html,
  width = 1920,
  height = 1080,
  format = 'png',
  quality = 92,
  blockExternalNetwork = false,
  outputPath
}) {
  let browser = null;
  let context = null;
  let disposeRenderListeners = null;

  try {
    await ensureBaseDirectories();

    browser = await launchIsolatedBrowser();
    const isolated = await createIsolatedRenderPage(browser, {
      width,
      height,
      blockExternalNetwork
    });
    context = isolated.context;
    const { page } = isolated;

    const loaded = await loadHtmlAndWaitForAssets(page, html);
    disposeRenderListeners = loaded.dispose;

    await page.evaluate(async () => {
      if (window.animationController && typeof window.animationController.seek === 'function') {
        try {
          window.animationController.seek(0);
        } catch (_) {}
      } else if (typeof window.renderFrame === 'function') {
        try {
          window.renderFrame(0);
        } catch (_) {}
      }

      if (document.fonts && document.fonts.ready) {
        await document.fonts.ready.catch(() => {});
      }

      await new Promise((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            setTimeout(resolve, 120);
          });
        });
      });
    });

    const screenshotOptions = {
      path: outputPath,
      type: format === 'jpg' ? 'jpeg' : 'png',
      fullPage: false
    };

    if (format === 'jpg') {
      screenshotOptions.quality = quality;
    }

    await page.screenshot(screenshotOptions);

    const fileSize = await getFileSize(outputPath);
    const warning =
      loaded.pageErrors.length > 0 ? `Page script error: ${loaded.pageErrors[0]}` : null;

    return {
      width,
      height,
      format,
      fileSize,
      warning
    };
  } finally {
    if (disposeRenderListeners) {
      try {
        disposeRenderListeners();
      } catch {}
    }
    if (context) {
      await context.close().catch(() => {});
    }
    if (browser) {
      await browser.close().catch(() => {});
    }
  }
}
