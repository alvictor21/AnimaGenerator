# HTML Animation Studio

Convert standalone HTML, CSS, and JavaScript animations into high-quality MP4 (H.264) videos locally using React, Node.js/Express, Playwright (Chromium), and native FFmpeg.

## Features

- **Monaco HTML Editor**: Paste complete standalone HTML documents (`<style>`, `<script>`, Base64 assets, SVG, Canvas, external fonts).
- **Isolated Live Preview**: Sandboxed `<iframe>` (`sandbox="allow-scripts"`) that preserves target aspect ratio and scales cleanly to fit the workspace.
- **Deterministic Frame Capture**: Virtualizes `performance.now()`, `Date.now()`, `requestAnimationFrame`, `setTimeout`, `setInterval`, and CSS/Web Animations (`document.getAnimations()`) for frame-accurate output regardless of machine speed.
- **Optional `window.animationController` Contract**: Supports explicit `duration`, `reset()`, and `seek(timeInSeconds)` hooks when provided.
- **Real-Time Fallback Mode**: Optional wall-clock capture mode for special cases such as embedded `<video>` tags or shaders that bypass standard browser timers.
- **Native FFmpeg H.264 Encoding**: Produces universally compatible MP4 files (`libx264`, `yuv420p`, `+faststart`, `crf 18`).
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
│   ├── temp/                  # Per-job temporary PNG frames (auto-cleaned)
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

When omitted, the studio uses virtualized browser clocks + WAAPI/CSS timeline synchronization in **Deterministic** mode, or real wall-clock timing in **Real-Time Fallback** mode.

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
