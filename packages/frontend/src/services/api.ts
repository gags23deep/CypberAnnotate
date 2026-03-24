/**
 * Lightweight API client for CyberAnnotate backend.
 * Uses fetch — no extra dependency needed.
 */

const API_BASE = '/api/v1';

function getToken(): string | null {
  return localStorage.getItem('cyberannotate_token');
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(init?.headers as Record<string, string> || {}),
  };

  const res = await fetch(`${API_BASE}${path}`, { ...init, headers });

  if (!res.ok) {
    const body = await res.json().catch(() => ({ message: res.statusText }));
    throw new Error(body.message || `Request failed: ${res.status}`);
  }

  return res.json();
}

// ── Documents ─────────────────────────────────────────────────────────────

export const documentsApi = {
  list: (courseId: string) => request<any[]>(`/courses/${courseId}/documents`),
  get: (id: string) => request<any>(`/documents/${id}`),
  create: (courseId: string, data: any) =>
    request<any>(`/courses/${courseId}/documents`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  createWebSnapshot: (courseId: string, url: string, title: string) =>
    request<any>(`/courses/${courseId}/documents/web-snapshot`, {
      method: 'POST',
      body: JSON.stringify({ url, title }),
    }),
};

// ── Annotations ───────────────────────────────────────────────────────────

export const annotationsApi = {
  list: (docId: string, params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any>(`/documents/${docId}/annotations${qs}`);
  },
  get: (id: string) => request<any>(`/annotations/${id}`),
  create: (docId: string, data: any) =>
    request<any>(`/documents/${docId}/annotations`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    request<any>(`/annotations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    request<any>(`/annotations/${id}`, { method: 'DELETE' }),
  reply: (parentId: string, data: any) =>
    request<any>(`/annotations/${parentId}/reply`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  resolve: (id: string) =>
    request<any>(`/annotations/${id}/resolve`, { method: 'POST' }),
};

// ── Mentions ──────────────────────────────────────────────────────────────

export const mentionsApi = {
  search: (courseId: string, query: string) =>
    request<any[]>(`/courses/${courseId}/mentions?q=${encodeURIComponent(query)}`),
};
