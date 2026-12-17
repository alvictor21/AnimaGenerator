import React from 'react';

export default function Header({ backendStatus, activeExportStatus, onOpenSettings }) {
  let dotClass = 'offline';
  let statusText = 'Backend Disconnected';

  if (activeExportStatus && ['queued', 'rendering', 'capturing', 'encoding'].includes(activeExportStatus)) {
    dotClass = 'busy';
    statusText = `Exporting (${activeExportStatus})`;
  } else if (backendStatus === 'online') {
    dotClass = 'online';
    statusText = 'Engine Ready';
  } else if (backendStatus === 'checking') {
    dotClass = 'busy';
    statusText = 'Connecting...';
  }

  return (
    <header className="app-header">
      <div className="header-brand">
        <div className="header-logo" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2">
            <polygon points="5 3 19 12 5 21 5 3" />
          </svg>
        </div>
        <div className="header-brand-text">
          <span className="header-title">Anigent</span>
          <span className="header-subtitle">
            Animation Generator Agent <span className="header-divider">|</span> by alvictor21 a.k.a Adnan Alvictor
          </span>
        </div>
      </div>

      <div className="header-right">
        <div className="status-pill" title="Backend engine connection status">
          <span className={`status-dot ${dotClass}`} />
          <span>{statusText}</span>
        </div>
        <button type="button" onClick={onOpenSettings}>
          Settings
        </button>
      </div>
    </header>
  );
}
