import React from 'react';

export const RESOLUTION_OPTIONS = [
  { label: '1280 × 720 (HD)', width: 1280, height: 720 },
  { label: '1920 × 1080 (Full HD)', width: 1920, height: 1080 },
  { label: '2560 × 1440 (2K)', width: 2560, height: 1440 },
  { label: '3840 × 2160 (4K)', width: 3840, height: 2160 }
];

export const FPS_OPTIONS = [24, 30, 60];

export default function ExportSettings({
  settings,
  onChange,
  onExport,
  disabled,
  isExporting
}) {
  const resolutionValue = `${settings.width}x${settings.height}`;

  const handleResolutionChange = (e) => {
    const [w, h] = e.target.value.split('x').map(Number);
    onChange({ ...settings, width: w, height: h });
  };

  return (
    <div className="section-card">
      <div className="section-card-title">Export Settings</div>

      <div className="field">
        <label htmlFor="export-resolution">Resolution</label>
        <select
          id="export-resolution"
          value={resolutionValue}
          onChange={handleResolutionChange}
          disabled={isExporting}
        >
          {RESOLUTION_OPTIONS.map((opt) => (
            <option key={`${opt.width}x${opt.height}`} value={`${opt.width}x${opt.height}`}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="export-fps">Frame Rate</label>
        <select
          id="export-fps"
          value={settings.fps}
          onChange={(e) => onChange({ ...settings, fps: Number(e.target.value) })}
          disabled={isExporting}
        >
          {FPS_OPTIONS.map((fps) => (
            <option key={fps} value={fps}>
              {fps} FPS
            </option>
          ))}
        </select>
      </div>

      <div className="field">
        <label htmlFor="export-format">Video Format</label>
        <input id="export-format" type="text" value="MP4 (H.264)" disabled readOnly />
      </div>

      <div className="field">
        <label>Duration</label>
        <div className="segmented">
          <button
            type="button"
            className={settings.durationMode === 'auto' ? 'active' : ''}
            onClick={() => onChange({ ...settings, durationMode: 'auto' })}
            disabled={isExporting}
          >
            Auto Detect
          </button>
          <button
            type="button"
            className={settings.durationMode === 'manual' ? 'active' : ''}
            onClick={() => onChange({ ...settings, durationMode: 'manual' })}
            disabled={isExporting}
          >
            Manual
          </button>
        </div>
      </div>

      {settings.durationMode === 'manual' ? (
        <div className="field">
          <label htmlFor="export-duration">Duration (seconds)</label>
          <input
            id="export-duration"
            type="number"
            min="0.5"
            max="120"
            step="0.5"
            value={settings.duration}
            onChange={(e) => onChange({ ...settings, duration: e.target.value })}
            disabled={isExporting}
          />
        </div>
      ) : (
        <p className="help-text">
          Reads <code>window.animationController.duration</code> or CSS/WAAPI timings, falling back to{' '}
          {settings.fallbackDuration}s for infinite loops.
        </p>
      )}

      <div className="field">
        <label htmlFor="export-filename">Output Filename</label>
        <input
          id="export-filename"
          type="text"
          value={settings.filename}
          placeholder="animation"
          onChange={(e) => onChange({ ...settings, filename: e.target.value })}
          disabled={isExporting}
        />
      </div>

      <button
        type="button"
        className="btn-primary"
        onClick={onExport}
        disabled={disabled || isExporting}
      >
        {isExporting ? 'Exporting...' : 'Export to MP4'}
      </button>
    </div>
  );
}
