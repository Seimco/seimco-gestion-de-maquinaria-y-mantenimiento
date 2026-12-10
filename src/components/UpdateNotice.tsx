import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';

declare const __BUILD_ID__: string;

const CHECK_EVERY_MS = 5 * 60 * 1000;

/**
 * Shows "Nueva versión disponible" when a newer build has been published.
 * Compares this bundle's build id with /version.json (written on every build).
 */
export function UpdateNotice() {
  const [available, setAvailable] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (import.meta.env.DEV) return;
    let stopped = false;

    async function check() {
      if (stopped || document.visibilityState !== 'visible') return;
      try {
        const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { build?: string };
        if (data.build && data.build !== __BUILD_ID__) {
          setAvailable(true);
          setDismissed(false);
        }
      } catch {
        // offline or blocked: try again later
      }
    }

    const first = window.setTimeout(check, 15000);
    const timer = window.setInterval(check, CHECK_EVERY_MS);
    const onVisible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      stopped = true;
      window.clearTimeout(first);
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, []);

  if (!available || dismissed) return null;

  return (
    <div
      className="fixed inset-x-0 bottom-0 z-[100] flex justify-center px-3 pointer-events-none"
      style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
    >
      <div
        role="status"
        className="pointer-events-auto w-full max-w-md bg-zinc-950 text-white rounded-xl shadow-2xl border border-zinc-800 p-3 pl-4 flex items-center gap-3"
      >
        <span className="w-9 h-9 rounded-lg bg-red-700 flex items-center justify-center shrink-0">
          <RefreshCw className="w-4 h-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold leading-tight">Nueva versión disponible</p>
          <p className="text-xs text-zinc-400 mt-0.5">Actualiza para ver las últimas mejoras.</p>
        </div>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-3.5 py-2 text-sm font-semibold bg-red-700 hover:bg-red-800 rounded-lg shrink-0"
        >
          Actualizar
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="p-1.5 text-zinc-400 hover:text-white rounded-md shrink-0"
          aria-label="Más tarde"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
