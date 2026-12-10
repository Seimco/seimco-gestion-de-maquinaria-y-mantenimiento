import { FormEvent, useState } from 'react';
import { ClipboardCheck, Eye, EyeOff, FileText, Lock, Mail, QrCode, Shield, Wrench } from 'lucide-react';
import { apiRequest, setLocalAuthToken } from '../lib/api.ts';
import { AppFooter } from './AppFooter.tsx';
import { AdminUser } from '../types.ts';
import loginHero from '../assets/images/equip_loader_wheel_1796778923828.jpg';

const INPUT =
  'w-full h-11 pl-10 pr-3 text-sm text-zinc-900 bg-white border border-zinc-300 rounded-lg placeholder:text-zinc-400 focus:outline-none focus:ring-4 focus:ring-red-600/10 focus:border-red-600 transition';

const FEATURES = [
  { icon: QrCode, label: 'Fichas técnicas con código QR' },
  { icon: ClipboardCheck, label: 'Control de mantención preventiva' },
  { icon: FileText, label: 'Informes de servicio en PDF' },
];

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
  const [showPassword, setShowPassword] = useState(false);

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
    <div className="min-h-dvh bg-zinc-950 flex flex-col lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      {/* Brand panel: machinery photo (top banner on mobile, left half on desktop) */}
      <aside className="relative shrink-0 h-60 sm:h-72 lg:h-auto lg:min-h-dvh overflow-hidden">
        <img
          src={loginHero}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover object-[35%_center] scale-105"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-zinc-950 via-zinc-950/70 to-zinc-950/30" />
        <div className="absolute inset-0 bg-gradient-to-r from-red-950/50 via-transparent to-transparent mix-blend-multiply" />
        <div className="absolute inset-x-0 top-0 h-1 bg-red-700" />

        <div className="relative h-full flex flex-col justify-between p-6 pb-12 sm:p-8 sm:pb-14 lg:p-12 text-white">
          <div className="flex items-center gap-3.5 lg:gap-4">
            <div className="w-12 h-12 lg:w-16 lg:h-16 rounded-xl bg-red-700 shadow-lg shadow-red-950/40 flex items-center justify-center">
              <Wrench className="w-6 h-6 lg:w-8 lg:h-8" />
            </div>
            <div>
              <div className="font-display font-extrabold text-[1.75rem] lg:text-4xl tracking-wide leading-none">SEIMCO</div>
              <div className="text-xs lg:text-sm text-zinc-300 mt-1.5 tracking-[0.2em] uppercase">Engineer Group</div>
            </div>
          </div>

          <div className="max-w-lg">
            <h2 className="font-display font-bold text-[1.6rem] sm:text-3xl lg:text-[2.6rem] leading-tight">
              Gestión de maquinaria y mantenimiento
            </h2>
            <p className="hidden lg:block mt-4 text-sm text-zinc-300 leading-relaxed max-w-md">
              Controla tu flota, registra cada intervención y anticipa la próxima mantención desde un solo panel.
            </p>
            <ul className="hidden lg:flex flex-col gap-2.5 mt-8">
              {FEATURES.map(({ icon: Icon, label }) => (
                <li key={label} className="flex items-center gap-3 text-sm text-zinc-200">
                  <span className="w-8 h-8 rounded-md bg-white/10 border border-white/15 backdrop-blur-sm flex items-center justify-center">
                    <Icon className="w-4 h-4 text-red-400" />
                  </span>
                  {label}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </aside>

      {/* Form panel */}
      <main className="relative flex-1 flex flex-col lg:min-h-dvh bg-zinc-950 lg:bg-zinc-100">
        <div className="flex-1 flex items-start lg:items-center justify-center px-4 sm:px-8 -mt-6 lg:mt-0 lg:py-12">
          <div className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl shadow-black/30 lg:shadow-xl lg:shadow-zinc-300/50 border border-zinc-200 p-6 sm:p-8 space-y-6">
            {setupMode ? (
              <div className="bg-zinc-50 border border-zinc-200 rounded-lg p-3.5 text-xs text-zinc-700 space-y-1">
                <div className="font-semibold text-zinc-900 flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-red-700" />
                  Configuración Inicial de Administrador
                </div>
                <p>Defina el usuario y contraseña maestro para proteger el acceso de escritura.</p>
              </div>
            ) : (
              <div>
                <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-50 border border-red-100 text-[11px] font-semibold text-red-700">
                  <Lock className="w-3 h-3" />
                  Acceso seguro
                </div>
                <h1 className="mt-3 text-2xl font-bold text-zinc-950">Bienvenido</h1>
                <p className="text-sm text-zinc-500 mt-1">Ingresa con tu correo para acceder al panel.</p>
              </div>
            )}

            {error && (
              <div className="p-3 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg">{error}</div>
            )}

            <form onSubmit={handleCredentialSubmit} className="space-y-4">
              <div>
                <label htmlFor="login-user" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Correo
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-user"
                    type={setupMode ? 'text' : 'email'}
                    required
                    autoComplete={setupMode ? 'username' : 'email'}
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="nombre@empresa.cl"
                    className={INPUT}
                  />
                </div>
              </div>

              {setupMode && (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Nombre Completo</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ej. Manuel Meneses"
                      className={`${INPUT} pl-3`}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 mb-1.5">Correo Electrónico</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="admin@empresa.cl"
                      className={`${INPUT} pl-3`}
                    />
                  </div>
                </>
              )}

              <div>
                <label htmlFor="login-pass" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  Contraseña
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-pass"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete={setupMode ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className={`${INPUT} pr-11`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-md flex items-center justify-center text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100"
                    aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 px-4 text-sm font-semibold text-white bg-red-700 rounded-lg shadow-sm shadow-red-900/30 hover:bg-red-800 active:bg-red-900 disabled:opacity-50 transition-colors"
              >
                {loading
                  ? 'Verificando...'
                  : setupMode
                    ? 'Crear Administrador Maestro y Entrar'
                    : 'Ingresar'}
              </button>
            </form>

            <div className="pt-4 border-t border-zinc-100 flex items-start gap-2.5 text-xs text-zinc-500">
              <QrCode className="w-4 h-4 text-zinc-400 shrink-0 mt-px" />
              <p>Las fichas técnicas públicas se abren directamente escaneando el código QR de cada máquina.</p>
            </div>

            {needsFirstRunSetup && (
              <div className="text-center">
                <button
                  type="button"
                  onClick={() => setSetupMode(!setupMode)}
                  className="text-xs text-zinc-600 hover:text-zinc-900 underline"
                >
                  {setupMode ? 'Ya tengo una clave configurada' : 'Configurar primer administrador local'}
                </button>
              </div>
            )}
          </div>
        </div>

        <AppFooter tone="dark" className="pt-8 px-4 lg:text-zinc-500" />
      </main>
    </div>
  );
}
