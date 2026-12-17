import React from 'react';
import { RESOLUTION_OPTIONS } from './ExportSettings.jsx';

export default function ImageExportSettings({
  settings,
  onChange,
  onExport,
  disabled,
  isExporting
}) {
  const resolutionValue = `${settings.width}x${settings.height}`;
  const formatLabel = settings.format === 'jpg' ? 'JPG' : 'PNG';

  const handleResolutionChange = (e) => {
    const [w, h] = e.target.value.split('x').map(Number);
    onChange({ ...settings, width: w, height: h });
  };

  return (
    <div className="section-card">
      <div className="section-card-title">Image Export Settings</div>

      <div className="field">
        <label htmlFor="image-export-resolution">Resolution</label>
        <select
          id="image-export-resolution"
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
        <label>Image Format</label>
        <div className="segmented" role="group" aria-label="Image format">
          <button
            type="button"
            className={settings.format === 'png' ? 'active' : ''}
            onClick={() => onChange({ ...settings, format: 'png' })}
            disabled={isExporting}
          >
            PNG (.png)
          </button>
          <button
            type="button"
            className={settings.format === 'jpg' ? 'active' : ''}
            onClick={() => onChange({ ...settings, format: 'jpg' })}
            disabled={isExporting}
          >
            JPG (.jpg)
          </button>
        </div>
      </div>

      {settings.format === 'jpg' && (
        <div className="field">
          <div className="quality-header">
            <label htmlFor="image-export-quality">JPG Quality</label>
            <span className="quality-value">{settings.quality}%</span>
          </div>
          <input
            id="image-export-quality"
            type="range"
            min="60"
            max="100"
            step="1"
            value={settings.quality}
            onChange={(e) => onChange({ ...settings, quality: Number(e.target.value) })}
            disabled={isExporting}
          />
        </div>
      )}

      <p className="help-text">
        Captures the pasted HTML at {settings.width} × {settings.height} using headless Chromium and exports as {formatLabel}.
      </p>

      <div className="field">
        <label htmlFor="image-export-filename">Output Filename</label>
        <input
          id="image-export-filename"
          type="text"
          value={settings.filename}
          placeholder="image"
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
        {isExporting ? `Rendering ${formatLabel}...` : `Export to ${formatLabel}`}
      </button>
    </div>
  );
}
