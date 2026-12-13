import React from 'react';

function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return 'Calculating...';
  if (seconds < 60) return `${Math.ceil(seconds)}s`;
  const mins = Math.floor(seconds / 60);
  const secs = Math.ceil(seconds % 60);
  return `${mins}m ${secs}s`;
}

export default function ExportProgress({ job, error, onCancel }) {
  if (!job && !error) return null;

  const isActive = job && ['queued', 'rendering', 'capturing', 'encoding'].includes(job.status);
  const progress = Math.max(0, Math.min(100, Math.round(job?.progress ?? 0)));

  return (
    <div className="section-card">
      <div className="section-card-title">Export Progress</div>

      {job && (
        <>
          <div className="progress-track" aria-label="Export progress">
            <div className="progress-fill" style={{ width: `${progress}%` }} />
          </div>

          <div className="meta-grid">
            <div className="meta-item">
              <div className="meta-label">Stage</div>
              <div className="meta-value">{job.stage || job.status}</div>
            </div>
            <div className="meta-item">
              <div className="meta-label">Progress</div>
              <div className="meta-value">{progress}%</div>
            </div>
            <div className="meta-item">
              <div className="meta-label">Frames</div>
              <div className="meta-value">
                {job.framesProcessed ?? 0} / {job.totalFrames ?? 0}
              </div>
            </div>
            <div className="meta-item">
              <div className="meta-label">Remaining</div>
              <div className="meta-value">
                {isActive ? formatEta(job.estimatedRemainingSeconds) : job.status}
              </div>
            </div>
          </div>

          {job.encodingStatus && (
            <div className="help-text">Encoding: {job.encodingStatus}</div>
          )}

          {job.warning && (
            <div className="help-text" style={{ color: '#fcd34d' }}>
              Note: {job.warning}
            </div>
          )}
        </>
      )}

      {(error || job?.error) && (
        <div className="error-box">{error || job.error}</div>
      )}

      {isActive && (
        <button type="button" className="btn-danger" onClick={onCancel}>
          Cancel Export
        </button>
      )}
    </div>
  );
}
