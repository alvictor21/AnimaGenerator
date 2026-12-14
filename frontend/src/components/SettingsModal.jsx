import React from 'react';

export default function SettingsModal({ isOpen, settings, health, onChange, onClose }) {
  if (!isOpen) return null;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="settings-modal-title">
      <div className="modal-card">
        <div className="modal-header">
          <h2 className="modal-title" id="settings-modal-title">
            Studio Settings
          </h2>
          <button type="button" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="field">
          <label htmlFor="capture-mode">Rendering &amp; Capture Mode</label>
          <select
            id="capture-mode"
            value={settings.captureMode}
            onChange={(e) => onChange({ ...settings, captureMode: e.target.value })}
          >
            <option value="gpu-stream">GPU Live Stream (Default — fastest, real-time)</option>
            <option value="deterministic">GPU Deterministic Pipe (frame-accurate, no PNG disk files)</option>
          </select>
          <span className="help-text">
            Chromium uses GPU rasterization where available. GPU Live Stream pipes compositor frames to FFmpeg without saving PNGs. Animations exposing window.renderFrame(t) or animationController.seek() are automatically switched to deterministic capture so each timestamp is rendered correctly.
          </span>
        </div>

        <p className="help-text">
          Animation length is read from the HTML when declared. If an animation has no detectable finite duration, the exporter uses a five-second fallback and displays a warning.
        </p>

        <label className="checkbox-row">
          <input
            type="checkbox"
            checked={settings.blockExternalNetwork}
            onChange={(e) => onChange({ ...settings, blockExternalNetwork: e.target.checked })}
          />
          <span>
            Block external HTTP/HTTPS requests during headless render (strict offline sandbox; disables external Google Fonts/CDNs).
          </span>
        </label>

        {health && (
          <div className="meta-grid">
            <div className="meta-item">
              <div className="meta-label">Playwright</div>
              <div className="meta-value">
                {health.capabilities?.playwrightReady ? 'Ready (GPU)' : 'Unavailable'}
              </div>
            </div>
            <div className="meta-item">
              <div className="meta-label">Video Encoder</div>
              <div className="meta-value">
                {health.capabilities?.ffmpegReady
                  ? health.capabilities.encoderLabel || health.capabilities.encoder || 'Ready'
                  : 'Unavailable'}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
