import { auth } from './firebase.ts';

type TokenMode = 'none' | 'local' | 'firebase';

let inMemoryLocalToken: string | null = null;
let currentMode: TokenMode = 'none';

export function setLocalAuthToken(token: string | null) {
  inMemoryLocalToken = token;
  currentMode = token ? 'local' : 'none';
}

export function setFirebaseAuthMode(active: boolean) {
  if (active) {
    inMemoryLocalToken = null;
    currentMode = 'firebase';
  } else if (currentMode === 'firebase') {
    currentMode = 'none';
  }
}

export function clearAllAuthTokens() {
  inMemoryLocalToken = null;
  currentMode = 'none';
}

async function getBearerToken(): Promise<string | null> {
  if (currentMode === 'local' && inMemoryLocalToken) {
    return inMemoryLocalToken;
  }
  if (currentMode === 'firebase' && auth.currentUser) {
    return await auth.currentUser.getIdToken();
  }
  if (auth.currentUser) {
    return await auth.currentUser.getIdToken();
  }
  return inMemoryLocalToken;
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

  if (options.requireAuth !== false) {
    const token = await getBearerToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  const res = await fetch(path, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || `Error HTTP ${res.status}`);
  }
  return data as T;
}
