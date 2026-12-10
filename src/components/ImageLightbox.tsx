import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';

export interface LightboxImage {
  src: string;
  caption?: string;
}

interface ImageLightboxProps {
  images: LightboxImage[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

/**
 * Full-screen photo viewer: arrows / swipe to move between photos,
 * tap or the zoom button to enlarge, Escape or X to close.
 */
export function ImageLightbox({ images, index, onIndexChange, onClose }: ImageLightboxProps) {
  const [zoomed, setZoomed] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const count = images.length;
  const current = images[Math.min(Math.max(index, 0), count - 1)];

  const go = (delta: number) => {
    if (count < 2) return;
    setZoomed(false);
    onIndexChange((index + delta + count) % count);
  };

  useEffect(() => {
    // Capture phase so Escape closes only the viewer, not the drawer underneath
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onClose();
      } else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index, count, onClose]);

  if (!current) return null;

  return (
    <div
      className="fixed inset-0 z-[90] bg-black/95 flex flex-col select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Visor de fotografías"
      style={{ paddingTop: 'env(safe-area-inset-top)', paddingBottom: 'env(safe-area-inset-bottom)' }}
    >
      {/* Top bar */}
      <div className="flex items-center justify-between gap-3 px-3 sm:px-5 py-3 text-white shrink-0">
        <span className="text-sm font-medium tabular-nums text-zinc-300">
          {count > 1 ? `${index + 1} / ${count}` : ''}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setZoomed((z) => !z)}
            className="p-2.5 rounded-full text-zinc-200 hover:bg-white/10"
            aria-label={zoomed ? 'Alejar' : 'Acercar'}
          >
            {zoomed ? <ZoomOut className="w-5 h-5" /> : <ZoomIn className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="p-2.5 rounded-full text-zinc-200 hover:bg-white/10"
            aria-label="Cerrar visor"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      </div>

      {/* Photo */}
      <div
        className={`relative flex-1 min-h-0 ${zoomed ? 'overflow-auto' : 'overflow-hidden flex items-center justify-center'}`}
        onClick={(e) => {
          if (e.target === e.currentTarget && !zoomed) onClose();
        }}
        onTouchStart={(e) => {
          if (zoomed || e.touches.length !== 1) return;
          touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchEnd={(e) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start || zoomed) return;
          const dx = e.changedTouches[0].clientX - start.x;
          const dy = e.changedTouches[0].clientY - start.y;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
          else if (dy > 90 && Math.abs(dy) > Math.abs(dx)) onClose();
        }}
      >
        <img
          key={current.src}
          src={current.src}
          alt={current.caption || `Fotografía ${index + 1}`}
          referrerPolicy="no-referrer"
          onClick={() => setZoomed((z) => !z)}
          className={
            zoomed
              ? 'max-w-none w-[200%] sm:w-auto sm:max-w-[200%] cursor-zoom-out'
              : 'max-w-full max-h-full object-contain cursor-zoom-in px-2 sm:px-16'
          }
          draggable={false}
        />

        {count > 1 && !zoomed && (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-11 h-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              aria-label="Foto anterior"
            >
              <ChevronLeft className="w-6 h-6" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-11 h-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
              aria-label="Foto siguiente"
            >
              <ChevronRight className="w-6 h-6" />
            </button>
          </>
        )}
      </div>

      {/* Caption + mobile navigation */}
      <div className="shrink-0 px-4 py-3 flex items-center justify-between gap-3 text-white">
        {count > 1 ? (
          <button
            type="button"
            onClick={() => go(-1)}
            className="sm:hidden p-2 rounded-full bg-white/10"
            aria-label="Foto anterior"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        ) : (
          <span className="sm:hidden w-9" />
        )}
        <p className="flex-1 text-center text-sm text-zinc-300 line-clamp-2 min-h-5">{current.caption || ''}</p>
        {count > 1 ? (
          <button
            type="button"
            onClick={() => go(1)}
            className="sm:hidden p-2 rounded-full bg-white/10"
            aria-label="Foto siguiente"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        ) : (
          <span className="sm:hidden w-9" />
        )}
      </div>
    </div>
  );
}
