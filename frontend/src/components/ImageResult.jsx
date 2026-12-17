import React from 'react';

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ImageResult({
  result,
  isExporting,
  error,
  downloadUrl,
  onExportAgain
}) {
  if (!isExporting && !error && (!result || result.status !== 'completed' || !downloadUrl)) {
    return null;
  }

  if (isExporting || error) {
    return (
      <div className="section-card">
        <div className="section-card-title">Image Export</div>
        {isExporting && (
          <div className="help-text">Rendering HTML to image...</div>
        )}
        {error && <div className="error-box">{error}</div>}
      </div>
    );
  }

  const meta = result.metadata || {};
  const format = (meta.format || result.config?.format || 'png').toLowerCase();
  const formatLabel = format.toUpperCase();
  const filename = `${result.config?.filename || 'image'}.${format}`;

  return (
    <div className="section-card">
      <div className="section-card-title">Exported Image</div>

      <img className="image-preview" src={downloadUrl} alt="Exported HTML render" />

      <div className="meta-grid">
        <div className="meta-item">
          <div className="meta-label">Resolution</div>
          <div className="meta-value">
            {meta.width || result.config?.width} × {meta.height || result.config?.height}
          </div>
        </div>
        <div className="meta-item">
          <div className="meta-label">Format</div>
          <div className="meta-value">{formatLabel}</div>
        </div>
        <div className="meta-item">
          <div className="meta-label">File Size</div>
          <div className="meta-value">{formatBytes(meta.fileSize)}</div>
        </div>
      </div>

      {result.warning && (
        <div className="help-text" style={{ color: '#fcd34d' }}>
          Note: {result.warning}
        </div>
      )}

      <a
        href={`${downloadUrl}?download=1`}
        download={filename}
        style={{ textDecoration: 'none' }}
      >
        <button type="button" className="btn-success" style={{ width: '100%' }}>
          Download {formatLabel}
        </button>
      </a>

      <button type="button" onClick={onExportAgain}>
        Export Again
      </button>
    </div>
  );
}
