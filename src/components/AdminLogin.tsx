import { FormEvent, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { Lock, Shield, Wrench } from 'lucide-react';
import { apiRequest, setFirebaseAuthMode, setLocalAuthToken } from '../lib/api.ts';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { AdminUser } from '../types.ts';

interface AdminLoginProps {
  needsFirstRunSetup: boolean;
  onAuthenticated: (user: AdminUser) => void;
}

export function AdminLogin({ needsFirstRunSetup, onAuthenticated }: AdminLoginProps) {
  const [setupMode, setSetupMode] = useState(needsFirstRunSetup);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleCredentialSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (setupMode) {
        const res = await apiRequest<{ token: string; user: AdminUser }>('/api/auth/claim-admin', {
          method: 'POST',
          body: { username, email, fullName, password },
          requireAuth: false,
        });
        setLocalAuthToken(res.token);
        onAuthenticated(res.user);
      } else {
        const res = await apiRequest<{ token: string; user: AdminUser }>('/api/auth/login', {
          method: 'POST',
          body: { username, password },
          requireAuth: false,
        });
        setLocalAuthToken(res.token);
        onAuthenticated(res.user);
      }
    } catch (err: any) {
      setError(err.message || 'No se pudo autenticar.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    setError('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleAuthProvider);
      setFirebaseAuthMode(true);
      const res = await apiRequest<{ user: AdminUser }>('/api/auth/me');
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message || 'No se pudo iniciar sesión con Google.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white rounded-xl border border-zinc-200 shadow-2xl overflow-hidden">
        <div className="bg-red-700 px-6 py-5 text-white flex items-center justify-between">
          <div>
            <div className="font-display font-extrabold text-xl tracking-wide">SEIMCO</div>
            <div className="text-xs text-red-100 mt-0.5">
              Panel Administrativo Maestro de Maquinaria
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-black/20 flex items-center justify-center">
            <Wrench className="w-5 h-5" />
          </div>
        </div>

        <div className="p-6 space-y-5">
          {setupMode ? (
            <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3.5 text-xs text-zinc-700 space-y-1">
              <div className="font-semibold text-zinc-900 flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-red-700" />
                Configuración Inicial de Administrador
              </div>
              <p>
                Defina el usuario y contraseña maestro para proteger el acceso de escritura, o inicie sesión directamente con su cuenta de Google autorizada.
              </p>
            </div>
          ) : (
            <div>
              <h1 className="text-lg font-bold text-zinc-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-red-700" />
                Acceso Exclusivo Administrador
              </h1>
              <p className="text-xs text-zinc-600 mt-1">
                Las fichas técnicas públicas son accesibles directamente mediante el código QR de cada máquina.
              </p>
            </div>
          )}

          {error && (
            <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">
              {error}
            </div>
          )}

          <form onSubmit={handleCredentialSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">
                Usuario Administrador
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ej. admin_seimco"
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
              />
            </div>

            {setupMode && (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Nombre Completo
                  </label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ej. Manuel Meneses"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Correo Electrónico
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@empresa.cl"
                    className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Contraseña</label>
              <input
                type="password"
                required
                autoComplete={setupMode ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50 transition-colors"
            >
              {loading
                ? 'Verificando...'
                : setupMode
                  ? 'Crear Administrador Maestro y Entrar'
                  : 'Ingresar con Usuario y Contraseña'}
            </button>
          </form>

          {needsFirstRunSetup && (
            <div className="text-center">
              <button
                type="button"
                onClick={() => setSetupMode(!setupMode)}
                className="text-xs text-zinc-600 hover:text-zinc-900 underline"
              >
                {setupMode
                  ? 'Ya tengo una clave configurada'
                  : 'Configurar primer administrador local'}
              </button>
            </div>
          )}

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-zinc-200" />
            <span className="shrink mx-3 text-xs text-zinc-400">o acceso corporativo</span>
            <div className="flex-grow border-t border-zinc-200" />
          </div>

          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-medium text-zinc-900 bg-white border border-zinc-300 rounded-lg hover:bg-zinc-50 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
              />
            </svg>
            Ingresar con Google
          </button>
        </div>
      </div>
    </div>
  );
}
