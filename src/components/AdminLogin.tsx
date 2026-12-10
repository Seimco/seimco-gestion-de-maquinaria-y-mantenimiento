import { FormEvent, useState } from 'react';
import { Lock, Shield, Wrench } from 'lucide-react';
import { apiRequest, setLocalAuthToken } from '../lib/api.ts';
import { AppFooter } from './AppFooter.tsx';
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
                Defina el usuario y contraseña maestro para proteger el acceso de escritura.
              </p>
            </div>
          ) : (
            <div>
              <h1 className="text-lg font-bold text-zinc-900 flex items-center gap-2">
                <Lock className="w-4 h-4 text-red-700" />
                Acceso al Panel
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
                Correo
              </label>
              <input
                type={setupMode ? 'text' : 'email'}
                required
                autoComplete={setupMode ? 'username' : 'email'}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="nombre@empresa.cl"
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
                  : 'Ingresar'}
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
        </div>
      </div>
      <AppFooter tone="dark" className="mt-6 max-w-md" />
    </div>
  );
}
