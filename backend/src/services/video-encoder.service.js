import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import ffmpegStatic from 'ffmpeg-static';

const execFileAsync = promisify(execFile);

let cachedFfmpeg = null;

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

  const inputPattern = path.join(framesDir, 'frame_%06d.png');

  const args = [
    '-y',
    '-framerate',
    String(fps),
    '-start_number',
    '1',
    '-i',
    inputPattern,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-preset',
    'medium',
    '-crf',
    '18',
    '-r',
    String(fps),
    '-vf',
    `scale=${width}:${height}:flags=lanczos`,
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
        ffmpegSource: ffmpeg.source
      });
    });
  });
}

export async function inspectMp4Metadata(filePath) {
  const ffmpeg = await resolveFfmpeg();
  if (!ffmpeg.available) return null;

  try {
    // `ffmpeg -i <file>` exits with 1 when no output is given, printing stream info to stderr
    await execFileAsync(ffmpeg.path, ['-i', filePath], { timeout: 5000, windowsHide: true });
    return null;
  } catch (err) {
    const output = (err?.stderr || '').toString();
    const videoMatch = output.match(/Video:\s*h264[^,]*,\s*([^,]+),\s*(\d+)x(\d+)[^,]*.*?(\d+(?:\.\d+)?)\s*fps/i);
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
