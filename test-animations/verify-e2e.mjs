import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { inspectMp4Metadata } from '../backend/src/services/video-encoder.service.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.STUDIO_URL || 'http://localhost:5173/api';

async function pollUntilDone(jobId, timeoutMs = 90000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const res = await fetch(`${BASE_URL}/export/${jobId}/status`);
    if (!res.ok) throw new Error(`Status check failed: HTTP ${res.status}`);
    const job = await res.json();
    if (['completed', 'failed', 'cancelled'].includes(job.status)) {
      return job;
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for job ${jobId}`);
}

async function exportAndVerify({ file, width, height, fps, durationMode, duration, filename, captureMode = 'gpu-stream' }) {
  const startedAt = Date.now();
  const html = await fs.readFile(path.join(__dirname, file), 'utf8');
  const createRes = await fetch(`${BASE_URL}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      html,
      width,
      height,
      fps,
      durationMode,
      duration,
      filename,
      captureMode
    })
  });

  if (createRes.status !== 202) {
    const errBody = await createRes.text();
    throw new Error(`Expected 202 for ${file}, got ${createRes.status}: ${errBody}`);
  }

  const created = await createRes.json();
  const finalJob = await pollUntilDone(created.jobId);
  if (finalJob.status !== 'completed') {
    throw new Error(`Job failed for ${file}: ${JSON.stringify(finalJob)}`);
  }

  // Test inline streaming & attachment download
  const dlRes = await fetch(`${BASE_URL}/export/${created.jobId}/download?download=1`);
  if (!dlRes.ok) throw new Error(`Download failed: HTTP ${dlRes.status}`);
  const disp = dlRes.headers.get('content-disposition');
  const buf = Buffer.from(await dlRes.arrayBuffer());

  // Test Range header (for <video> seeking)
  const rangeRes = await fetch(`${BASE_URL}/export/${created.jobId}/download`, {
    headers: { Range: 'bytes=0-1023' }
  });
  if (rangeRes.status !== 206) {
    throw new Error(`Expected 206 Partial Content for Range request, got ${rangeRes.status}`);
  }

  const tmpMp4 = path.join(__dirname, `.e2e-${created.jobId}.mp4`);
  await fs.writeFile(tmpMp4, buf);
  const probed = await inspectMp4Metadata(tmpMp4);
  await fs.rm(tmpMp4, { force: true });

  console.log(`[E2E PASS] ${file} (${captureMode}):`, {
    jobId: created.jobId,
    elapsedMs: Date.now() - startedAt,
    encoder: finalJob.metadata?.encoder,
    gpu: finalJob.metadata?.isGpuAccelerated,
    disposition: disp,
    bytes: buf.length,
    probed
  });

  if (probed.width !== width || probed.height !== height || probed.fps !== fps || probed.codec !== 'h264') {
    throw new Error(`Probed MP4 mismatch for ${file}: ${JSON.stringify(probed)}`);
  }

  return finalJob;
}

async function run() {
  // 1. Health check
  const healthRes = await fetch(`${BASE_URL}/health`);
  const health = await healthRes.json();
  console.log('[E2E] Health:', health.capabilities);
  if (!health.capabilities.playwrightReady || !health.capabilities.ffmpegReady) {
    throw new Error('Backend capabilities not ready');
  }

  // 2. CSS-only auto-detect (4s) @ 1280x720 30fps
  await exportAndVerify({
    file: '01-css-only-scene.html',
    width: 1280,
    height: 720,
    fps: 30,
    durationMode: 'auto',
    duration: 5,
    filename: 'css-scene'
  });

  // 3. Canvas rAF particles (2s) @ 1920x1080 24fps
  await exportAndVerify({
    file: '02-raf-canvas-particles.html',
    width: 1920,
    height: 1080,
    fps: 24,
    durationMode: 'manual',
    duration: 2,
    filename: 'particles'
  });

  // 4. Base64 + gradient (auto 3s) @ 1280x720 30fps
  await exportAndVerify({
    file: '03-gradient-and-base64.html',
    width: 1280,
    height: 720,
    fps: 30,
    durationMode: 'auto',
    duration: 5,
    filename: 'base64-scene'
  });

  // 5. External fonts (auto 3s) @ 1280x720 30fps
  await exportAndVerify({
    file: '04-external-fonts.html',
    width: 1280,
    height: 720,
    fps: 30,
    durationMode: 'auto',
    duration: 5,
    filename: 'fonts-scene'
  });

  // 6. animationController contract (auto 3s) @ 1280x720 60fps
  await exportAndVerify({
    file: '05-animation-controller.html',
    width: 1280,
    height: 720,
    fps: 60,
    durationMode: 'auto',
    duration: 5,
    filename: 'controller-60fps'
  });

  // 7. 4K resolution test (1s @ 24fps) with deterministic GPU pipe
  await exportAndVerify({
    file: '01-css-only-scene.html',
    width: 3840,
    height: 2160,
    fps: 24,
    durationMode: 'manual',
    duration: 1,
    filename: 'uhd-4k',
    captureMode: 'deterministic'
  });

  // 8. Cancellation via API
  const html = await fs.readFile(path.join(__dirname, '02-raf-canvas-particles.html'), 'utf8');
  const cancelCreate = await fetch(`${BASE_URL}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      html,
      width: 1920,
      height: 1080,
      fps: 60,
      durationMode: 'manual',
      duration: 10,
      filename: 'cancel-me'
    })
  });
  const cancelCreated = await cancelCreate.json();
  await new Promise((r) => setTimeout(r, 700));
  const delRes = await fetch(`${BASE_URL}/export/${cancelCreated.jobId}`, { method: 'DELETE' });
  if (!delRes.ok) throw new Error(`Cancel request failed: ${delRes.status}`);
  const afterCancel = await pollUntilDone(cancelCreated.jobId);
  if (afterCancel.status !== 'cancelled') {
    throw new Error(`Expected cancelled status, got ${afterCancel.status}`);
  }
  console.log('[E2E PASS] Cancellation via DELETE /api/export/:jobId');

  // 9. Verify backend/temp has no leftover job folders
  const tempEntries = (await fs.readdir(path.join(__dirname, '../backend/temp'))).filter(
    (name) => name !== '.gitkeep'
  );
  if (tempEntries.length > 0) {
    throw new Error(`Temp directory not clean: ${tempEntries.join(', ')}`);
  }
  console.log('[E2E PASS] Temp directory clean');
  console.log('ALL E2E TESTS PASSED');
}

run().catch((err) => {
  console.error('E2E FAILED:', err);
  process.exit(1);
});
