import { useEffect, useState } from 'react';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AdminLogin } from './components/AdminLogin.tsx';
import { ForcePasswordChange } from './components/ForcePasswordChange.tsx';
import { PublicEquipmentSheet } from './components/PublicEquipmentSheet.tsx';
import {
  apiRequest,
  clearAllAuthTokens,
  hasStoredAuthToken,
  setLocalAuthToken,
} from './lib/api.ts';
import { AdminUser } from './types.ts';

function extractQrTokenFromLocation(): string | null {
  const pathMatch = /^\/ficha\/([^/]+)\/?$/.exec(window.location.pathname);
  if (pathMatch?.[1]) {
    return decodeURIComponent(pathMatch[1]);
  }
  const params = new URLSearchParams(window.location.search);
  const qrParam = params.get('qr');
  return qrParam ? qrParam.trim() : null;
}

export default function App() {
  const [routeQrToken, setRouteQrToken] = useState<string | null>(() =>
    extractQrTokenFromLocation()
  );
  const [previewQrToken, setPreviewQrToken] = useState<string | null>(null);

  const [authReady, setAuthReady] = useState(false);
  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState(false);
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  // Saved session could not be checked (no connection / server busy): offer a retry instead of the login
  const [sessionCheckFailed, setSessionCheckFailed] = useState(false);

  useEffect(() => {
    const onPopState = () => {
      setRouteQrToken(extractQrTokenFromLocation());
      setPreviewQrToken(null);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    // Skip admin auth initialization on direct public QR visits
    if (routeQrToken) {
      setAuthReady(true);
      return;
    }

    let active = true;
    apiRequest<{ needsFirstRunSetup: boolean }>('/api/auth/status', { requireAuth: false })
      .then((res) => {
        if (active) setNeedsFirstRunSetup(res.needsFirstRunSetup);
      })
      .catch(() => {});

    // Restore a saved admin session (token kept across page reloads)
    if (hasStoredAuthToken()) {
      apiRequest<{ user: AdminUser; token?: string | null }>('/api/auth/me')
        .then((me) => {
          if (me.token) setLocalAuthToken(me.token); // renewed session (30 days)
          if (active) setAdminUser(me.user);
        })
        .catch((err: { status?: number }) => {
          // Only a real rejection ends the session; a network error or a slow server keeps it
          if (err?.status === 401 || err?.status === 403) {
            clearAllAuthTokens();
            if (active) setAdminUser(null);
          } else if (active) {
            setSessionCheckFailed(true);
          }
        })
        .finally(() => {
          if (active) setAuthReady(true);
        });
    } else {
      setAuthReady(true);
    }

    return () => {
      active = false;
    };
  }, [routeQrToken]);

  function handleLogout() {
    clearAllAuthTokens();
    setAdminUser(null);
    setPreviewQrToken(null);
  }

  // 1. Direct Public QR Digital Sheet Route (/ficha/:qrToken) — strictly isolated & read-only
  if (routeQrToken) {
    return <PublicEquipmentSheet qrToken={routeQrToken} />;
  }

  // 2. Admin in-app preview of a Public QR Digital Sheet
  if (adminUser && previewQrToken) {
    return (
      <PublicEquipmentSheet
        qrToken={previewQrToken}
        onBackToAdmin={() => setPreviewQrToken(null)}
      />
    );
  }

  // 3. Loading gate for Admin Panel
  if (!authReady) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="text-sm font-medium text-zinc-300">Cargando plataforma...</div>
      </div>
    );
  }

  // 4. Saved session kept, but the server could not be reached
  if (!adminUser && sessionCheckFailed && hasStoredAuthToken()) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="w-full max-w-sm text-center space-y-4">
          <p className="text-sm font-medium text-zinc-200">No se pudo conectar con el servidor.</p>
          <p className="text-xs text-zinc-400">Tu sesión sigue guardada. Revisa la conexión a internet y reintenta.</p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 text-sm font-semibold bg-red-700 text-white rounded-lg hover:bg-red-800"
            >
              Reintentar
            </button>
            <button
              type="button"
              onClick={() => {
                clearAllAuthTokens();
                setSessionCheckFailed(false);
              }}
              className="px-4 py-2 text-sm font-medium text-zinc-300 border border-zinc-700 rounded-lg hover:bg-zinc-900"
            >
              Iniciar sesión de nuevo
            </button>
          </div>
        </div>
      </div>
    );
  }

  // 5. Protected Admin Panel or Login
  if (!adminUser) {
    return (
      <AdminLogin
        needsFirstRunSetup={needsFirstRunSetup}
        onAuthenticated={(user) => {
          setAdminUser(user);
          setNeedsFirstRunSetup(false);
        }}
      />
    );
  }

  // 5. First login with a temporary password: choose a personal one
  if (adminUser.mustChangePassword) {
    return (
      <ForcePasswordChange
        user={adminUser}
        onDone={(user) => setAdminUser(user)}
        onLogout={handleLogout}
      />
    );
  }

  return (
    <AdminDashboard
      currentUser={adminUser}
      onUserUpdated={setAdminUser}
      onLogout={handleLogout}
      onPreviewPublicSheet={(token) => setPreviewQrToken(token)}
    />
  );
}
