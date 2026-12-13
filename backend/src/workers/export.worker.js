import { EXPORT_CONFIG } from '../config/export.config.js';
import { createJobDirectories, getFileSize } from '../utils/file-manager.js';
import { cleanupJobAll, cleanupJobTemp } from '../utils/cleanup.js';
import { launchIsolatedBrowser, createIsolatedRenderPage } from '../services/browser.service.js';
import {
  installDeterministicRuntime,
  loadHtmlAndWaitForAssets,
  detectAnimationDuration
} from '../services/rendering.service.js';
import { captureFrames, ExportCancelledError } from '../services/frame-capture.service.js';
import { encodeFramesToMp4, inspectMp4Metadata } from '../services/video-encoder.service.js';

const MAX_CONCURRENT_JOBS = 2;
const jobQueue = [];
let activeCount = 0;

export function enqueueExportJob(job, html, abortController) {
  jobQueue.push({ job, html, abortController });
  processQueue();
}

function processQueue() {
  while (activeCount < MAX_CONCURRENT_JOBS && jobQueue.length > 0) {
    const next = jobQueue.shift();
    if (!next) continue;
    if (next.abortController.signal.aborted || next.job.status === 'cancelled') {
      continue;
    }
    activeCount++;
    runExportJob(next.job, next.html, next.abortController)
      .catch((err) => {
        console.error(`[worker] Unhandled failure for job ${next.job.jobId}:`, err);
      })
      .finally(() => {
        activeCount--;
        processQueue();
      });
  }
}

async function runExportJob(job, html, abortController) {
  const { signal } = abortController;
  let browser = null;
  let context = null;
  let disposeRenderListeners = null;

  const updateJob = (patch) => {
    Object.assign(job, patch, { updatedAt: Date.now() });
  };

  try {
    if (signal.aborted) throw new ExportCancelledError();

    updateJob({
      status: 'rendering',
      stage: 'Preparing isolated environment',
      progress: 2
    });

    const { framesDir, outputPath } = await createJobDirectories(job.jobId);

    updateJob({
      stage: 'Launching Chromium',
      progress: 5
    });

    browser = await launchIsolatedBrowser();
    if (signal.aborted) throw new ExportCancelledError();

    const isolated = await createIsolatedRenderPage(browser, {
      width: job.config.width,
      height: job.config.height,
      blockExternalNetwork: job.config.blockExternalNetwork
    });
    context = isolated.context;
    const page = isolated.page;

    page.on('crash', () => {
      if (!signal.aborted) {
        abortController.abort();
      }
      updateJob({
        status: 'failed',
        error: 'Chromium renderer tab crashed while processing HTML.'
      });
    });

    if (job.config.captureMode === 'deterministic') {
      await installDeterministicRuntime(page);
    }

    updateJob({
      stage: 'Loading HTML & assets',
      progress: 8
    });

    const loaded = await loadHtmlAndWaitForAssets(page, html);
    disposeRenderListeners = loaded.dispose;

    if (signal.aborted) throw new ExportCancelledError();

    let effectiveDuration = job.config.duration;
    let durationSource = 'manual';
    let warning = null;

    if (job.config.durationMode === 'auto') {
      const fallback = job.config.duration || EXPORT_CONFIG.DEFAULT_DURATION_SECONDS;
      const detected = await detectAnimationDuration(page, fallback);
      effectiveDuration = detected.duration;
      durationSource = detected.source;
      warning = detected.warning;
    }

    if (job.config.captureMode === 'realtime') {
      const rtNote = 'Real-time fallback mode: frame timing depends on system rendering speed.';
      warning = warning ? `${warning} ${rtNote}` : rtNote;
    }

    if (loaded.pageErrors.length > 0) {
      const errNote = `Page script error: ${loaded.pageErrors[0]}`;
      warning = warning ? `${warning} (${errNote})` : errNote;
    }

    const totalFrames = Math.max(1, Math.round(effectiveDuration * job.config.fps));

    updateJob({
      status: 'capturing',
      stage: 'Capturing frames',
      progress: 10,
      totalFrames,
      framesProcessed: 0,
      warning
    });

    await captureFrames({
      page,
      framesDir,
      fps: job.config.fps,
      durationSeconds: effectiveDuration,
      captureMode: job.config.captureMode,
      signal,
      onProgress: ({ framesProcessed, totalFrames: total, estimatedRemainingSeconds }) => {
        const captureProgress = 10 + (framesProcessed / total) * 70; // 10% -> 80%
        updateJob({
          framesProcessed,
          totalFrames: total,
          progress: Math.min(80, Math.round(captureProgress)),
          estimatedRemainingSeconds
        });
      }
    });

    // Release browser resources before encoding so FFmpeg has full CPU/RAM
    if (disposeRenderListeners) {
      disposeRenderListeners();
      disposeRenderListeners = null;
    }
    if (context) {
      await context.close();
      context = null;
    }
    if (browser) {
      await browser.close();
      browser = null;
    }

    if (signal.aborted) throw new ExportCancelledError();

    updateJob({
      status: 'encoding',
      stage: 'Encoding MP4 (H.264)',
      encodingStatus: `0 / ${totalFrames} frames`,
      progress: 82,
      estimatedRemainingSeconds: null
    });

    await encodeFramesToMp4({
      framesDir,
      outputPath,
      fps: job.config.fps,
      width: job.config.width,
      height: job.config.height,
      totalFrames,
      signal,
      onProgress: ({ encodedFrames, totalFrames: total, ratio, speed }) => {
        const encodeProgress = 82 + ratio * 16; // 82% -> 98%
        const speedSuffix = speed ? ` (${speed})` : '';
        updateJob({
          progress: Math.min(98, Math.round(encodeProgress)),
          encodingStatus: `${encodedFrames} / ${total} frames${speedSuffix}`
        });
      }
    });

    const fileSize = await getFileSize(outputPath);
    const probed = await inspectMp4Metadata(outputPath);
    await cleanupJobTemp(job.jobId);

    updateJob({
      status: 'completed',
      stage: 'Completed',
      encodingStatus: 'Done',
      progress: 100,
      estimatedRemainingSeconds: 0,
      metadata: {
        width: probed?.width || job.config.width,
        height: probed?.height || job.config.height,
        fps: probed?.fps || job.config.fps,
        duration: probed?.durationSeconds || effectiveDuration,
        durationSource,
        fileSize,
        codec: probed?.codec || 'h264',
        captureMode: job.config.captureMode
      }
    });
  } catch (err) {
    if (disposeRenderListeners) {
      try {
        disposeRenderListeners();
      } catch {}
    }
    if (context) {
      await context.close().catch(() => {});
      context = null;
    }
    if (browser) {
      await browser.close().catch(() => {});
      browser = null;
    }

    if (err instanceof ExportCancelledError || err?.name === 'ExportCancelledError' || signal.aborted) {
      await cleanupJobAll(job.jobId);
      updateJob({
        status: 'cancelled',
        stage: 'Cancelled',
        encodingStatus: null,
        estimatedRemainingSeconds: null
      });
    } else {
      await cleanupJobAll(job.jobId);
      updateJob({
        status: 'failed',
        stage: 'Failed',
        error: err?.message || 'Export failed unexpectedly.',
        estimatedRemainingSeconds: null
      });
    }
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
    // Always remove temporary PNG frames directory
    await cleanupJobTemp(job.jobId);
  }
}
