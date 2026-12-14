# HTML Animation Studio

Convert standalone HTML, CSS, and JavaScript animations into high-quality MP4 (H.264) videos locally using React, Node.js/Express, Playwright (Chromium), and native FFmpeg.

## Features

- **Monaco HTML Editor**: Paste complete standalone HTML documents (`<style>`, `<script>`, Base64 assets, SVG, Canvas, external fonts).
- **Isolated Live Preview**: Sandboxed `<iframe>` (`sandbox="allow-scripts"`) that preserves target aspect ratio and scales cleanly to fit the workspace.
- **GPU Live Stream (Default)**: Uses GPU-accelerated Chromium (`--headless=new`, ANGLE/D3D11) and CDP `Page.startScreencast` piped directly into FFmpeg `stdin` (`image2pipe`) — no per-frame disk PNG screenshots.
- **GPU Deterministic Pipe**: Virtualizes `performance.now()`, `Date.now()`, `requestAnimationFrame`, `setTimeout`, `setInterval`, and CSS/Web Animations (`document.getAnimations()`), piping frames directly to FFmpeg without temporary disk PNGs (also auto-selected when `window.animationController` is present).
- **Optional `window.animationController` Contract**: Supports explicit `duration`, `reset()`, and `seek(timeInSeconds)` hooks when provided.
- **Hardware-Accelerated FFmpeg H.264 Encoding**: Auto-detects `h264_nvenc` (NVIDIA), `h264_qsv` (Intel), or `h264_amf` (AMD) with automatic fallback to `libx264` (`yuv420p`, `+faststart`).
- **Resolution & FPS Presets**: 720p, 1080p, 2K (1440p), and 4K (2160p) at 24, 30, or 60 FPS.

---

## Project Structure

```text
html-animation-studio/
├── frontend/                  # React + Vite + Monaco Editor UI
│   ├── src/
│   │   ├── components/        # Header, CodeEditor, LivePreview, ExportSettings, ExportProgress, VideoResult, SettingsModal
│   │   ├── hooks/             # useExport polling hook
│   │   ├── services/          # exportApi HTTP client
│   │   └── styles/            # Dark-themed UI styles
│   └── package.json
├── backend/                   # Node.js + Express ESM backend
│   ├── src/
│   │   ├── config/            # Limits, resolution/FPS whitelists, validation
│   │   ├── controllers/       # REST endpoints
│   │   ├── routes/            # /api/export routes
│   │   ├── services/          # browser, rendering, frame-capture, video-encoder
│   │   ├── workers/           # Async export job queue & lifecycle
│   │   ├── utils/             # File manager & temp/export cleanup
│   │   └── server.js
│   ├── temp/                  # Empty or per-job native pipe buffers (no PNG frame files)
│   ├── exports/               # Completed MP4 files
│   └── package.json
├── test-animations/           # Standalone test HTML scenes & verification scripts
├── package.json
└── README.md
```

---

## Prerequisites & Setup

- **Node.js** 18+ (tested with Node 22)
- **npm** 9+
- **FFmpeg**: The backend checks in order:
  1. `FFMPEG_PATH` environment variable
  2. `ffmpeg` on your system `PATH`
  3. Bundled native binary via `ffmpeg-static` (installed automatically in `backend/`)

### Installing System FFmpeg (Recommended)

- **Windows**: `winget install Gyan.FFmpeg` or `choco install ffmpeg`
- **macOS**: `brew install ffmpeg`
- **Linux (Ubuntu/Debian)**: `sudo apt update && sudo apt install ffmpeg`

### Install Dependencies & Chromium

```bash
npm run install:all
npx --prefix backend playwright install chromium
```

### Run Development Servers

```bash
npm run dev
```

- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:3001`

The completed MP4 is stored at `backend/exports/<jobId>.mp4` and remains downloadable for one hour. Temporary frame buffers are piped directly from Chromium into FFmpeg and are not written as PNGs.

### Animation Duration

The duration input has been removed; exports always use automatic duration detection. Detection order is:

1. `window.animationController.duration` (recommended for JavaScript/canvas animations)
2. `window.ANIMATION_DURATION` in seconds
3. `data-duration="N"` on `<html>` or `<body>` (seconds)
4. `<meta name="animation-duration" content="N">` (seconds)
5. Finite CSS/WAAPI animation timelines, or one cycle for infinite CSS animation
6. A 5-second fallback for JavaScript-only animations with no declared duration (a warning is shown)

For example, add this to your HTML for a 12-second animation:

```html
<script>
  window.ANIMATION_DURATION = 12;
</script>
```

For infinite-loop animations, declare the intended export length the same way. Auto-detection cannot infer the desired stopping point of an arbitrary `requestAnimationFrame` loop unless the HTML declares it.

---

### GPU Acceleration & Capture Modes

The backend probes FFmpeg encoders by executing a short encode test, then selects in this order: NVIDIA `h264_nvenc`, Intel `h264_qsv`, AMD `h264_amf`, and CPU `libx264` fallback. Chromium launches with ANGLE/D3D11 GPU rasterization flags where supported. GPU usage is best-effort: Windows hybrid graphics may route Chromium to Intel UHD rather than NVIDIA depending on Windows Graphics settings and driver policy, and `h264_nvenc` is used only if an actual encode test succeeds.

The **GPU Live Stream** mode is the default. Chromium's compositor sends screencast frames through the Chrome DevTools Protocol; Node pipes JPEG image frames directly to FFmpeg and hardware H.264 encoding. There is no per-frame PNG screenshot loop and no temporary PNG directory. It is a real-time mode: an animation with duration N seconds takes at least about N seconds to render, and frames can be repeated or skipped if the machine cannot keep up with the requested FPS. Use **GPU Deterministic Pipe** for more repeatable frame timestamps; it still captures frames into memory and pipes them directly to FFmpeg, but does not create files on disk. Arbitrary JavaScript animation timing cannot be made deterministic without the optional controller contract.

---

## Optional `window.animationController` Contract

For complex procedural or multi-stage JavaScript animations, your standalone HTML can optionally expose:

```js
window.animationController = {
  duration: 6, // seconds (used by Auto Detect)
  reset() {
    // reset scene to t = 0
  },
  seek(timeInSeconds) {
    // deterministically render scene at timeInSeconds
  }
};
```

When omitted, the studio uses **GPU Live Stream** by default, or virtualized browser clocks + WAAPI/CSS timeline synchronization in **GPU Deterministic Pipe** mode.

---

## Security & Isolation Notes

Submitted HTML/JavaScript is treated as untrusted code:
- **Frontend Preview** renders inside `<iframe sandbox="allow-scripts">` without `allow-same-origin`.
- **Backend Rendering** launches an isolated headless Chromium context per job with:
  - No cookies, downloads, or permissions.
  - Blocked `file://`, `ws://`, `chrome://`, `localhost`, `127.0.0.1`, and private network IP ranges (`10.x`, `192.168.x`, `172.16-31.x`, `169.254.x`).
  - Automatic dismissal of `alert()`/`confirm()`/`prompt()` dialogs and popups.
  - Optional strict offline mode blocking all external HTTP/HTTPS requests.
  - Input limits (5 MB max HTML, whitelisted resolutions & FPS, 0.5s–120s duration, UUID-scoped job directories).

**Limitation**: Executing arbitrary JavaScript in Chromium still shares the host machine's CPU/RAM/network egress (unless strict offline mode is enabled or Chromium runs inside a container/VM). Do not expose this local tool directly to untrusted public internet traffic without container-level sandboxing.
