import React from 'react';
import Editor from '@monaco-editor/react';

export default function CodeEditor({ code, onChange, onClear, onLoadExample, onRunPreview }) {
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

      <div className="editor-container">
        <Editor
          height="100%"
          defaultLanguage="html"
          theme="vs-dark"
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
