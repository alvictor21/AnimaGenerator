import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';

const execFileAsync = promisify(execFile);

let cachedFfmpeg = null;
let cachedEncoder = null;

async function testBinary(binPath) {
  try {
    await execFileAsync(binPath, ['-version'], { timeout: 5000, windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

export async function resolveFfmpeg() {
  if (cachedFfmpeg) return cachedFfmpeg;

  if (process.env.FFMPEG_PATH) {
    if (await testBinary(process.env.FFMPEG_PATH)) {
      cachedFfmpeg = { available: true, path: process.env.FFMPEG_PATH, source: 'env:FFMPEG_PATH' };
      return cachedFfmpeg;
    }
  }

  if (await testBinary('ffmpeg')) {
    cachedFfmpeg = { available: true, path: 'ffmpeg', source: 'system-path' };
    return cachedFfmpeg;
  }

  if (ffmpegStatic && (await testBinary(ffmpegStatic))) {
    cachedFfmpeg = { available: true, path: ffmpegStatic, source: 'ffmpeg-static' };
    return cachedFfmpeg;
  }

  return {
    available: false,
    path: null,
    source: null,
    error: 'Native FFmpeg executable not found. Install FFmpeg or set FFMPEG_PATH.'
  };
}

async function testEncoder(ffmpegPath, codecName) {
  try {
    await execFileAsync(
      ffmpegPath,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'color=c=black:s=256x256:d=0.1',
        '-c:v',
        codecName,
        '-pix_fmt',
        'yuv420p',
        '-f',
        'null',
        '-'
      ],
      { timeout: 6000, windowsHide: true }
    );
    return true;
  } catch {
    return false;
  }
}

export async function resolveBestEncoder() {
  if (cachedEncoder) return cachedEncoder;

  const ffmpeg = await resolveFfmpeg();
  if (!ffmpeg.available) {
    return { codec: 'libx264', isGpu: false, label: 'Unavailable' };
  }

  const candidates = [
    { codec: 'h264_nvenc', isGpu: true, label: 'NVIDIA NVENC (GPU)' },
    { codec: 'h264_qsv', isGpu: true, label: 'Intel Quick Sync (GPU)' },
    { codec: 'h264_amf', isGpu: true, label: 'AMD AMF (GPU)' },
    { codec: 'libx264', isGpu: false, label: 'libx264 (CPU)' }
  ];

  for (const candidate of candidates) {
    if (await testEncoder(ffmpeg.path, candidate.codec)) {
      cachedEncoder = candidate;
      return cachedEncoder;
    }
  }

  cachedEncoder = { codec: 'libx264', isGpu: false, label: 'libx264 (CPU)' };
  return cachedEncoder;
}

function getCodecArgs(codec) {
  switch (codec) {
    case 'h264_nvenc':
      return ['-c:v', 'h264_nvenc', '-preset', 'p4', '-rc', 'vbr', '-cq', '19', '-b:v', '0', '-pix_fmt', 'yuv420p'];
    case 'h264_qsv':
      return ['-c:v', 'h264_qsv', '-preset', 'medium', '-global_quality', '20', '-pix_fmt', 'yuv420p'];
    case 'h264_amf':
      return ['-c:v', 'h264_amf', '-quality', 'balanced', '-rc', 'cqp', '-qp_i', '19', '-qp_p', '19', '-pix_fmt', 'yuv420p'];
    default:
      return ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '18', '-pix_fmt', 'yuv420p'];
  }
}

export async function createMp4PipeEncoder({
  outputPath,
  fps,
  width,
  height,
  totalFrames,
  signal,
  onProgress
}) {
  const ffmpeg = await resolveFfmpeg();
  if (!ffmpeg.available) {
    throw new Error(ffmpeg.error);
  }

  if (signal?.aborted) {
    const err = new Error('Encoding cancelled.');
    err.name = 'ExportCancelledError';
    throw err;
  }

  const encoder = await resolveBestEncoder();

  const args = [
    '-y',
    '-f',
    'image2pipe',
    '-vcodec',
    'mjpeg',
    '-framerate',
    String(fps),
    '-i',
    'pipe:0',
    ...getCodecArgs(encoder.codec),
    '-r',
    String(fps),
    '-vf',
    `scale=${width}:${height}:flags=fast_bilinear`,
    '-movflags',
    '+faststart',
    '-progress',
    'pipe:1',
    '-nostats',
    outputPath
  ];

  const proc = spawn(ffmpeg.path, args, {
    windowsHide: true,
    stdio: ['pipe', 'pipe', 'pipe']
  });

  let stderrLog = '';
  let stdoutBuffer = '';
  let cancelled = false;
  let closed = false;
  let processError = null;

  const onAbort = () => {
    cancelled = true;
    try {
      proc.stdin.destroy();
    } catch {}
    proc.kill('SIGTERM');
    setTimeout(() => {
      if (!proc.killed) {
        proc.kill('SIGKILL');
      }
    }, 2000).unref();
  };

  if (signal) {
    signal.addEventListener('abort', onAbort, { once: true });
  }

  proc.stdin.on('error', (err) => {
    if (err.code !== 'EPIPE' && !cancelled) {
      processError = err;
    }
  });

  proc.stdout.on('data', (chunk) => {
    stdoutBuffer += chunk.toString('utf8');
    const lines = stdoutBuffer.split(/\r?\n/);
    stdoutBuffer = lines.pop() ?? '';

    let frameNum = null;
    let speed = null;

    for (const line of lines) {
      if (line.startsWith('frame=')) {
        frameNum = Number(line.slice(6).trim());
      } else if (line.startsWith('speed=')) {
        speed = line.slice(6).trim();
      }
    }

    if (onProgress && Number.isFinite(frameNum) && totalFrames > 0) {
      const ratio = Math.max(0, Math.min(1, frameNum / totalFrames));
      onProgress({
        encodedFrames: frameNum,
        totalFrames,
        ratio,
        speed
      });
    }
  });

  proc.stderr.on('data', (chunk) => {
    stderrLog += chunk.toString('utf8');
    if (stderrLog.length > 8000) {
      stderrLog = stderrLog.slice(-8000);
    }
  });

  const completionPromise = new Promise((resolve, reject) => {
    proc.on('error', (err) => {
      closed = true;
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(new Error(`Failed to launch FFmpeg: ${err.message}`));
    });

    proc.on('close', (code) => {
      closed = true;
      if (signal) signal.removeEventListener('abort', onAbort);

      if (cancelled) {
        const cancelErr = new Error('Encoding cancelled.');
        cancelErr.name = 'ExportCancelledError';
        reject(cancelErr);
        return;
      }

      if (processError) {
        reject(processError);
        return;
      }

      if (code !== 0) {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderrLog.trim().slice(-600)}`));
        return;
      }

      resolve({
        outputPath,
        ffmpegSource: ffmpeg.source,
        encoder: encoder.codec,
        encoderLabel: encoder.label,
        isGpu: encoder.isGpu
      });
    });
  });

  // Prevent UnhandledPromiseRejection if capture aborts before finish() is awaited
  completionPromise.catch(() => {});

  async function writeFrame(buffer) {
    if (cancelled || signal?.aborted) {
      const cancelErr = new Error('Encoding cancelled.');
      cancelErr.name = 'ExportCancelledError';
      throw cancelErr;
    }
    if (closed || !proc.stdin.writable) {
      throw new Error(`FFmpeg stdin closed unexpectedly: ${stderrLog.trim().slice(-400)}`);
    }

    const ok = proc.stdin.write(buffer);
    if (!ok) {
      await new Promise((resolve, reject) => {
        const onDrain = () => {
          cleanup();
          resolve();
        };
        const onClose = () => {
          cleanup();
          reject(new Error('FFmpeg pipe closed during drain.'));
        };
        const cleanup = () => {
          proc.stdin.off('drain', onDrain);
          proc.off('close', onClose);
        };
        proc.stdin.once('drain', onDrain);
        proc.once('close', onClose);
      });
    }
  }

  async function finish() {
    if (!closed && proc.stdin.writable) {
      proc.stdin.end();
    }
    return completionPromise;
  }

  return {
    encoder: encoder.codec,
    encoderLabel: encoder.label,
    isGpu: encoder.isGpu,
    writeFrame,
    finish
  };
}

export async function encodeFramesToMp4({
  framesDir,
  outputPath,
  fps,
  width,
  height,
  totalFrames,
  signal,
  onProgress
}) {
  const ffmpeg = await resolveFfmpeg();
  if (!ffmpeg.available) {
    throw new Error(ffmpeg.error);
  }

  if (signal?.aborted) {
    const err = new Error('Encoding cancelled.');
    err.name = 'ExportCancelledError';
    throw err;
  }

  const encoder = await resolveBestEncoder();
  const inputPattern = path.join(framesDir, 'frame_%06d.png');

  const args = [
    '-y',
    '-framerate',
    String(fps),
    '-start_number',
    '1',
    '-i',
    inputPattern,
    ...getCodecArgs(encoder.codec),
    '-r',
    String(fps),
    '-vf',
    `scale=${width}:${height}:flags=fast_bilinear`,
    '-movflags',
    '+faststart',
    '-progress',
    'pipe:1',
    '-nostats',
    outputPath
  ];

  return new Promise((resolve, reject) => {
    const proc = spawn(ffmpeg.path, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });

    let stderrLog = '';
    let stdoutBuffer = '';
    let cancelled = false;

    const onAbort = () => {
      cancelled = true;
      proc.kill('SIGTERM');
      setTimeout(() => {
        if (!proc.killed) {
          proc.kill('SIGKILL');
        }
      }, 2000).unref();
    };

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    proc.stdout.on('data', (chunk) => {
      stdoutBuffer += chunk.toString('utf8');
      const lines = stdoutBuffer.split(/\r?\n/);
      stdoutBuffer = lines.pop() ?? '';

      let frameNum = null;
      let speed = null;

      for (const line of lines) {
        if (line.startsWith('frame=')) {
          frameNum = Number(line.slice(6).trim());
        } else if (line.startsWith('speed=')) {
          speed = line.slice(6).trim();
        }
      }

      if (onProgress && Number.isFinite(frameNum) && totalFrames > 0) {
        const ratio = Math.max(0, Math.min(1, frameNum / totalFrames));
        onProgress({
          encodedFrames: frameNum,
          totalFrames,
          ratio,
          speed
        });
      }
    });

    proc.stderr.on('data', (chunk) => {
      stderrLog += chunk.toString('utf8');
      if (stderrLog.length > 8000) {
        stderrLog = stderrLog.slice(-8000);
      }
    });

    proc.on('error', (err) => {
      if (signal) signal.removeEventListener('abort', onAbort);
      reject(new Error(`Failed to launch FFmpeg: ${err.message}`));
    });

    proc.on('close', (code) => {
      if (signal) signal.removeEventListener('abort', onAbort);

      if (cancelled) {
        const cancelErr = new Error('Encoding cancelled.');
        cancelErr.name = 'ExportCancelledError';
        reject(cancelErr);
        return;
      }

      if (code !== 0) {
        reject(new Error(`FFmpeg exited with code ${code}: ${stderrLog.trim().slice(-600)}`));
        return;
      }

      resolve({
        outputPath,
        ffmpegSource: ffmpeg.source,
        encoder: encoder.codec,
        encoderLabel: encoder.label,
        isGpu: encoder.isGpu
      });
    });
  });
}

export async function inspectMp4Metadata(filePath) {
  const ffmpeg = await resolveFfmpeg();
  if (!ffmpeg.available) return null;

  try {
    await execFileAsync(ffmpeg.path, ['-i', filePath], { timeout: 5000, windowsHide: true });
    return null;
  } catch (err) {
    const output = (err?.stderr || '').toString();
    const videoMatch = output.match(
      /Video:\s*h264[^,]*,\s*([a-z0-9_]+(?:\([^)]*\))?),\s*(\d+)x(\d+).*?(\d+(?:\.\d+)?)\s*fps/i
    );
    const durationMatch = output.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);

    let durationSeconds = null;
    if (durationMatch) {
      durationSeconds =
        Number(durationMatch[1]) * 3600 +
        Number(durationMatch[2]) * 60 +
        Number(durationMatch[3]);
    }

    return {
      codec: videoMatch ? 'h264' : null,
      pixelFormat: videoMatch ? videoMatch[1].trim() : null,
      width: videoMatch ? Number(videoMatch[2]) : null,
      height: videoMatch ? Number(videoMatch[3]) : null,
      fps: videoMatch ? Number(videoMatch[4]) : null,
      durationSeconds
    };
  }
}
