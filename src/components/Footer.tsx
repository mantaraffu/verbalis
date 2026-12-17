import { Shield, Waves } from 'lucide-react';

interface FooterProps {
  onPrivacy: () => void;
  onScoring: () => void;
}

export function Footer({ onPrivacy, onScoring }: FooterProps) {
  return (
    <footer className="mt-7 border-t border-white/[0.06]">
      <div className="mx-auto flex max-w-[1500px] flex-col gap-3 px-3 py-5 text-[10px] text-mist-600 sm:flex-row sm:items-center sm:justify-between sm:px-5 lg:px-8">
        <p className="flex items-start gap-1.5 leading-relaxed">
          <Waves className="mt-px h-3 w-3 shrink-0 text-mist-600" />
          VERBALIS analizza il contenuto linguistico, non la persona. I punteggi non sono una misura
          scientifica, una diagnosi o un giudizio sulla personalità.
        </p>
        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={onPrivacy}
            className="inline-flex items-center gap-1.5 transition hover:text-mist-300"
          >
            <Shield className="h-3 w-3" />
            Privacy
          </button>
          <span className="h-3 w-px bg-white/[0.08]" />
          <button type="button" onClick={onScoring} className="transition hover:text-mist-300">
            Metodo di scoring
          </button>
          <span className="h-3 w-px bg-white/[0.08]" />
          <span className="font-mono text-[9px] text-mist-600">v1.0</span>
        </div>
      </div>
    </footer>
  );
}
