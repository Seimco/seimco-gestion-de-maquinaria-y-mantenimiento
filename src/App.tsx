import { useEffect, useState } from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { AdminLogin } from './components/AdminLogin.tsx';
import { PublicEquipmentSheet } from './components/PublicEquipmentSheet.tsx';
import {
  apiRequest,
  clearAllAuthTokens,
  setFirebaseAuthMode,
} from './lib/api.ts';
import { auth } from './lib/firebase.ts';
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

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!active) return;
      if (fbUser) {
        setFirebaseAuthMode(true);
        try {
          const me = await apiRequest<{ user: AdminUser }>('/api/auth/me');
          if (active) setAdminUser(me.user);
        } catch {
          if (active) setAdminUser(null);
        }
      }
      if (active) setAuthReady(true);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [routeQrToken]);

  async function handleLogout() {
    clearAllAuthTokens();
    setAdminUser(null);
    setPreviewQrToken(null);
    try {
      await signOut(auth);
    } catch {
      // ignore if local session only
    }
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

  // 4. Protected Admin Panel or Login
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

  return (
    <AdminDashboard
      currentUser={adminUser}
      onLogout={handleLogout}
      onPreviewPublicSheet={(token) => setPreviewQrToken(token)}
    />
  );
}
