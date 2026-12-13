import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchIsolatedBrowser, createIsolatedRenderPage } from '../backend/src/services/browser.service.js';
import {
  installDeterministicRuntime,
  loadHtmlAndWaitForAssets
} from '../backend/src/services/rendering.service.js';
import { captureFrames } from '../backend/src/services/frame-capture.service.js';
import { encodeFramesToMp4, inspectMp4Metadata } from '../backend/src/services/video-encoder.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEST_TEMP = path.join(__dirname, '.phase4-tmp');

async function runPhase4Verification() {
  await fs.rm(TEST_TEMP, { recursive: true, force: true });
  const framesDir = path.join(TEST_TEMP, 'frames');
  const outputPath = path.join(TEST_TEMP, 'output.mp4');
  await fs.mkdir(framesDir, { recursive: true });

  const browser = await launchIsolatedBrowser();
  try {
    const html = await fs.readFile(path.join(__dirname, '01-css-only-scene.html'), 'utf8');
    const { context, page } = await createIsolatedRenderPage(browser, { width: 1280, height: 720 });
    await installDeterministicRuntime(page);
    await loadHtmlAndWaitForAssets(page, html);

    const captureRes = await captureFrames({
      page,
      framesDir,
      fps: 30,
      durationSeconds: 4,
      captureMode: 'deterministic'
    });
    await context.close();

    console.log('[Phase 4] Captured frames:', captureRes.totalFrames);

    const encodeRes = await encodeFramesToMp4({
      framesDir,
      outputPath,
      fps: 30,
      width: 1280,
      height: 720,
      totalFrames: captureRes.totalFrames
    });

    const stat = await fs.stat(outputPath);
    const meta = await inspectMp4Metadata(outputPath);
    console.log('[Phase 4] Encoded MP4:', { size: stat.size, source: encodeRes.ffmpegSource, meta });

    if (stat.size < 1000) throw new Error('Output MP4 is unexpectedly small');
    if (meta.codec !== 'h264' || meta.width !== 1280 || meta.height !== 720 || meta.fps !== 30) {
      throw new Error(`Unexpected MP4 metadata: ${JSON.stringify(meta)}`);
    }

    console.log('Phase 4 verification PASSED');
  } finally {
    await browser.close();
    await fs.rm(TEST_TEMP, { recursive: true, force: true });
  }
}

runPhase4Verification().catch((err) => {
  console.error('Phase 4 verification FAILED:', err);
  process.exit(1);
});
