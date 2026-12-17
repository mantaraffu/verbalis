import { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';
import type { Segment, ToxicityCategory } from '@shared/types';
import { CATEGORY_META } from '@shared/scoring';

export function CategorySummary({ segments }: { segments: Segment[] }) {
  const categories = useMemo(() => {
    const map = new Map<ToxicityCategory, { count: number; total: number }>();
    for (const segment of segments) {
      const analysis = segment.analysis;
      if (!analysis || analysis.toxicity < 5) continue;
      for (const category of analysis.categories) {
        const entry = map.get(category) ?? { count: 0, total: 0 };
        entry.count += 1;
        entry.total += analysis.toxicity;
        map.set(category, entry);
      }
    }
    return [...map.entries()]
      .map(([category, entry]) => ({
        category,
        count: entry.count,
        avgToxicity: Math.round((entry.total / entry.count) * 10) / 10,
      }))
      .sort((a, b) => b.count - a.count || b.avgToxicity - a.avgToxicity);
  }, [segments]);

  const analyzed = segments.filter((segment) => segment.analysis).length;
  const maxCount = Math.max(1, ...categories.map((item) => item.count));

  return (
    <section className="panel overflow-hidden">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Categorie rilevate</p>
          <p className="mt-1 text-[11px] text-mist-500">
            {categories.length > 0
              ? `${categories.reduce((total, item) => total + item.count, 0)} rilevazioni · soglia 5/10`
              : 'Nessuna categoria sopra soglia'}
          </p>
        </div>
        <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/[0.08] bg-white/[0.02]">
          <BarChart3 className="h-3.5 w-3.5 text-mist-400" />
        </div>
      </div>

      <div className="p-4">
        {categories.length === 0 ? (
          <p className="py-4 text-center text-[11.5px] leading-relaxed text-mist-500">
            {analyzed === 0
              ? 'Le categorie compariranno dopo le prime analisi.'
              : 'Nessun linguaggio tossico rilevato: le categorie restano vuote.'}
          </p>
        ) : (
          <div className="space-y-3">
            {categories.map((item) => {
              const meta = CATEGORY_META[item.category];
              return (
                <div key={item.category}>
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: meta.color }}
                      />
                      <span className="truncate text-[11px] font-medium text-mist-200">{meta.label}</span>
                    </div>
                    <span className="shrink-0 font-mono text-[9.5px] tabular-nums text-mist-500">
                      {item.count}× · media {item.avgToxicity}/10
                    </span>
                  </div>
                  <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/[0.05]">
                    <div
                      className="h-full rounded-full transition-all duration-700"
                      style={{
                        width: `${Math.max(6, (item.count / maxCount) * 100)}%`,
                        backgroundColor: meta.color,
                        boxShadow: `0 0 12px ${meta.color}55`,
                      }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="border-t border-white/[0.06] px-4 py-2.5">
        <p className="text-[9.5px] leading-relaxed text-mist-600">
          Una frase può attivare più categorie. Il conteggio considera solo le frasi con tossicità
          contestuale ≥ 5/10.
        </p>
      </div>
    </section>
  );
}
