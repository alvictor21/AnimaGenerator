import React, { useEffect, useMemo, useRef, useState } from 'react';

function injectPreviewHelpers(html) {
  if (!html || !html.trim()) return '';
  const hasBaseTag = /<base\b/i.test(html);
  const assetsBaseHref =
    typeof window !== 'undefined' ? `${window.location.origin}/api/uploads/assets/` : '/api/uploads/assets/';
  const baseTag = hasBaseTag ? '' : `<base href="${assetsBaseHref}">\n`;

  const errorTrapScript = `${baseTag}<script>
window.addEventListener('error', function(e) {
  try {
    window.parent.postMessage({ type: 'studio-preview-error', message: e.message || 'Runtime error in HTML' }, '*');
  } catch (_) {}
});
window.addEventListener('unhandledrejection', function(e) {
  try {
    var msg = (e.reason && (e.reason.message || String(e.reason))) || 'Unhandled promise rejection';
    window.parent.postMessage({ type: 'studio-preview-error', message: msg }, '*');
  } catch (_) {}
});
</script>`;

  if (/<head[^>]*>/i.test(html)) {
    return html.replace(/<head[^>]*>/i, (match) => `${match}\n${errorTrapScript}`);
  }
  return `${errorTrapScript}\n${html}`;
}

export default function LivePreview({ html, width, height, previewKey, onRefresh }) {
  const stageRef = useRef(null);
  const [stageSize, setStageSize] = useState({ width: 640, height: 360 });
  const [previewError, setPreviewError] = useState(null);

  useEffect(() => {
    setPreviewError(null);
  }, [html, previewKey]);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width: w, height: h } = entry.contentRect;
        setStageSize({ width: Math.max(100, w - 32), height: Math.max(100, h - 32) });
      }
    });

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    function handleMessage(event) {
      if (event.data && event.data.type === 'studio-preview-error') {
        setPreviewError(event.data.message);
      }
    }
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, []);

  const scale = useMemo(() => {
    if (!width || !height) return 1;
    return Math.min(stageSize.width / width, stageSize.height / height, 1);
  }, [stageSize.width, stageSize.height, width, height]);

  const scaledWidth = Math.round(width * scale);
  const scaledHeight = Math.round(height * scale);

  const srcDoc = useMemo(() => injectPreviewHelpers(html), [html]);

  return (
    <section className="panel">
      <div className="panel-header">
        <span className="panel-title">Live Preview</span>
        <div className="panel-actions">
          <div className="preview-toolbar-meta">
            <span>
              {width} × {height}
            </span>
            <span>•</span>
            <span>{Math.round(scale * 100)}%</span>
          </div>
          <button type="button" onClick={onRefresh} disabled={!html.trim()}>
            Refresh
          </button>
        </div>
      </div>

      <div className="preview-stage" ref={stageRef}>
        {html.trim() ? (
          <div
            className="preview-frame-wrapper"
            style={{ width: `${scaledWidth}px`, height: `${scaledHeight}px` }}
          >
            <iframe
              key={`${previewKey}-${width}x${height}`}
              title="HTML Animation Preview"
              className="preview-iframe"
              sandbox="allow-scripts"
              srcDoc={srcDoc}
              style={{
                width: `${width}px`,
                height: `${height}px`,
                transform: `scale(${scale})`
              }}
            />
          </div>
        ) : (
          <div className="preview-empty">
            Paste a standalone HTML document and click <strong>Run Preview</strong>.
          </div>
        )}

        {previewError && (
          <div className="preview-error-banner" role="alert">
            <span>Preview Error: {previewError}</span>
            <button type="button" onClick={() => setPreviewError(null)}>
              Dismiss
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
