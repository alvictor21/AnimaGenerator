import fs from 'node:fs/promises';
import path from 'node:path';
import { EXPORT_CONFIG } from '../config/export.config.js';
import { getJobTempDir, getJobOutputPath, getImageOutputPath } from './file-manager.js';

export async function cleanupJobTemp(jobId) {
  try {
    const tempDir = getJobTempDir(jobId);
    await fs.rm(tempDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  } catch (err) {
    console.error(`[cleanup] Failed to remove temp dir for job ${jobId}:`, err.message);
  }
}

export async function cleanupJobExport(jobId) {
  try {
    const outputPath = getJobOutputPath(jobId);
    await fs.rm(outputPath, { force: true });
  } catch (err) {
    console.error(`[cleanup] Failed to remove export file for job ${jobId}:`, err.message);
  }
}

export async function cleanupImageExport(imageId, format = 'png') {
  try {
    const outputPath = getImageOutputPath(imageId, format);
    await fs.rm(outputPath, { force: true });
  } catch (err) {
    console.error(`[cleanup] Failed to remove image export file ${imageId}:`, err.message);
  }
}

export async function cleanupJobAll(jobId) {
  await Promise.all([cleanupJobTemp(jobId), cleanupJobExport(jobId)]);
}

export async function cleanupStaleArtifacts(maxAgeMs = EXPORT_CONFIG.JOB_TTL_MS) {
  const now = Date.now();

  for (const dir of [EXPORT_CONFIG.TEMP_DIR, EXPORT_CONFIG.EXPORTS_DIR]) {
    try {
      const entries = await fs.readdir(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.name === '.gitkeep') continue;
        const fullPath = path.join(dir, entry.name);
        const stats = await fs.stat(fullPath);
        if (now - stats.mtimeMs > maxAgeMs) {
          await fs.rm(fullPath, { recursive: true, force: true });
        }
      }
    } catch (err) {
      console.error(`[cleanup] Failed scanning ${dir}:`, err.message);
    }
  }
}
