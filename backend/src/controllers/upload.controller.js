import fs from 'node:fs/promises';
import path from 'node:path';
import { EXPORT_CONFIG } from '../config/export.config.js';
import {
  getUploadFilePath,
  resolveLocalUploadAsset,
  resolveUniqueUploadFilename
} from '../utils/file-manager.js';

export async function createUpload(req, res) {
  const { filename, html } = req.body || {};

  if (typeof html !== 'string' || html.trim().length === 0) {
    return res.status(400).json({
      error: 'HTML content is required and cannot be empty.'
    });
  }

  const byteLength = Buffer.byteLength(html, 'utf8');
  if (byteLength > EXPORT_CONFIG.MAX_HTML_BYTES) {
    return res.status(413).json({
      error: `HTML file exceeds maximum size of ${EXPORT_CONFIG.MAX_HTML_BYTES / (1024 * 1024)} MB.`
    });
  }

  if (filename !== undefined && filename !== null && typeof filename !== 'string') {
    return res.status(400).json({ error: 'Filename must be a string.' });
  }

  const rawName = (filename || 'upload.html').trim();
  const ext = path.extname(rawName).toLowerCase();
  if (ext && ext !== '.html' && ext !== '.htm') {
    return res.status(400).json({
      error: 'Only .html or .htm files are allowed.'
    });
  }

  const { filename: savedFilename, filePath } = await resolveUniqueUploadFilename(rawName);
  await fs.writeFile(filePath, html, 'utf8');
  const stats = await fs.stat(filePath);

  return res.status(201).json({
    filename: savedFilename,
    originalName: path.basename(rawName) || savedFilename,
    size: stats.size,
    uploadedAt: stats.mtime.toISOString(),
    html
  });
}

export async function listUploads(req, res) {
  await fs.mkdir(EXPORT_CONFIG.UPLOADS_DIR, { recursive: true });
  const entries = await fs.readdir(EXPORT_CONFIG.UPLOADS_DIR, { withFileTypes: true });

  const files = [];
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    if (entry.name.startsWith('.')) continue;
    if (!/\.(html?)$/i.test(entry.name)) continue;

    const fullPath = path.join(EXPORT_CONFIG.UPLOADS_DIR, entry.name);
    const stats = await fs.stat(fullPath);
    files.push({
      filename: entry.name,
      size: stats.size,
      uploadedAt: stats.mtime.toISOString(),
      mtimeMs: stats.mtimeMs
    });
  }

  files.sort((a, b) => b.mtimeMs - a.mtimeMs);

  return res.json({
    files: files.map(({ mtimeMs, ...rest }) => rest)
  });
}

export async function getUpload(req, res) {
  let filePath;
  try {
    filePath = getUploadFilePath(req.params.filename);
  } catch {
    return res.status(400).json({ error: 'Invalid upload filename.' });
  }

  try {
    const [html, stats] = await Promise.all([
      fs.readFile(filePath, 'utf8'),
      fs.stat(filePath)
    ]);

    return res.json({
      filename: path.basename(filePath),
      size: stats.size,
      uploadedAt: stats.mtime.toISOString(),
      html
    });
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return res.status(404).json({ error: 'Uploaded HTML file not found.' });
    }
    throw err;
  }
}

export async function deleteUpload(req, res) {
  let filePath;
  try {
    filePath = getUploadFilePath(req.params.filename);
  } catch {
    return res.status(400).json({ error: 'Invalid upload filename.' });
  }

  try {
    await fs.access(filePath);
    await fs.rm(filePath, { force: true });
    return res.json({
      filename: path.basename(filePath),
      deleted: true
    });
  } catch (err) {
    if (err?.code === 'ENOENT') {
      return res.status(404).json({ error: 'Uploaded HTML file not found.' });
    }
    throw err;
  }
}

export async function serveUploadAsset(req, res) {
  const assetPath = req.params[0] || '';
  const asset = await resolveLocalUploadAsset(assetPath);
  if (!asset) {
    return res.status(404).json({ error: 'Uploaded asset not found.' });
  }

  res.setHeader('Content-Type', asset.contentType);
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Cache-Control', 'no-cache');
  return res.sendFile(asset.filePath);
}
