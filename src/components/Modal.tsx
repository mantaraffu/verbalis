import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

const WIDTHS = {
  sm: 'max-w-md',
  md: 'max-w-xl',
  lg: 'max-w-3xl',
  xl: 'max-w-5xl',
  '2xl': 'max-w-6xl',
} as const;

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: keyof typeof WIDTHS;
  closeOnBackdrop?: boolean;
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  icon,
  children,
  footer,
  width = 'lg',
  closeOnBackdrop = true,
}: ModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overflow-y-auto bg-black/70 p-0 backdrop-blur-md animate-fade sm:items-center sm:p-6"
      onMouseDown={(event) => {
        if (closeOnBackdrop && event.target === event.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative my-0 w-full ${WIDTHS[width]} overflow-hidden rounded-t-2xl border border-white/10 bg-ink-850 shadow-[0_40px_120px_-30px_rgba(0,0,0,0.95)] animate-rise sm:my-6 sm:rounded-2xl`}
      >
        <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
        <header className="flex items-start gap-3 border-b border-white/[0.07] px-5 py-4">
          {icon ? (
            <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.03] text-toxic-calm">
              {icon}
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-semibold tracking-tight text-white sm:text-lg">
              {title}
            </h2>
            {subtitle ? <p className="mt-0.5 text-xs leading-relaxed text-mist-400">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="icon-btn shrink-0" aria-label="Chiudi">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="scroll-slim max-h-[calc(100dvh-11rem)] overflow-y-auto px-5 py-5">{children}</div>
        {footer ? (
          <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.07] bg-ink-900/60 px-5 py-3.5">
            {footer}
          </footer>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
