const API_BASE = '/api';

async function parseJsonResponse(res) {
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detailText = Array.isArray(data.details) ? ` (${data.details.join('; ')})` : '';
    const message = (data.error || data.message || `HTTP ${res.status}`) + detailText;
    const error = new Error(message);
    error.status = res.status;
    error.payload = data;
    throw error;
  }
  return data;
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE}/health`);
  return parseJsonResponse(res);
}

export async function createExportJob(payload) {
  const res = await fetch(`${API_BASE}/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return parseJsonResponse(res);
}

export async function getExportJobStatus(jobId) {
  const res = await fetch(`${API_BASE}/export/${encodeURIComponent(jobId)}/status`);
  return parseJsonResponse(res);
}

export async function cancelExportJob(jobId) {
  const res = await fetch(`${API_BASE}/export/${encodeURIComponent(jobId)}`, {
    method: 'DELETE'
  });
  return parseJsonResponse(res);
}

export function getExportDownloadUrl(jobId) {
  return `${API_BASE}/export/${encodeURIComponent(jobId)}/download`;
}

export async function exportImage(payload) {
  const res = await fetch(`${API_BASE}/export/image`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return parseJsonResponse(res);
}

export function getImageExportDownloadUrl(imageId) {
  return `${API_BASE}/export/image/${encodeURIComponent(imageId)}/download`;
}

export async function uploadHtmlFile({ filename, html }) {
  const res = await fetch(`${API_BASE}/uploads`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ filename, html })
  });
  return parseJsonResponse(res);
}

export async function fetchUploadedFiles() {
  const res = await fetch(`${API_BASE}/uploads`);
  return parseJsonResponse(res);
}

export async function fetchUploadedHtml(filename) {
  const res = await fetch(`${API_BASE}/uploads/${encodeURIComponent(filename)}`);
  return parseJsonResponse(res);
}

export async function deleteUploadedHtml(filename) {
  const res = await fetch(`${API_BASE}/uploads/${encodeURIComponent(filename)}`, {
    method: 'DELETE'
  });
  return parseJsonResponse(res);
}
