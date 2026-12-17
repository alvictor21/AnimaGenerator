import fs from 'node:fs/promises';
import { v4 as uuidv4 } from 'uuid';
import {
  EXPORT_CONFIG,
  validateExportPayload,
  validateImageExportPayload
} from '../config/export.config.js';
import {
  assertSafeJobId,
  getImageOutputPath,
  getJobOutputPath
} from '../utils/file-manager.js';
import { cleanupImageExport, cleanupJobAll } from '../utils/cleanup.js';
import { checkPlaywrightReady } from '../services/browser.service.js';
import { resolveBestEncoder, resolveFfmpeg } from '../services/video-encoder.service.js';
import { renderHtmlToImage } from '../services/image-export.service.js';
import { enqueueExportJob } from '../workers/export.worker.js';

const jobs = new Map();
const imageJobs = new Map();
const abortControllers = new Map();

function pruneExpiredJobs() {
  const now = Date.now();
  for (const [id, job] of jobs.entries()) {
    if (['completed', 'failed', 'cancelled'].includes(job.status)) {
      if (now - job.updatedAt > EXPORT_CONFIG.JOB_TTL_MS) {
        jobs.delete(id);
        abortControllers.delete(id);
        cleanupJobAll(id).catch(() => {});
      }
    }
  }
  for (const [id, imgJob] of imageJobs.entries()) {
    if (now - imgJob.updatedAt > EXPORT_CONFIG.JOB_TTL_MS) {
      imageJobs.delete(id);
      cleanupImageExport(id, imgJob.config?.format).catch(() => {});
    }
  }
}

export function getJobStore() {
  return jobs;
}

export async function getHealth(req, res) {
  const [playwrightReady, ffmpeg, encoder] = await Promise.all([
    checkPlaywrightReady(),
    resolveFfmpeg(),
    resolveBestEncoder()
  ]);

  res.json({
    status: 'ok',
    service: 'html-animation-studio-backend',
    phase: 6,
    capabilities: {
      playwrightReady,
      ffmpegReady: ffmpeg.available,
      ffmpegSource: ffmpeg.source || null,
      encoder: encoder.codec,
      encoderLabel: encoder.label,
      gpuAccelerated: encoder.isGpu
    },
    limits: {
      maxHtmlBytes: EXPORT_CONFIG.MAX_HTML_BYTES,
      minDurationSeconds: EXPORT_CONFIG.MIN_DURATION_SECONDS,
      maxDurationSeconds: EXPORT_CONFIG.MAX_DURATION_SECONDS,
      resolutions: EXPORT_CONFIG.ALLOWED_RESOLUTIONS,
      fpsOptions: EXPORT_CONFIG.ALLOWED_FPS
    },
    timestamp: new Date().toISOString()
  });
}

export async function startExport(req, res) {
  pruneExpiredJobs();

  const validation = validateExportPayload(req.body);
  if (!validation.valid) {
    return res.status(400).json({
      error: 'Validation failed',
      details: validation.errors
    });
  }

  const ffmpeg = await resolveFfmpeg();
  if (!ffmpeg.available) {
    return res.status(503).json({
      error: ffmpeg.error || 'FFmpeg is not available on this server.'
    });
  }

  const jobId = uuidv4();
  const { html, ...config } = validation.data;

  const job = {
    jobId,
    status: 'queued',
    stage: 'Queued for rendering',
    progress: 0,
    framesProcessed: 0,
    totalFrames: config.duration ? Math.max(1, Math.round(config.duration * config.fps)) : 0,
    encodingStatus: null,
    estimatedRemainingSeconds: null,
    warning: null,
    error: null,
    metadata: null,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    config
  };

  const abortController = new AbortController();
  jobs.set(jobId, job);
  abortControllers.set(jobId, abortController);

  enqueueExportJob(job, html, abortController);

  return res.status(202).json(job);
}

export async function getExportStatus(req, res) {
  const { jobId } = req.params;
  try {
    assertSafeJobId(jobId);
  } catch {
    return res.status(400).json({ error: 'Invalid job ID.' });
  }

  const job = jobs.get(jobId);
  if (!job) {
    return res.status(404).json({ error: 'Export job not found.' });
  }

  return res.json(job);
}

export async function downloadExport(req, res) {
  const { jobId } = req.params;
  try {
    assertSafeJobId(jobId);
  } catch {
    return res.status(400).json({ error: 'Invalid job ID.' });
  }

  const job = jobs.get(jobId);
  if (!job) {
    return res.status(404).json({ error: 'Export job not found.' });
  }
  if (job.status !== 'completed') {
    return res.status(409).json({ error: `Export is not ready (status: ${job.status}).` });
  }

  const outputPath = getJobOutputPath(jobId);
  try {
    await fs.access(outputPath);
  } catch {
    return res.status(404).json({ error: 'Exported MP4 file is missing or expired.' });
  }

  const safeFilename = `${job.config?.filename || 'animation'}.mp4`;
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';

  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeFilename}"`);
  return res.sendFile(outputPath);
}

export async function cancelExport(req, res) {
  const { jobId } = req.params;
  try {
    assertSafeJobId(jobId);
  } catch {
    return res.status(400).json({ error: 'Invalid job ID.' });
  }

  const job = jobs.get(jobId);
  if (!job) {
    return res.status(404).json({ error: 'Export job not found.' });
  }

  if (['completed', 'failed', 'cancelled'].includes(job.status)) {
    return res.json(job);
  }

  const controller = abortControllers.get(jobId);
  if (controller) {
    controller.abort();
  }

  if (job.status === 'queued') {
    job.status = 'cancelled';
    job.stage = 'Cancelled';
    job.updatedAt = Date.now();
    await cleanupJobAll(jobId);
  } else {
    job.stage = 'Cancelling...';
    job.updatedAt = Date.now();
  }

  return res.json(job);
}

export async function exportImage(req, res) {
  pruneExpiredJobs();

  const validation = validateImageExportPayload(req.body);
  if (!validation.valid) {
    return res.status(400).json({
      error: 'Validation failed',
      details: validation.errors
    });
  }

  const playwrightReady = await checkPlaywrightReady();
  if (!playwrightReady) {
    return res.status(503).json({
      error: 'Playwright Chromium is not available on this server.'
    });
  }

  const imageId = uuidv4();
  const { html, ...config } = validation.data;
  const outputPath = getImageOutputPath(imageId, config.format);

  try {
    const result = await renderHtmlToImage({
      html,
      width: config.width,
      height: config.height,
      format: config.format,
      quality: config.quality,
      blockExternalNetwork: config.blockExternalNetwork,
      outputPath
    });

    const record = {
      imageId,
      status: 'completed',
      warning: result.warning,
      metadata: {
        width: result.width,
        height: result.height,
        format: result.format,
        fileSize: result.fileSize
      },
      config,
      createdAt: Date.now(),
      updatedAt: Date.now()
    };

    imageJobs.set(imageId, record);
    return res.status(200).json(record);
  } catch (err) {
    await cleanupImageExport(imageId, config.format).catch(() => {});
    return res.status(500).json({
      error: err?.message || 'Failed to render HTML to image.'
    });
  }
}

export async function downloadImageExport(req, res) {
  const { imageId } = req.params;
  try {
    assertSafeJobId(imageId);
  } catch {
    return res.status(400).json({ error: 'Invalid image export ID.' });
  }

  const imgJob = imageJobs.get(imageId);
  if (!imgJob) {
    return res.status(404).json({ error: 'Image export not found or expired.' });
  }

  const format = imgJob.config?.format === 'jpg' ? 'jpg' : 'png';
  const outputPath = getImageOutputPath(imageId, format);
  try {
    await fs.access(outputPath);
  } catch {
    return res.status(404).json({ error: 'Exported image file is missing or expired.' });
  }

  const safeFilename = `${imgJob.config?.filename || 'image'}.${format}`;
  const disposition = req.query.download === '1' ? 'attachment' : 'inline';

  res.setHeader('Content-Type', format === 'jpg' ? 'image/jpeg' : 'image/png');
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeFilename}"`);
  return res.sendFile(outputPath);
}
