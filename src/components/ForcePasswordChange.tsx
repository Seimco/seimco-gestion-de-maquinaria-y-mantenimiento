import { FormEvent, useState } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { apiRequest, setLocalAuthToken } from '../lib/api.ts';
import { AdminUser } from '../types.ts';
import { AppFooter } from './AppFooter.tsx';

interface ForcePasswordChangeProps {
  user: AdminUser;
  onDone: (user: AdminUser) => void;
  onLogout: () => void;
}

/** Shown after logging in with a temporary password set by an administrator. */
export function ForcePasswordChange({ user, onDone, onLogout }: ForcePasswordChangeProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    if (password !== confirm) {
      setError('Las contraseñas no coinciden.');
      return;
    }
    setSaving(true);
    try {
      const pwRes = await apiRequest<{ token?: string | null }>('/api/auth/change-password', {
        method: 'POST',
        body: { newPassword: password },
      });
      if (pwRes.token) setLocalAuthToken(pwRes.token);
      onDone({ ...user, mustChangePassword: false });
    } catch (err: any) {
      setError(err.message || 'No se pudo cambiar la contraseña.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-zinc-950 flex flex-col justify-center items-center p-4">
      <div className="w-full max-w-md bg-white rounded-xl border border-zinc-200 shadow-2xl overflow-hidden">
        <div className="bg-red-700 px-6 py-5 text-white flex items-center gap-3">
          <KeyRound className="w-6 h-6 shrink-0" />
          <div>
            <div className="font-display font-bold text-lg">Crea tu contraseña</div>
            <div className="text-xs text-red-100">Hola {user.fullName}, es tu primer ingreso.</div>
          </div>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <p className="text-sm text-zinc-600">
            Entraste con una clave temporal. Elige una contraseña personal para continuar; desde ahora
            entrarás con tu correo o usuario y esta nueva contraseña.
          </p>
          {error && (
            <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">{error}</div>
          )}
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Nueva contraseña</label>
            <input
              type="password"
              required
              minLength={6}
              autoFocus
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-zinc-700 mb-1">Repetir contraseña</label>
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-zinc-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-600/20 focus:border-red-600"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 text-sm font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800 disabled:opacity-50"
          >
            {saving ? 'Guardando...' : 'Guardar y entrar'}
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center justify-center gap-1.5 text-xs text-zinc-500 hover:text-zinc-800"
          >
            <LogOut className="w-3.5 h-3.5" />
            Salir
          </button>
        </form>
      </div>
      <AppFooter tone="dark" className="mt-6 max-w-md" />
    </div>
  );
}
