import fs from 'node:fs/promises';
import path from 'node:path';
import { EXPORT_CONFIG } from '../config/export.config.js';

export async function ensureBaseDirectories() {
  await fs.mkdir(EXPORT_CONFIG.TEMP_DIR, { recursive: true });
  await fs.mkdir(EXPORT_CONFIG.EXPORTS_DIR, { recursive: true });
  await fs.mkdir(EXPORT_CONFIG.UPLOADS_DIR, { recursive: true });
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

export function getImageOutputPath(jobId, format = 'png') {
  assertSafeJobId(jobId);
  const ext = format === 'jpg' ? 'jpg' : 'png';
  return path.join(EXPORT_CONFIG.EXPORTS_DIR, `${jobId}.${ext}`);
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

export function sanitizeUploadFilename(rawName) {
  const basename = path.basename(typeof rawName === 'string' ? rawName.trim() : '');
  if (!basename) {
    return 'upload.html';
  }

  const extMatch = basename.match(/\.(html?)$/i);
  const ext = extMatch ? `.${extMatch[1].toLowerCase()}` : '.html';
  const nameWithoutExt = extMatch ? basename.slice(0, -extMatch[0].length) : basename;

  const safeBase = nameWithoutExt
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^\.+/, '')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);

  return `${safeBase || 'upload'}${ext}`;
}

export function getUploadFilePath(filename) {
  if (typeof filename !== 'string' || !filename.trim()) {
    throw new Error('Invalid upload filename.');
  }
  const cleanName = path.basename(filename.trim());
  if (
    cleanName !== filename.trim() ||
    cleanName.startsWith('.') ||
    !/^[a-zA-Z0-9._-]+\.(html?)$/i.test(cleanName)
  ) {
    throw new Error('Invalid upload filename.');
  }
  const resolved = path.resolve(EXPORT_CONFIG.UPLOADS_DIR, cleanName);
  const uploadsRoot = path.resolve(EXPORT_CONFIG.UPLOADS_DIR);
  if (path.dirname(resolved) !== uploadsRoot) {
    throw new Error('Invalid upload file path.');
  }
  return resolved;
}

export async function resolveUniqueUploadFilename(rawName) {
  const sanitized = sanitizeUploadFilename(rawName);
  const ext = path.extname(sanitized);
  const base = sanitized.slice(0, -ext.length);

  let candidate = sanitized;
  let counter = 2;

  while (true) {
    const candidatePath = getUploadFilePath(candidate);
    try {
      await fs.access(candidatePath);
      candidate = `${base}-${counter}${ext}`;
      counter += 1;
    } catch {
      return { filename: candidate, filePath: candidatePath };
    }
  }
}

const ASSET_MIME_TYPES = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.css': 'text/css; charset=utf-8'
};

export async function resolveLocalUploadAsset(rawAssetPath) {
  if (typeof rawAssetPath !== 'string') return null;

  let decoded;
  try {
    decoded = decodeURIComponent(rawAssetPath.split(/[?#]/)[0]);
  } catch {
    return null;
  }

  let normalized = decoded.replace(/\\/g, '/').replace(/^\/+/, '');
  normalized = normalized.replace(/^(?:\.\/)+/, '');
  if (normalized.startsWith('api/uploads/assets/')) {
    normalized = normalized.slice('api/uploads/assets/'.length);
  } else if (normalized.startsWith('uploads/')) {
    normalized = normalized.slice('uploads/'.length);
  }

  if (!normalized || normalized.includes('\0')) return null;

  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0 || segments.some((seg) => seg === '.' || seg === '..' || seg.startsWith('.'))) {
    return null;
  }

  const ext = path.extname(segments[segments.length - 1]).toLowerCase();
  const contentType = ASSET_MIME_TYPES[ext];
  if (!contentType) return null;

  const uploadsRoot = path.resolve(EXPORT_CONFIG.UPLOADS_DIR);
  const backendRoot = path.resolve(uploadsRoot, '..');
  const candidateRoots = ext === '.css' ? [uploadsRoot] : [uploadsRoot, backendRoot];

  for (const root of candidateRoots) {
    const resolved = path.resolve(root, ...segments);
    if (!resolved.startsWith(root + path.sep)) continue;

    try {
      const stat = await fs.stat(resolved);
      if (stat.isFile()) {
        return {
          filePath: resolved,
          contentType,
          size: stat.size
        };
      }
    } catch {
      // Try next candidate root
    }
  }

  return null;
}
