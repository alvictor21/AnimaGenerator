import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchIsolatedBrowser, createIsolatedRenderPage } from '../backend/src/services/browser.service.js';
import {
  installDeterministicRuntime,
  loadHtmlAndWaitForAssets,
  detectAnimationDuration
} from '../backend/src/services/rendering.service.js';
import { captureFrames, ExportCancelledError } from '../backend/src/services/frame-capture.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_TEMP = path.join(__dirname, '.phase3-tmp');

async function testScenario(browser, file, fps, explicitDuration = null) {
  const html = await fs.readFile(path.join(__dirname, file), 'utf8');
  const framesDir = path.join(TEST_TEMP, path.basename(file, '.html'));
  await fs.mkdir(framesDir, { recursive: true });

  const { context, page } = await createIsolatedRenderPage(browser, { width: 1280, height: 720 });
  await installDeterministicRuntime(page);
  await loadHtmlAndWaitForAssets(page, html);

  const detected = await detectAnimationDuration(page, 5);
  const durationSeconds = explicitDuration ?? detected.duration;

  const result = await captureFrames({
    page,
    framesDir,
    fps,
    durationSeconds,
    captureMode: 'deterministic'
  });

  const files = (await fs.readdir(framesDir)).sort();
  const firstFrame = await fs.readFile(path.join(framesDir, files[0]));
  const lastFrame = await fs.readFile(path.join(framesDir, files[files.length - 1]));

  if (Buffer.compare(firstFrame, lastFrame) === 0) {
    throw new Error(`Frames did not change across timeline for ${file}`);
  }

  console.log(
    `[Phase 3] ${file}: detected=${detected.duration}s (${detected.source}), captured=${files.length} frames (${files[0]}..${files[files.length - 1]})`
  );

  await context.close();
  return result;
}

async function runPhase3Verification() {
  await fs.rm(TEST_TEMP, { recursive: true, force: true });
  const browser = await launchIsolatedBrowser();

  try {
    // 1. CSS-only 4s auto-detect at 5 fps -> 20 frames
    await testScenario(browser, '01-css-only-scene.html', 5);

    // 2. rAF canvas particles for 1s at 10 fps -> 10 frames
    await testScenario(browser, '02-raf-canvas-particles.html', 10, 1);

    // 3. animationController 3s auto-detect at 5 fps -> 15 frames
    await testScenario(browser, '05-animation-controller.html', 5);

    // 4. Cancellation test
    const controller = new AbortController();
    const html = await fs.readFile(path.join(__dirname, '01-css-only-scene.html'), 'utf8');
    const cancelDir = path.join(TEST_TEMP, 'cancel-test');
    await fs.mkdir(cancelDir, { recursive: true });
    const { context, page } = await createIsolatedRenderPage(browser, { width: 1280, height: 720 });
    await installDeterministicRuntime(page);
    await loadHtmlAndWaitForAssets(page, html);

    let cancelled = false;
    try {
      await captureFrames({
        page,
        framesDir: cancelDir,
        fps: 10,
        durationSeconds: 4,
        captureMode: 'deterministic',
        signal: controller.signal,
        onProgress: ({ framesProcessed }) => {
          if (framesProcessed === 3) controller.abort();
        }
      });
    } catch (err) {
      if (err instanceof ExportCancelledError) {
        cancelled = true;
      } else {
        throw err;
      }
    } finally {
      await context.close();
    }

    if (!cancelled) {
      throw new Error('Cancellation did not abort frame capture');
    }
    console.log('[Phase 3] Cancellation verified cleanly at frame 3');
    console.log('Phase 3 verification PASSED');
  } finally {
    await browser.close();
    await fs.rm(TEST_TEMP, { recursive: true, force: true });
  }
}

runPhase3Verification().catch((err) => {
  console.error('Phase 3 verification FAILED:', err);
  process.exit(1);
});
