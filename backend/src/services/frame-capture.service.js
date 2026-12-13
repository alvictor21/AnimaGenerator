import path from 'node:path';
import { formatFrameFilename } from '../utils/file-manager.js';
import { resetAnimationToStart, seekAnimationToTime } from './rendering.service.js';

export class ExportCancelledError extends Error {
  constructor() {
    super('Export job was cancelled.');
    this.name = 'ExportCancelledError';
  }
}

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
      // Best-effort real-time pacing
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
