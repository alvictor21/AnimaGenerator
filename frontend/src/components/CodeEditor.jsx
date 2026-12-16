import React, { useRef, useState } from 'react';
import Editor from '@monaco-editor/react';

const MAX_HTML_BYTES = 5 * 1024 * 1024;

export default function CodeEditor({
  code,
  onChange,
  onClear,
  onLoadExample,
  onRunPreview,
  uploadedFiles = [],
  onUploadHtml,
  onLoadSavedUpload,
  backendOnline = false
}) {
  const fileInputRef = useRef(null);
  const nameInputRef = useRef(null);

  const [stagedFile, setStagedFile] = useState(null);
  const [inputValue, setInputValue] = useState('');
  const [selectedSaved, setSelectedSaved] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const stageHtmlFile = async (file) => {
    if (!file) return;

    if (!/\.(html?)$/i.test(file.name) && file.type !== 'text/html') {
      setFeedback({
        type: 'error',
        message: 'Hanya file .html atau .htm yang diperbolehkan.'
      });
      return;
    }

    if (file.size > MAX_HTML_BYTES) {
      setFeedback({
        type: 'error',
        message: 'Ukuran file HTML melebihi batas maksimal 5 MB.'
      });
      return;
    }

    try {
      const htmlContent = await file.text();
      if (!htmlContent.trim()) {
        setFeedback({
          type: 'error',
          message: 'File HTML kosong.'
        });
        return;
      }

      setStagedFile({ originalName: file.name, html: htmlContent });
      setInputValue(file.name);
      setFeedback({
        type: 'info',
        message: `Siap disimpan: ${file.name} — tekan Enter atau klik OK.`
      });

      setTimeout(() => {
        nameInputRef.current?.focus();
      }, 0);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Gagal membaca file HTML.'
      });
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    await stageHtmlFile(file);
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = async (e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    await stageHtmlFile(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isUploading) return;

    const trimmedName = inputValue.trim();

    if (stagedFile) {
      if (!backendOnline) {
        setFeedback({
          type: 'error',
          message: 'Backend offline. Nyalakan server backend untuk menyimpan ke folder uploads.'
        });
        return;
      }

      setIsUploading(true);
      setFeedback(null);
      try {
        const saved = await onUploadHtml({
          filename: trimmedName || stagedFile.originalName,
          html: stagedFile.html
        });
        setStagedFile(null);
        setSelectedSaved(saved.filename);
        setInputValue(saved.filename);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        setFeedback({
          type: 'success',
          message: `Tersimpan di uploads/${saved.filename} & dimuat ke editor.`
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err.message || 'Gagal mengupload file HTML.'
        });
      } finally {
        setIsUploading(false);
      }
      return;
    }

    if (trimmedName) {
      setIsUploading(true);
      setFeedback(null);
      try {
        const loaded = await onLoadSavedUpload(trimmedName);
        setSelectedSaved(loaded.filename);
        setInputValue(loaded.filename);
        setFeedback({
          type: 'success',
          message: `Memuat uploads/${loaded.filename} ke editor & preview.`
        });
      } catch (err) {
        setFeedback({
          type: 'error',
          message: err.message || 'File tidak ditemukan di folder uploads.'
        });
      } finally {
        setIsUploading(false);
      }
    }
  };

  const handleSavedSelectChange = async (e) => {
    const filename = e.target.value;
    setSelectedSaved(filename);
    if (!filename) return;

    setIsUploading(true);
    setFeedback(null);
    try {
      const loaded = await onLoadSavedUpload(filename);
      setStagedFile(null);
      setInputValue(loaded.filename);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
      setFeedback({
        type: 'success',
        message: `Memuat uploads/${loaded.filename} ke editor & preview.`
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err.message || 'Gagal memuat file tersimpan.'
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleEditorWillMount = (monaco) => {
    monaco.editor.defineTheme('volcanic-ash', {
      base: 'vs-dark',
      inherit: true,
      rules: [],
      colors: {
        'editor.background': '#1B1F23',
        'editor.foreground': '#E9ECEF',
        'editor.lineHighlightBackground': '#212529',
        'editorCursor.foreground': '#FB5607',
        'editor.selectionBackground': '#8338EC44',
        'editor.inactiveSelectionBackground': '#8338EC24',
        'editorLineNumber.foreground': '#6C757D',
        'editorLineNumber.activeForeground': '#FB5607',
        'editorGutter.background': '#1B1F23',
        'editorIndentGuide.background1': '#2E343B',
        'editorIndentGuide.activeBackground1': '#8338EC88'
      }
    });
  };

  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">HTML Source</span>
        <div className="panel-actions">
          <button type="button" onClick={onClear} title="Clear editor contents">
            Clear
          </button>
          <button type="button" onClick={onLoadExample} title="Load built-in example animation">
            Load Example
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={onRunPreview}
            disabled={!code.trim()}
            title="Render HTML inside isolated preview"
          >
            Run Preview
          </button>
        </div>
      </div>

      <div
        className={`upload-bar ${isDragging ? 'dragging' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <form className="upload-form" onSubmit={handleSubmit}>
          <input
            ref={fileInputRef}
            id="html-file-input"
            type="file"
            accept=".html,.htm,text/html"
            className="sr-only"
            onChange={handleFileChange}
          />
          <button
            type="button"
            className="upload-browse-btn"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            title="Pilih file HTML dari komputer"
          >
            Pilih File HTML
          </button>

          <input
            ref={nameInputRef}
            id="html-upload-input"
            type="text"
            className="upload-name-input"
            value={inputValue}
            onChange={(e) => {
              setInputValue(e.target.value);
              if (!e.target.value && !stagedFile) {
                setFeedback(null);
              }
            }}
            placeholder="Pilih file .html/.htm lalu tekan Enter atau klik OK..."
            disabled={isUploading}
          />

          <button
            type="submit"
            className="btn-primary upload-ok-btn"
            disabled={isUploading || (!stagedFile && !inputValue.trim())}
            title="Simpan ke backend/uploads dan muat ke editor"
          >
            {isUploading ? 'Saving...' : 'OK'}
          </button>

          {uploadedFiles.length > 0 && (
            <select
              aria-label="Saved HTML uploads"
              className="upload-saved-select"
              value={selectedSaved}
              onChange={handleSavedSelectChange}
              disabled={isUploading}
              title="Buka file HTML yang sudah tersimpan di backend/uploads"
            >
              <option value="">Uploads ({uploadedFiles.length})</option>
              {uploadedFiles.map((file) => (
                <option key={file.filename} value={file.filename}>
                  {file.filename}
                </option>
              ))}
            </select>
          )}
        </form>

        {feedback && (
          <div className={`upload-feedback ${feedback.type}`} role="status">
            <span>{feedback.message}</span>
            <button
              type="button"
              className="upload-feedback-close"
              onClick={() => setFeedback(null)}
              aria-label="Tutup pesan"
            >
              ×
            </button>
          </div>
        )}
      </div>

      <div className="editor-container">
        <Editor
          height="100%"
          defaultLanguage="html"
          theme="volcanic-ash"
          beforeMount={handleEditorWillMount}
          value={code}
          onChange={(val) => onChange(val ?? '')}
          options={{
            minimap: { enabled: false },
            fontSize: 13,
            lineNumbers: 'on',
            wordWrap: 'on',
            tabSize: 2,
            automaticLayout: true,
            scrollBeyondLastLine: false,
            padding: { top: 10, bottom: 10 }
          }}
        />
      </div>
    </section>
  );
}
