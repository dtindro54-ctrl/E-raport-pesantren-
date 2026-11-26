const SESSION_KEY = 'erapor_session_token';
const CSRF_KEY = 'erapor_csrf_token';

export function getSessionToken(): string {
  try {
    return sessionStorage.getItem(SESSION_KEY) || '';
  } catch {
    return '';
  }
}

export function setSessionTokens(sessionToken: string, csrfToken: string) {
  try {
    if (sessionToken) sessionStorage.setItem(SESSION_KEY, sessionToken);
    if (csrfToken) sessionStorage.setItem(CSRF_KEY, csrfToken);
  } catch {
    // ignore storage failures
  }
}

export function setCsrfToken(csrfToken: string) {
  try {
    if (csrfToken) sessionStorage.setItem(CSRF_KEY, csrfToken);
  } catch {
    // ignore
  }
}

export function getCsrfToken(): string {
  try {
    return sessionStorage.getItem(CSRF_KEY) || '';
  } catch {
    return '';
  }
}

export function clearSessionTokens() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(CSRF_KEY);
  } catch {
    // ignore
  }
}

export async function apiFetch<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  const token = getSessionToken();
  const csrf = getCsrfToken();

  if (token) headers.set('X-Session-Token', token);
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET' && method !== 'HEAD' && csrf) {
    headers.set('X-CSRF-Token', csrf);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || 'Terjadi kesalahan pada server.' };
  }

  if (!res.ok) {
    const message = data?.error || `Permintaan gagal (${res.status})`;
    throw new Error(message);
  }

  return data as T;
}

export async function apiDownloadFile(url: string, fallbackFilename: string): Promise<void> {
  const headers = new Headers();
  const token = getSessionToken();
  if (token) headers.set('X-Session-Token', token);

  const res = await fetch(url, {
    headers,
    credentials: 'include',
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || 'Gagal mengunduh berkas.');
  }
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objectUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(objectUrl);
}
