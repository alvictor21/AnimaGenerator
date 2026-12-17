import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKEND_ROOT = path.resolve(__dirname, '../..');

export const EXPORT_CONFIG = {
  PORT: Number(process.env.PORT) || 3001,
  FRONTEND_ORIGIN: process.env.FRONTEND_ORIGIN || 'http://localhost:5173',
  TEMP_DIR: path.join(BACKEND_ROOT, 'temp'),
  EXPORTS_DIR: path.join(BACKEND_ROOT, 'exports'),
  UPLOADS_DIR: path.join(BACKEND_ROOT, 'uploads'),
  MAX_HTML_BYTES: 5 * 1024 * 1024, // 5 MB
  MIN_DURATION_SECONDS: 0.5,
  MAX_DURATION_SECONDS: 120,
  DEFAULT_DURATION_SECONDS: 5,
  ALLOWED_RESOLUTIONS: [
    { label: '1280 × 720 (HD)', width: 1280, height: 720 },
    { label: '1920 × 1080 (Full HD)', width: 1920, height: 1080 },
    { label: '2560 × 1440 (2K)', width: 2560, height: 1440 },
    { label: '3840 × 2160 (4K)', width: 3840, height: 2160 }
  ],
  ALLOWED_FPS: [24, 30, 60],
  ALLOWED_IMAGE_FORMATS: ['png', 'jpg'],
  ALLOWED_CAPTURE_MODES: ['gpu-stream', 'deterministic', 'realtime'],
  DEFAULT_CAPTURE_MODE: 'gpu-stream',
  JOB_TTL_MS: 60 * 60 * 1000 // 1 hour retention for completed exports
};

export function validateExportPayload(body) {
  const errors = [];

  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const {
    html,
    width,
    height,
    fps,
    durationMode = 'auto',
    duration,
    filename = 'animation',
    captureMode = EXPORT_CONFIG.DEFAULT_CAPTURE_MODE,
    blockExternalNetwork = false
  } = body;

  if (typeof html !== 'string' || html.trim().length === 0) {
    errors.push('HTML source is required and cannot be empty.');
  } else if (Buffer.byteLength(html, 'utf8') > EXPORT_CONFIG.MAX_HTML_BYTES) {
    errors.push(`HTML source exceeds maximum size of ${EXPORT_CONFIG.MAX_HTML_BYTES / (1024 * 1024)} MB.`);
  }

  const parsedWidth = Number(width);
  const parsedHeight = Number(height);
  const resolutionMatch = EXPORT_CONFIG.ALLOWED_RESOLUTIONS.find(
    (res) => res.width === parsedWidth && res.height === parsedHeight
  );
  if (!resolutionMatch) {
    errors.push('Invalid resolution. Supported resolutions: 1280x720, 1920x1080, 2560x1440, 3840x2160.');
  }

  const parsedFps = Number(fps);
  if (!EXPORT_CONFIG.ALLOWED_FPS.includes(parsedFps)) {
    errors.push('Invalid frame rate. Supported FPS: 24, 30, 60.');
  }

  if (durationMode !== 'auto' && durationMode !== 'manual') {
    errors.push('Invalid durationMode. Must be "auto" or "manual".');
  }

  let parsedDuration = null;
  if (durationMode === 'manual') {
    parsedDuration = Number(duration);
    if (
      !Number.isFinite(parsedDuration) ||
      parsedDuration < EXPORT_CONFIG.MIN_DURATION_SECONDS ||
      parsedDuration > EXPORT_CONFIG.MAX_DURATION_SECONDS
    ) {
      errors.push(
        `Duration must be between ${EXPORT_CONFIG.MIN_DURATION_SECONDS} and ${EXPORT_CONFIG.MAX_DURATION_SECONDS} seconds.`
      );
    }
  } else if (duration !== undefined && duration !== null && duration !== '') {
    const fallbackDuration = Number(duration);
    if (
      Number.isFinite(fallbackDuration) &&
      fallbackDuration >= EXPORT_CONFIG.MIN_DURATION_SECONDS &&
      fallbackDuration <= EXPORT_CONFIG.MAX_DURATION_SECONDS
    ) {
      parsedDuration = fallbackDuration;
    }
  }

  if (!EXPORT_CONFIG.ALLOWED_CAPTURE_MODES.includes(captureMode)) {
    errors.push('Invalid captureMode. Must be "gpu-stream" or "deterministic".');
  }

  const normalizedCaptureMode = captureMode === 'realtime' ? 'gpu-stream' : captureMode;
  const sanitizedFilename = sanitizeFilename(filename);

  return {
    valid: errors.length === 0,
    errors,
    data: {
      html,
      width: parsedWidth,
      height: parsedHeight,
      fps: parsedFps,
      durationMode,
      duration: parsedDuration,
      filename: sanitizedFilename,
      captureMode: normalizedCaptureMode,
      blockExternalNetwork: Boolean(blockExternalNetwork)
    }
  };
}

export function sanitizeFilename(rawName, defaultName = 'animation') {
  if (typeof rawName !== 'string') return defaultName;
  const base = rawName
    .replace(/\.(mp4|png|jpe?g)$/i, '')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return base || defaultName;
}

export function validateImageExportPayload(body) {
  const errors = [];

  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Request body must be a JSON object.'] };
  }

  const {
    html,
    width = 1920,
    height = 1080,
    format = 'png',
    quality = 92,
    filename = 'image',
    blockExternalNetwork = false
  } = body;

  if (typeof html !== 'string' || html.trim().length === 0) {
    errors.push('HTML source is required and cannot be empty.');
  } else if (Buffer.byteLength(html, 'utf8') > EXPORT_CONFIG.MAX_HTML_BYTES) {
    errors.push(`HTML source exceeds maximum size of ${EXPORT_CONFIG.MAX_HTML_BYTES / (1024 * 1024)} MB.`);
  }

  const parsedWidth = Number(width);
  const parsedHeight = Number(height);
  const resolutionMatch = EXPORT_CONFIG.ALLOWED_RESOLUTIONS.find(
    (res) => res.width === parsedWidth && res.height === parsedHeight
  );
  if (!resolutionMatch) {
    errors.push('Invalid resolution. Supported resolutions: 1280x720, 1920x1080, 2560x1440, 3840x2160.');
  }

  const rawFormat = typeof format === 'string' ? format.trim().toLowerCase() : '';
  const normalizedFormat = rawFormat === 'jpeg' ? 'jpg' : rawFormat;
  if (!EXPORT_CONFIG.ALLOWED_IMAGE_FORMATS.includes(normalizedFormat)) {
    errors.push('Invalid image format. Supported formats: png, jpg.');
  }

  const parsedQuality = Number(quality);
  if (!Number.isFinite(parsedQuality) || parsedQuality < 1 || parsedQuality > 100) {
    errors.push('Invalid quality. Must be a number between 1 and 100.');
  }

  const sanitizedFilename = sanitizeFilename(filename, 'image');

  return {
    valid: errors.length === 0,
    errors,
    data: {
      html,
      width: parsedWidth,
      height: parsedHeight,
      format: normalizedFormat,
      quality: Math.round(parsedQuality),
      filename: sanitizedFilename,
      blockExternalNetwork: Boolean(blockExternalNetwork)
    }
  };
}
