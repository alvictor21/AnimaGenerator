import { chromium } from 'playwright';

const PRIVATE_IP_PATTERNS = [
  /^localhost$/i,
  /^render\.studio\.local$/i,
  /^127\.\d+\.\d+\.\d+$/,
  /^0\.0\.0\.0$/,
  /^::1$/,
  /^\[::1\]$/,
  /^10\.\d+\.\d+\.\d+$/,
  /^192\.168\.\d+\.\d+$/,
  /^169\.254\.\d+\.\d+$/,
  /^172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+$/
];

function isBlockedUrl(rawUrl, blockExternalNetwork) {
  if (!rawUrl || rawUrl === 'about:blank') return false;
  if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) return false;

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return true;
  }

  if (parsed.protocol === 'file:' || parsed.protocol === 'chrome:' || parsed.protocol === 'chrome-extension:') {
    return true;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return true;
  }

  const hostname = parsed.hostname.toLowerCase();
  if (PRIVATE_IP_PATTERNS.some((pattern) => pattern.test(hostname))) {
    return true;
  }

  if (blockExternalNetwork) {
    return true;
  }

  return false;
}

const COMMON_LAUNCH_ARGS = [
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding'
];

const GPU_LAUNCH_ARGS = [
  '--headless=new',
  '--use-gl=angle',
  '--use-angle=d3d11',
  '--enable-gpu-rasterization',
  '--ignore-gpu-blocklist'
];

export async function launchIsolatedBrowser() {
  try {
    return await chromium.launch({
      headless: true,
      args: [...GPU_LAUNCH_ARGS, ...COMMON_LAUNCH_ARGS]
    });
  } catch (err) {
    console.warn('[browser] GPU launch failed, falling back to default headless Chromium:', err.message);
    return chromium.launch({
      headless: true,
      args: COMMON_LAUNCH_ARGS
    });
  }
}

export async function createIsolatedRenderPage(browser, { width, height, blockExternalNetwork = false }) {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    ignoreHTTPSErrors: false,
    javaScriptEnabled: true,
    acceptDownloads: false,
    permissions: []
  });

  await context.route('**/*', async (route) => {
    const requestUrl = route.request().url();
    if (isBlockedUrl(requestUrl, blockExternalNetwork)) {
      await route.abort('blockedbyclient');
      return;
    }
    await route.continue();
  });

  const page = await context.newPage();
  page.setDefaultTimeout(30000);

  // Prevent untrusted modal dialogs or popups from hanging headless capture
  page.on('dialog', (dialog) => {
    dialog.dismiss().catch(() => {});
  });
  page.on('popup', (popup) => {
    popup.close().catch(() => {});
  });

  return { context, page };
}

export async function checkPlaywrightReady() {
  try {
    const executablePath = chromium.executablePath();
    return Boolean(executablePath);
  } catch {
    return false;
  }
}
