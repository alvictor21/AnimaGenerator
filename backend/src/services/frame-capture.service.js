import path from 'node:path';
import { formatFrameFilename } from '../utils/file-manager.js';
import { resetAnimationToStart, seekAnimationToTime } from './rendering.service.js';

export class ExportCancelledError extends Error {
  constructor() {
    super('Export job was cancelled.');
    this.name = 'ExportCancelledError';
  }
}

async function waitUntilDue(dueMs, signal) {
  while (true) {
    if (signal?.aborted) throw new ExportCancelledError();
    const remaining = dueMs - performance.now();
    if (remaining <= 0) return;

    if (remaining > 18) {
      await new Promise((resolve) => setTimeout(resolve, Math.floor(remaining - 16)));
    } else {
      await new Promise((resolve) => setImmediate(resolve));
    }
  }
}

/**
 * GPU Live Stream Pipeline (Best-practice real-time compositor streaming):
 * - No per-frame page.screenshot() loop
 * - No temporary PNG files on disk
 * - Chromium GPU compositor pushes frames via CDP Page.startScreencast
 * - Frames are piped directly to FFmpeg stdin (h264_nvenc / hardware GPU encoder)
 */
export async function streamGpuScreencastToEncoder({
  page,
  context,
  width,
  height,
  fps,
  durationSeconds,
  encoderStream,
  signal,
  onProgress
}) {
  const totalFrames = Math.max(1, Math.round(durationSeconds * fps));
  const frameIntervalMs = 1000 / fps;
  const startedAt = Date.now();

  const cdp = await context.newCDPSession(page);
  let latestFrame = null;
  let screencastFramesReceived = 0;

  const onScreencastFrame = async ({ data, sessionId }) => {
    screencastFramesReceived++;
    latestFrame = Buffer.from(data, 'base64');
    await cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  };

  cdp.on('Page.screencastFrame', onScreencastFrame);

  try {
    // Restart CSS/WAAPI animations cleanly from t=0 and ensure GPU compositor surface is painted
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          if (typeof document.getAnimations === 'function') {
            for (const anim of document.getAnimations({ subtree: true })) {
              try {
                anim.currentTime = 0;
                anim.play();
              } catch {}
            }
          }
          requestAnimationFrame(() => requestAnimationFrame(resolve));
        })
    );

    // Grab initial t=0 frame before starting screencast so t=0 is never empty
    try {
      const initShot = await cdp.send('Page.captureScreenshot', {
        format: 'jpeg',
        quality: 94,
        optimizeForSpeed: true
      });
      latestFrame = Buffer.from(initShot.data, 'base64');
    } catch {
      // Fallback: wait briefly for first screencast frame below if initial CDP shot is busy
    }

    await cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 94,
      maxWidth: width,
      maxHeight: height,
      everyNthFrame: 1
    });

    if (!latestFrame) {
      const deadline = performance.now() + 2000;
      while (!latestFrame && performance.now() < deadline) {
        if (signal?.aborted) throw new ExportCancelledError();
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      if (!latestFrame) {
        const fallbackBuf = await page.screenshot({ type: 'jpeg', quality: 94, animations: 'allow' });
        latestFrame = fallbackBuf;
      }
    }

    const streamStartPerf = performance.now();

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (signal?.aborted) throw new ExportCancelledError();

      const due = streamStartPerf + frameIndex * frameIntervalMs;
      await waitUntilDue(due, signal);

      if (signal?.aborted) throw new ExportCancelledError();

      await encoderStream.writeFrame(latestFrame);

      const framesProcessed = frameIndex + 1;
      const elapsedSec = (Date.now() - startedAt) / 1000;
      const avgPerFrame = elapsedSec / framesProcessed;
      const remainingFrames = totalFrames - framesProcessed;
      const estimatedRemainingSeconds =
        framesProcessed >= 3 ? Math.max(0, avgPerFrame * remainingFrames) : null;

      if (onProgress) {
        onProgress({
          framesProcessed,
          totalFrames,
          estimatedRemainingSeconds,
          screencastFramesReceived
        });
      }
    }
  } finally {
    cdp.off('Page.screencastFrame', onScreencastFrame);
    await cdp.send('Page.stopScreencast').catch(() => {});
    await cdp.detach().catch(() => {});
  }

  return {
    totalFrames,
    fps,
    durationSeconds,
    screencastFramesReceived
  };
}

/**
 * GPU Deterministic Pipe Pipeline (Frame-accurate, zero disk PNGs):
 * - Virtualizes clocks & CSS/WAAPI timelines frame-by-frame
 * - Captures fast CDP JPEG buffer directly into FFmpeg stdin (h264_nvenc)
 */
export async function streamDeterministicFramesToEncoder({
  page,
  context,
  fps,
  durationSeconds,
  encoderStream,
  signal,
  onProgress
}) {
  const totalFrames = Math.max(1, Math.round(durationSeconds * fps));
  const frameIntervalMs = 1000 / fps;
  const startedAt = Date.now();

  const cdp = await context.newCDPSession(page);

  try {
    await resetAnimationToStart(page, 'deterministic');

    for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
      if (signal?.aborted) throw new ExportCancelledError();

      const targetTimeMs = frameIndex * frameIntervalMs;
      await seekAnimationToTime(page, targetTimeMs, 'deterministic');

      if (signal?.aborted) throw new ExportCancelledError();

      let shot;
      try {
        shot = await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 95,
          optimizeForSpeed: true
        });
      } catch {
        await page.evaluate(() => new Promise((r) => setTimeout(r, 30)));
        shot = await cdp.send('Page.captureScreenshot', {
          format: 'jpeg',
          quality: 95,
          optimizeForSpeed: true
        });
      }
      await encoderStream.writeFrame(Buffer.from(shot.data, 'base64'));

      const framesProcessed = frameIndex + 1;
      const elapsedSec = (Date.now() - startedAt) / 1000;
      const avgPerFrame = elapsedSec / framesProcessed;
      const remainingFrames = totalFrames - framesProcessed;
      const estimatedRemainingSeconds =
        framesProcessed >= 3 ? Math.max(0, avgPerFrame * remainingFrames) : null;

      if (onProgress) {
        onProgress({
          framesProcessed,
          totalFrames,
          estimatedRemainingSeconds
        });
      }
    }
  } finally {
    await cdp.detach().catch(() => {});
  }

  return {
    totalFrames,
    fps,
    durationSeconds
  };
}

/**
 * Legacy PNG-to-disk capture retained for Phase 3 diagnostics/tests.
 */
export async function captureFrames({
  page,
  framesDir,
  fps,
  durationSeconds,
  captureMode = 'deterministic',
  signal,
  onProgress
}) {
  const totalFrames = Math.max(1, Math.round(durationSeconds * fps));
  const frameIntervalMs = 1000 / fps;
  const startedAt = Date.now();

  if (captureMode === 'deterministic') {
    await resetAnimationToStart(page, captureMode);
  }

  const realTimeStartPerf = performance.now();

  for (let frameIndex = 0; frameIndex < totalFrames; frameIndex++) {
    if (signal?.aborted) {
      throw new ExportCancelledError();
    }

    const targetTimeMs = frameIndex * frameIntervalMs;

    if (captureMode === 'deterministic') {
      await seekAnimationToTime(page, targetTimeMs, captureMode);
    } else {
      const elapsed = performance.now() - realTimeStartPerf;
      const waitMs = targetTimeMs - elapsed;
      if (waitMs > 1) {
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      }
    }

    if (signal?.aborted) {
      throw new ExportCancelledError();
    }

    const framePath = path.join(framesDir, formatFrameFilename(frameIndex));
    await page.screenshot({
      path: framePath,
      type: 'png',
      animations: 'allow'
    });

    const framesProcessed = frameIndex + 1;
    const elapsedSec = (Date.now() - startedAt) / 1000;
    const avgPerFrame = elapsedSec / framesProcessed;
    const remainingFrames = totalFrames - framesProcessed;
    const estimatedRemainingSeconds =
      framesProcessed >= 3 ? Math.max(0, avgPerFrame * remainingFrames) : null;

    if (onProgress) {
      onProgress({
        framesProcessed,
        totalFrames,
        estimatedRemainingSeconds
      });
    }
  }

  return {
    totalFrames,
    fps,
    durationSeconds
  };
}
