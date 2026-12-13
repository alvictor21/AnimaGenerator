import React from 'react';

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function VideoResult({ job, downloadUrl, onExportAgain }) {
  if (!job || job.status !== 'completed' || !downloadUrl) return null;

  const meta = job.metadata || {};
  const filename = `${job.config?.filename || 'animation'}.mp4`;

  return (
    <div className="section-card">
      <div className="section-card-title">Exported Video</div>

      <video className="video-player" src={downloadUrl} controls playsInline />

      <div className="meta-grid">
        <div className="meta-item">
          <div className="meta-label">Resolution</div>
          <div className="meta-value">
            {meta.width || job.config?.width} × {meta.height || job.config?.height}
          </div>
        </div>
        <div className="meta-item">
          <div className="meta-label">Frame Rate</div>
          <div className="meta-value">{meta.fps || job.config?.fps} FPS</div>
        </div>
        <div className="meta-item">
          <div className="meta-label">Duration</div>
          <div className="meta-value">{Number(meta.duration || 0).toFixed(2)}s</div>
        </div>
        <div className="meta-item">
          <div className="meta-label">File Size</div>
          <div className="meta-value">{formatBytes(meta.fileSize)}</div>
        </div>
      </div>

      <a
        href={`${downloadUrl}?download=1`}
        download={filename}
        style={{ textDecoration: 'none' }}
      >
        <button type="button" className="btn-success" style={{ width: '100%' }}>
          Download MP4
        </button>
      </a>

      <button type="button" onClick={onExportAgain}>
        Export Again
      </button>
    </div>
  );
}
