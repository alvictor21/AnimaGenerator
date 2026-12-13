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
          <label htmlFor="capture-mode">Timing & Capture Strategy</label>
          <select
            id="capture-mode"
            value={settings.captureMode}
            onChange={(e) => onChange({ ...settings, captureMode: e.target.value })}
          >
            <option value="deterministic">Deterministic Virtual Time (Recommended)</option>
            <option value="realtime">Best-Effort Real-Time Fallback</option>
          </select>
          <span className="help-text">
            Deterministic mode virtualizes clocks, CSS animations, and requestAnimationFrame for frame-accurate output.
          </span>
        </div>

        <div className="field">
          <label htmlFor="fallback-duration">Auto-Detect Fallback Duration (seconds)</label>
          <input
            id="fallback-duration"
            type="number"
            min="1"
            max="120"
            step="0.5"
            value={settings.fallbackDuration}
            onChange={(e) => onChange({ ...settings, fallbackDuration: Number(e.target.value) || 5 })}
          />
          <span className="help-text">
            Used when Auto Detect encounters infinite loops or animations without a finite end time.
          </span>
        </div>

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
                {health.capabilities?.playwrightReady ? 'Ready' : 'Unavailable'}
              </div>
            </div>
            <div className="meta-item">
              <div className="meta-label">FFmpeg</div>
              <div className="meta-value">
                {health.capabilities?.ffmpegReady
                  ? `Ready (${health.capabilities.ffmpegSource || 'native'})`
                  : 'Unavailable'}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
