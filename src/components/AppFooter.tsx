export const APP_VERSION = 'v1.0';

interface AppFooterProps {
  /** 'light' for gray/white backgrounds, 'dark' for the black login screen */
  tone?: 'light' | 'dark';
  className?: string;
}

export function AppFooter({ tone = 'light', className = '' }: AppFooterProps) {
  const year = new Date().getFullYear();
  const color = tone === 'dark' ? 'text-zinc-500' : 'text-zinc-400';
  return (
    <footer
      className={`text-center text-[11px] leading-relaxed ${color} ${className}`}
      style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
    >
      <span className="whitespace-nowrap">© {year} SEIMCO</span>
      <span className="mx-1.5">·</span>
      <span className="whitespace-nowrap">Machinery &amp; Maintenance Management</span>
      <span className="hidden sm:inline mx-1.5">·</span>
      <br className="sm:hidden" />
      <span className="whitespace-nowrap">Development: CIMA Systems</span>
      <span className="mx-1.5">·</span>
      <span className="whitespace-nowrap">{APP_VERSION}</span>
    </footer>
  );
}
