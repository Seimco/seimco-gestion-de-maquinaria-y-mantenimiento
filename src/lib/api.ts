// Admin session token (signed by the server, valid 12 h). Kept in localStorage
// so a page reload does not log the administrator out.
const STORAGE_KEY = 'seimco_admin_token';

function readStoredToken(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

let inMemoryLocalToken: string | null = readStoredToken();

export function hasStoredAuthToken(): boolean {
  return Boolean(inMemoryLocalToken);
}

export function setLocalAuthToken(token: string | null) {
  inMemoryLocalToken = token;
  try {
    if (token) localStorage.setItem(STORAGE_KEY, token);
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage unavailable (private mode): keep the token in memory only
  }
}

export function clearAllAuthTokens() {
  setLocalAuthToken(null);
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    requireAuth?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (options.requireAuth !== false && inMemoryLocalToken) {
    headers['Authorization'] = `Bearer ${inMemoryLocalToken}`;
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw Object.assign(new Error((data as { error?: string }).error || `Error HTTP ${res.status}`), {
      status: res.status,
    });
  }
  return data as T;
}
