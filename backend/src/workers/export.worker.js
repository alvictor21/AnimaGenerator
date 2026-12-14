import { EXPORT_CONFIG } from '../config/export.config.js';
import { ensureBaseDirectories, getFileSize, getJobOutputPath } from '../utils/file-manager.js';
import { cleanupJobAll, cleanupJobTemp } from '../utils/cleanup.js';
import { launchIsolatedBrowser, createIsolatedRenderPage } from '../services/browser.service.js';
import {
  installDeterministicRuntime,
  loadHtmlAndWaitForAssets,
  detectAnimationDuration
} from '../services/rendering.service.js';
import {
  streamGpuScreencastToEncoder,
  streamDeterministicFramesToEncoder,
  ExportCancelledError
} from '../services/frame-capture.service.js';
import { createMp4PipeEncoder, inspectMp4Metadata } from '../services/video-encoder.service.js';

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
  let encoderStream = null;

  const updateJob = (patch) => {
    Object.assign(job, patch, { updatedAt: Date.now() });
  };

  try {
    if (signal.aborted) throw new ExportCancelledError();

    updateJob({
      status: 'rendering',
      stage: 'Launching GPU Chromium',
      progress: 4
    });

    await ensureBaseDirectories();
    const outputPath = getJobOutputPath(job.jobId);

    browser = await launchIsolatedBrowser();
    if (signal.aborted) throw new ExportCancelledError();

    let effectiveMode = job.config.captureMode;

    let isolated = await createIsolatedRenderPage(browser, {
      width: job.config.width,
      height: job.config.height,
      blockExternalNetwork: job.config.blockExternalNetwork
    });
    context = isolated.context;
    let page = isolated.page;

    page.on('crash', () => {
      if (!signal.aborted) {
        abortController.abort();
      }
      updateJob({
        status: 'failed',
        error: 'Chromium renderer tab crashed while processing HTML.'
      });
    });

    if (effectiveMode === 'deterministic') {
      await installDeterministicRuntime(page);
    }

    updateJob({
      stage: 'Loading HTML & assets',
      progress: 8
    });

    let loaded = await loadHtmlAndWaitForAssets(page, html);
    disposeRenderListeners = loaded.dispose;

    if (signal.aborted) throw new ExportCancelledError();

    // Frame-driven canvas animations expose renderFrame(t); GPU stream does not advance their timeline reliably.
    // Use deterministic capture so every output frame explicitly seeks to its timestamp.
    if (effectiveMode === 'gpu-stream' && (loaded.diagnostics.hasAnimationController || loaded.diagnostics.hasRenderFrame)) {
      effectiveMode = 'deterministic';
      disposeRenderListeners();
      disposeRenderListeners = null;
      await context.close();

      isolated = await createIsolatedRenderPage(browser, {
        width: job.config.width,
        height: job.config.height,
        blockExternalNetwork: job.config.blockExternalNetwork
      });
      context = isolated.context;
      page = isolated.page;
      await installDeterministicRuntime(page);
      loaded = await loadHtmlAndWaitForAssets(page, html);
      disposeRenderListeners = loaded.dispose;
    }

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

    if (loaded.pageErrors.length > 0) {
      const errNote = `Page script error: ${loaded.pageErrors[0]}`;
      warning = warning ? `${warning} (${errNote})` : errNote;
    }

    const totalFrames = Math.max(1, Math.round(effectiveDuration * job.config.fps));

    encoderStream = await createMp4PipeEncoder({
      outputPath,
      fps: job.config.fps,
      width: job.config.width,
      height: job.config.height,
      totalFrames,
      signal,
      onProgress: ({ encodedFrames, totalFrames: total, speed }) => {
        const speedSuffix = speed ? ` (${speed})` : '';
        updateJob({
          encodingStatus: `${encodedFrames} / ${total} frames [${encoderStream?.encoder || 'h264'}]${speedSuffix}`
        });
      }
    });

    const pipelineLabel =
      effectiveMode === 'gpu-stream'
        ? `GPU Stream -> ${encoderStream.encoder}`
        : `GPU Pipe -> ${encoderStream.encoder}`;

    updateJob({
      status: 'capturing',
      stage: `Streaming (${pipelineLabel})`,
      encodingStatus: `0 / ${totalFrames} frames [${encoderStream.encoder}]`,
      progress: 12,
      totalFrames,
      framesProcessed: 0,
      warning
    });

    const onCaptureProgress = ({ framesProcessed, totalFrames: total, estimatedRemainingSeconds }) => {
      const streamProgress = 12 + (framesProcessed / total) * 82; // 12% -> 94%
      updateJob({
        framesProcessed,
        totalFrames: total,
        progress: Math.min(94, Math.round(streamProgress)),
        estimatedRemainingSeconds
      });
    };

    if (effectiveMode === 'gpu-stream') {
      await streamGpuScreencastToEncoder({
        page,
        context,
        width: job.config.width,
        height: job.config.height,
        fps: job.config.fps,
        durationSeconds: effectiveDuration,
        encoderStream,
        signal,
        onProgress: onCaptureProgress
      });
    } else {
      await streamDeterministicFramesToEncoder({
        page,
        context,
        fps: job.config.fps,
        durationSeconds: effectiveDuration,
        encoderStream,
        signal,
        onProgress: onCaptureProgress
      });
    }

    updateJob({
      status: 'encoding',
      stage: `Finalizing MP4 (${encoderStream.encoder})`,
      progress: 96,
      estimatedRemainingSeconds: null
    });

    const encodeResult = await encoderStream.finish();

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

    const fileSize = await getFileSize(outputPath);
    const probed = await inspectMp4Metadata(outputPath);
    await cleanupJobTemp(job.jobId);

    updateJob({
      status: 'completed',
      stage: 'Completed',
      encodingStatus: `Done (${encodeResult.encoderLabel})`,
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
        encoder: encodeResult.encoder,
        isGpuAccelerated: encodeResult.isGpu,
        captureMode: effectiveMode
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
    if (encoderStream) {
      await encoderStream.finish().catch(() => {});
      encoderStream = null;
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
    await cleanupJobTemp(job.jobId);
  }
}
