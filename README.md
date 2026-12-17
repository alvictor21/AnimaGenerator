# Anigent (Animation Generator Agent)

**By alvictor21 A.K.A Adnan Alvictor**

> **Open Source** — Dibuat untuk membantu teman-teman mahasiswa yang sedang menghadapi tugas dengan tenggat waktu yang terbatas, khususnya dalam pembuatan video penjelasan berbentuk animasi (motion graphic / infografis), tetapi belum memiliki keterampilan dalam menggunakan software animasi profesional seperti Adobe After Effects, Blender, Adobe Animate, dan sejenisnya. Tools ini dirancang agar siapa pun dapat membuat video animasi edukatif yang menarik, informatif, dan kreatif tanpa harus memiliki pengalaman mendalam di bidang animasi.

Tools ini memanfaatkan AI untuk menghasilkan dan mengekspor animasi berbasis kode HTML, sehingga proses pembuatan animasi menjadi lebih praktis, efisien, dan hemat penggunaan token maupun kuota AI dibandingkan metode generasi video konvensional. Dengan pendekatan ini, pengguna awam dapat lebih mudah memahami dan memanfaatkan AI untuk kebutuhan kreatif tanpa harus memiliki kemampuan pemrograman yang tinggi. Selain itu, karena bersifat open source, tools ini dapat dikembangkan, dimodifikasi, dan digunakan secara bebas oleh siapa saja.

---

## 1. Overview

**Anigent (Animation Generator Agent)** adalah tools berbasis web open-source yang mengubah file **HTML, CSS, dan JavaScript** standalone menjadi video **MP4 (H.264)** maupun gambar **PNG / JPG (1920×1080)** langsung di komputer lokal.

Dengan bantuan AI (seperti ChatGPT, Claude, atau Gemini) untuk membuat kode HTML animasi, kamu cukup menempelkan (*paste*) atau mengupload file HTML tersebut ke Anigent, melihat pratinjaunya secara langsung, lalu mengekspornya menjadi video presentasi/penjelasan atau gambar poster tanpa perlu membuka software editing video yang berat dan rumit.

### Fitur Utama
- **Monaco HTML Editor**: Paste kode HTML lengkap (`<style>`, `<script>`, SVG, Canvas, Base64 asset, web fonts) atau upload file `.html` / `.htm`.
- **Isolated Live Preview**: Preview real-time di dalam `<iframe>` sandbox sesuai rasio resolusi target.
- **2 Mode Export di Sidebar**:
  - **Tab Video (MP4 H.264)**: Mendukung resolusi 720p, 1080p (Full HD), 2K, dan 4K pada 24 / 30 / 60 FPS dengan deteksi durasi animasi otomatis.
  - **Tab Image (PNG / JPG)**: Render cepat HTML menjadi gambar statis **1920×1080** (atau resolusi pilihan) dalam format **PNG** maupun **JPG** (dengan pengaturan kualitas).
- **Akselerasi GPU Otomatis**: Mendeteksi hardware encoder (`h264_nvenc`, `h264_qsv`, `h264_amf`) dengan fallback otomatis ke CPU (`libx264`).

---

## 2. Tech Stack & Cara Kerja

### Tech Stack
- **Frontend**: React, Vite, Monaco Editor (`@monaco-editor/react`)
- **Backend**: Node.js (ESM), Express
- **Browser Render Engine**: Playwright (Headless Chromium dengan ANGLE/D3D11 GPU rasterization)
- **Video Encoder**: Native FFmpeg (`ffmpeg-static` / System FFmpeg)

### Cara Kerja Aplikasi
1. **Input & Preview**: Kode HTML yang kamu paste/upload ditampilkan di **Monaco Editor** dan dirender secara terisolasi di **Live Preview** (`sandbox="allow-scripts"`).
2. **Export Video (MP4)**:
   - Backend menjalankan Chromium headless terisolasi sesuai resolusi yang dipilih dan menunggu aset (font/gambar) selesai dimuat.
   - Durasi animasi dideteksi otomatis dari kode (`window.animationController.duration`, `window.ANIMATION_DURATION`, `<meta name="animation-duration">`, atribut `data-e`/`data-z`, timeline CSS, atau fallback 5 detik).
   - Frame animasi dikirim lewat **GPU Live Stream** (CDP Screencast) atau **GPU Deterministic Pipe** langsung ke `stdin` **FFmpeg** (`image2pipe`) tanpa menumpuk file PNG sementara di hardisk, lalu dikodekan menjadi `.mp4`.
3. **Export Image (PNG / JPG)**:
   - Backend membuka HTML di Chromium terisolasi dengan viewport target (default `1920×1080`), menunggu font & gambar siap, lalu mengambil screenshot langsung ke format `.png` atau `.jpg` siap unduh.

---

## 3. Requirements & Cara Menjalankan Aplikasi

### Requirements (Kebutuhan Sistem)

#### Software Wajib
- **Git** (untuk clone repository)
- **Node.js** versi **18+** (direkomendasikan **Node.js 20 / 22 LTS**) beserta **npm 9+**
- **Chromium (Playwright)** — diinstall melalui perintah setup di bawah
- **FFmpeg** — sudah otomatis ikut terpasang melalui paket `ffmpeg-static` di backend, namun **direkomendasikan** install FFmpeg sistem agar hardware encoding berjalan optimal

#### Hardware / VGA (Laptop / PC)
- **Minimum (Tanpa VGA Dedicated / CPU Only)**:
  - Bisa dijalankan di laptop standar dengan iGPU biasa (RAM minimal **8 GB** direkomendasikan agar Chromium + Vite berjalan lancar).
  - Jika tidak ada VGA khusus, FFmpeg otomatis menggunakan fallback CPU (`libx264`).
- **Rekomendasi (Untuk Render Video Lebih Cepat dengan GPU)**:
  - **NVIDIA**: Minimal seri **GTX 900 / GTX 1050** ke atas (atau **RTX series**) yang mendukung **NVENC** + driver NVIDIA terbaru.
  - **Intel**: Prosesor dengan iGPU **Intel UHD / Iris Xe** yang mendukung **Intel Quick Sync (QSV)**.
  - **AMD**: GPU Radeon yang mendukung **AMD AMF**.

---

### Langkah-Langkah Instalasi & Menjalankan (CMD / Terminal)

Jalankan perintah berikut secara berurutan di **Terminal / Command Prompt (CMD) / PowerShell**:

#### 1. Clone Repository
```bash
git clone https://github.com/alvictor21/AnimaGenerator.git
cd AnimaGenerator
```

#### 2. Install Semua Dependencies (Root, Backend, dan Frontend)
```bash
npm run install:all
```

#### 3. Install Browser Chromium untuk Playwright
```bash
npx --prefix backend playwright install chromium
```

#### 4. (Opsional / Direkomendasikan) Install System FFmpeg
Pilih sesuai sistem operasi kamu:

- **Windows (via winget atau chocolatey)**:
  ```powershell
  winget install Gyan.FFmpeg
  ```
  atau
  ```powershell
  choco install ffmpeg
  ```
- **macOS (via Homebrew)**:
  ```bash
  brew install ffmpeg
  ```
- **Linux (Ubuntu / Debian)**:
  ```bash
  sudo apt update && sudo apt install ffmpeg
  ```
> *Catatan: Jika langkah ini dilewati, aplikasi tetap bisa berjalan menggunakan `ffmpeg-static` bawaan.*

#### 5. Jalankan Aplikasi (Development Mode)
```bash
npm run dev
```

Setelah berjalan, buka browser dan akses:
- **Frontend UI**: `http://localhost:5173`
- **Backend API**: `http://localhost:3001`

---

## 4. Cara Pemakaian (Dari Ide ke Video / Gambar)

Ikuti alur kerja praktis berikut untuk membuat animasi atau desain tanpa software animator:

1. **Salin Template Prompt**
   Buka file [`frontend/prompt.md`](frontend/prompt.md) lalu salin seluruh isi template prompt-nya.

2. **Rancang Konsep Scene di ChatGPT / AI Manapun**
   Tempel template prompt tersebut ke **ChatGPT / GPT** (atau AI favoritmu), lalu tuliskan deskripsi video/materi tugas yang kamu inginkan di bagian **Brief animasi** (misalnya: topik penjelasan, durasi, gaya visual, warna, dan urutan scene).

3. **Generate File HTML Animasi di Claude atau Gemini**
   Berikan hasil prompt/spesifikasi scene tersebut (lengkap dengan aturan teknis dari template) ke **Claude** atau **Gemini** agar AI menghasilkan **1 file HTML lengkap** (inline CSS & JS).

4. **Paste atau Upload HTML ke Anigent**
   - Paste langsung kode HTML hasil AI ke panel **HTML Source** di sisi kiri, **atau**
   - Klik **Pilih File HTML** (atau drag & drop file `.html`) lalu klik **OK** untuk menyimpannya ke folder `backend/uploads/`.
   - Klik **Run Preview** untuk melihat hasil animasi/desain di panel **Live Preview**.

5. **Pilih Tab Export di Sidebar Kanan**
   - **Tab `Video`** (untuk tugas video animasi):
     - Pilih **Resolution** (misal `1920 × 1080 (Full HD)`), **Frame Rate** (`24` / `30` / `60 FPS`), dan **Output Filename**.
     - Klik **Export to MP4**, tunggu progres hingga selesai, lalu klik **Download MP4**.
   - **Tab `Image`** (untuk capture gambar/poster/slide 1920×1080):
     - Pilih **Resolution** (default `1920 × 1080 (Full HD)`), pilih format **PNG** atau **JPG** (atur slider **JPG Quality** bila memilih JPG), isi **Output Filename**.
     - Klik **Export to PNG** / **Export to JPG**, lalu klik tombol **Download**.

---

## 5. Struktur Project

```text
AnimaGenerator/
├── frontend/                  # React + Vite + Monaco Editor UI
│   ├── prompt.md              # Template prompt untuk generate HTML animasi via AI
│   ├── src/
│   │   ├── components/        # Header, CodeEditor, LivePreview, ExportSettings, ImageExportSettings, ExportProgress, VideoResult, ImageResult, SettingsModal
│   │   ├── hooks/             # useExport & useImageExport
│   │   ├── services/          # HTTP client ke backend API
│   │   └── styles/            # Dark-themed CSS
│   └── package.json
├── backend/                   # Node.js + Express ESM backend
│   ├── src/
│   │   ├── config/            # Validasi payload, limit ukuran, daftar resolusi/FPS/format
│   │   ├── controllers/       # Endpoint REST API export & upload
│   │   ├── routes/            # Routing /api/export & /api/uploads
│   │   ├── services/          # Playwright browser, rendering, frame-capture, image-export, video-encoder
│   │   ├── workers/           # Antrean & eksekusi job export MP4
│   │   ├── utils/             # File manager & cleanup otomatis
│   │   └── server.js
│   ├── uploads/               # File HTML & aset lokal yang diupload
│   ├── exports/               # Hasil file MP4, PNG, dan JPG (disimpan sementara 1 jam)
│   └── package.json
├── test-animations/           # Contoh scene HTML & script verifikasi E2E
├── package.json
└── README.md
```

---

## Catatan Keamanan
HTML/JavaScript yang dijalankan di backend dirender dalam konteks Chromium terisolasi (tanpa cookies/downloads/permissions, memblokir akses `file://` serta IP lokal/private network, dan otomatis menutup dialog `alert`/`confirm`/`prompt`). Gunakan tools ini secara lokal dan jangan mengeksposnya langsung ke publik tanpa sandboxing tambahan.
