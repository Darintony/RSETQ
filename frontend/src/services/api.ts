const API_BASE = import.meta.env.VITE_API_BASE_URL || '/api/v1';

export function getToken(): string | null {
  return localStorage.getItem('rsetq_token');
}

export function setToken(token: string | null): void {
  if (token) {
    localStorage.setItem('rsetq_token', token);
  } else {
    localStorage.removeItem('rsetq_token');
  }
}

export class ApiError extends Error {
  status: number;
  detail: any;

  constructor(status: number, message: string, detail?: any) {
    super(message);
    this.status = status;
    this.detail = detail;
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }

  if (!res.ok) {
    const msg =
      typeof data?.detail === 'string'
        ? data.detail
        : data?.detail?.message || `Request failed (${res.status})`;
    throw new ApiError(res.status, msg, data?.detail);
  }

  return data as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'POST',
      body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined,
    }),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, {
      method: 'PUT',
      body: body !== undefined ? JSON.stringify(body) : undefined,
    }),
  uploadPdf: (file: File, guestSessionToken?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    if (guestSessionToken) fd.append('guest_session_token', guestSessionToken);
    return request<{
      document_id: string;
      filename: string;
      page_count: number;
      file_size_bytes: number;
      sha256_hash: string;
      is_encrypted: boolean;
      guest_session_token?: string | null;
    }>('/documents/upload', { method: 'POST', body: fd });
  },
  documentContentUrl: (docId: string, guestSessionToken?: string) => {
    const q = guestSessionToken ? `?guest_session_token=${encodeURIComponent(guestSessionToken)}` : '';
    return `${API_BASE}/documents/${docId}/content${q}`;
  },
  fetchProtectedPdfBlob: async (docId: string, guestSessionToken?: string): Promise<Blob> => {
    const token = getToken();
    const headers: Record<string, string> = {};
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const q = guestSessionToken ? `?guest_session_token=${encodeURIComponent(guestSessionToken)}` : '';
    const res = await fetch(`${API_BASE}/documents/${docId}/content${q}`, { headers });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Could not load PDF preview.');
    }
    return await res.blob();
  },
  exportShopCsvUrl: (shopId: string) => `${API_BASE}/shops/${shopId}/analytics/csv`,
};

export function createWebSocketUrl(channel: string): string {
  const wsEnv = import.meta.env.VITE_WS_BASE_URL;
  if (wsEnv) {
    return `${wsEnv}/${channel}`;
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${proto}//${window.location.host}/api/v1/ws/${channel}`;
}
