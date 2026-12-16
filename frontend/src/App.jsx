import React, { useEffect, useState } from 'react';
import Header from './components/Header.jsx';
import CodeEditor from './components/CodeEditor.jsx';
import LivePreview from './components/LivePreview.jsx';
import ExportSettings from './components/ExportSettings.jsx';
import ExportProgress from './components/ExportProgress.jsx';
import VideoResult from './components/VideoResult.jsx';
import SettingsModal from './components/SettingsModal.jsx';
import { DEFAULT_ANIMATION_HTML } from './data/exampleAnimations.js';
import {
  fetchHealth,
  fetchUploadedFiles,
  fetchUploadedHtml,
  uploadHtmlFile
} from './services/exportApi.js';
import { useExport } from './hooks/useExport.js';

export default function App() {
  const [editorCode, setEditorCode] = useState(DEFAULT_ANIMATION_HTML);
  const [previewHtml, setPreviewHtml] = useState(DEFAULT_ANIMATION_HTML);
  const [previewKey, setPreviewKey] = useState(1);
  const [backendStatus, setBackendStatus] = useState('checking');
  const [health, setHealth] = useState(null);
  const [uploadedFiles, setUploadedFiles] = useState([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

  const [exportSettings, setExportSettings] = useState({
    width: 1920,
    height: 1080,
    fps: 30,
    fallbackDuration: 5,
    filename: 'animation',
    captureMode: 'gpu-stream',
    blockExternalNetwork: false
  });

  const { job, isSubmitting, error, downloadUrl, startExport, cancelExport, resetExport } =
    useExport();

  const refreshUploadedFiles = async () => {
    try {
      const data = await fetchUploadedFiles();
      setUploadedFiles(Array.isArray(data.files) ? data.files : []);
    } catch {
      // Ignore if backend is temporarily unreachable
    }
  };

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const data = await fetchHealth();
        if (active) {
          setHealth(data);
          setBackendStatus('online');
          const uploads = await fetchUploadedFiles().catch(() => ({ files: [] }));
          if (active) {
            setUploadedFiles(Array.isArray(uploads.files) ? uploads.files : []);
          }
        }
      } catch {
        if (active) {
          setBackendStatus('offline');
        }
      }
    };
    check();
    const timer = setInterval(check, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const applyLoadedHtml = (filename, html) => {
    setEditorCode(html);
    setPreviewHtml(html);
    setPreviewKey((k) => k + 1);
    const baseName = filename.replace(/\.html?$/i, '').trim();
    if (baseName) {
      setExportSettings((prev) => ({ ...prev, filename: baseName }));
    }
  };

  const handleUploadHtml = async ({ filename, html }) => {
    const saved = await uploadHtmlFile({ filename, html });
    applyLoadedHtml(saved.filename, saved.html);
    await refreshUploadedFiles();
    return saved;
  };

  const handleLoadSavedUpload = async (filename) => {
    const loaded = await fetchUploadedHtml(filename);
    applyLoadedHtml(loaded.filename, loaded.html);
    return loaded;
  };

  const handleRunPreview = () => {
    setPreviewHtml(editorCode);
    setPreviewKey((k) => k + 1);
  };

  const handleClear = () => {
    setEditorCode('');
    setPreviewHtml('');
    setPreviewKey((k) => k + 1);
  };

  const handleLoadExample = () => {
    setEditorCode(DEFAULT_ANIMATION_HTML);
    setPreviewHtml(DEFAULT_ANIMATION_HTML);
    setPreviewKey((k) => k + 1);
  };

  const handleExport = () => {
    startExport({
      html: editorCode,
      width: exportSettings.width,
      height: exportSettings.height,
      fps: exportSettings.fps,
      durationMode: 'auto',
      duration: Number(exportSettings.fallbackDuration) || 5,
      filename: exportSettings.filename,
      captureMode: exportSettings.captureMode,
      blockExternalNetwork: exportSettings.blockExternalNetwork
    });
  };

  const isExporting =
    isSubmitting ||
    Boolean(job && ['queued', 'rendering', 'capturing', 'encoding'].includes(job.status));

  return (
    <div className="app-shell">
      <Header
        backendStatus={backendStatus}
        activeExportStatus={job?.status}
        onOpenSettings={() => setIsSettingsOpen(true)}
      />

      <main className="workspace">
        <CodeEditor
          code={editorCode}
          onChange={setEditorCode}
          onClear={handleClear}
          onLoadExample={handleLoadExample}
          onRunPreview={handleRunPreview}
          uploadedFiles={uploadedFiles}
          onUploadHtml={handleUploadHtml}
          onLoadSavedUpload={handleLoadSavedUpload}
          backendOnline={backendStatus === 'online'}
        />

        <LivePreview
          html={previewHtml}
          width={exportSettings.width}
          height={exportSettings.height}
          previewKey={previewKey}
          onRefresh={() => setPreviewKey((k) => k + 1)}
        />

        <aside className="panel">
          <div className="panel-header">
            <span className="panel-title">Export</span>
          </div>
          <div className="sidebar-scroll">
            <ExportSettings
              settings={exportSettings}
              onChange={setExportSettings}
              onExport={handleExport}
              disabled={!editorCode.trim() || backendStatus !== 'online'}
              isExporting={isExporting}
            />

            <ExportProgress job={job} error={error} onCancel={cancelExport} />

            <VideoResult
              job={job}
              downloadUrl={downloadUrl}
              onExportAgain={resetExport}
            />
          </div>
        </aside>
      </main>

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={exportSettings}
        health={health}
        onChange={setExportSettings}
        onClose={() => setIsSettingsOpen(false)}
      />
    </div>
  );
}
