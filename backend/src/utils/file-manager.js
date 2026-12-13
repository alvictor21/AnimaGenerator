import fs from 'node:fs/promises';
import path from 'node:path';
import { EXPORT_CONFIG } from '../config/export.config.js';

export async function ensureBaseDirectories() {
  await fs.mkdir(EXPORT_CONFIG.TEMP_DIR, { recursive: true });
  await fs.mkdir(EXPORT_CONFIG.EXPORTS_DIR, { recursive: true });
}

export function getJobTempDir(jobId) {
  assertSafeJobId(jobId);
  return path.join(EXPORT_CONFIG.TEMP_DIR, jobId);
}

export function getJobFramesDir(jobId) {
  return path.join(getJobTempDir(jobId), 'frames');
}

export function getJobOutputPath(jobId) {
  assertSafeJobId(jobId);
  return path.join(EXPORT_CONFIG.EXPORTS_DIR, `${jobId}.mp4`);
}

export async function createJobDirectories(jobId) {
  const tempDir = getJobTempDir(jobId);
  const framesDir = getJobFramesDir(jobId);
  await fs.mkdir(framesDir, { recursive: true });
  return { tempDir, framesDir, outputPath: getJobOutputPath(jobId) };
}

export function formatFrameFilename(frameIndex) {
  const padded = String(frameIndex + 1).padStart(6, '0');
  return `frame_${padded}.png`;
}

export async function getFileSize(filePath) {
  try {
    const stat = await fs.stat(filePath);
    return stat.size;
  } catch {
    return 0;
  }
}

export function assertSafeJobId(jobId) {
  if (typeof jobId !== 'string' || !/^[a-f0-9-]{36}$/i.test(jobId)) {
    throw new Error('Invalid job ID format.');
  }
}
