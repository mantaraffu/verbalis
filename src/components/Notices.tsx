import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import type { Notice } from '@/lib/session/SessionEngine';
import { sessionEngine } from '@/hooks/useSession';

const TONES = {
  info: {
    icon: Info,
    color: 'text-sky-300',
    border: 'border-sky-400/25',
    bg: 'bg-sky-400/[0.07]',
  },
  success: {
    icon: CheckCircle2,
    color: 'text-toxic-calm',
    border: 'border-toxic-calm/25',
    bg: 'bg-toxic-calm/[0.07]',
  },
  warn: {
    icon: AlertTriangle,
    color: 'text-toxic-caution',
    border: 'border-toxic-caution/25',
    bg: 'bg-toxic-caution/[0.07]',
  },
  error: {
    icon: XCircle,
    color: 'text-toxic-critical',
    border: 'border-toxic-critical/30',
    bg: 'bg-toxic-critical/[0.08]',
  },
} as const;

export function Notices({ notices }: { notices: Notice[] }) {
  if (notices.length === 0) return null;

  return (
    <div className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[min(92vw,380px)] flex-col gap-2">
      {notices.map((notice) => {
        const tone = TONES[notice.tone];
        const Icon = tone.icon;
        return (
          <div
            key={notice.id}
            className={`pointer-events-auto flex items-start gap-3 rounded-xl border ${tone.border} ${tone.bg} bg-ink-850/95 p-3.5 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.9)] backdrop-blur-md animate-rise`}
            role="status"
          >
            <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${tone.color}`} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-semibold text-white">{notice.title}</p>
              {notice.message ? (
                <p className="mt-0.5 text-xs leading-relaxed text-mist-400">{notice.message}</p>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => sessionEngine.dismissNotice(notice.id)}
              className="-m-1 rounded p-1 text-mist-500 transition-colors hover:text-white"
              aria-label="Chiudi notifica"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
