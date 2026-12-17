import { useMemo } from 'react';
import {
  Area,
  CartesianGrid,
  ComposedChart,
  Line,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Activity } from 'lucide-react';
import type { Segment } from '@shared/types';
import { BANDS, bandForScore } from '@shared/scoring';
import {
  STYLE_META,
  computeTensionTimeline,
  toxicityToScore,
} from '@shared/communication';
import { formatClock } from '@/lib/format';

interface ChartPoint {
  label: string;
  seconds: number;
  sentence: number;
  conversation: number;
  tension: number;
  text: string;
  style: string;
  ambiguous: boolean;
  confidence: number;
  color: string;
}

const BAND_AREAS = [
  { y1: 1, y2: 2, fill: '#2FD8A8', opacity: 0.035 },
  { y1: 2, y2: 4, fill: '#F4C95D', opacity: 0.04 },
  { y1: 4, y2: 6, fill: '#F59E5B', opacity: 0.045 },
  { y1: 6, y2: 8, fill: '#F0654E', opacity: 0.05 },
  { y1: 8, y2: 10, fill: '#E23D5A', opacity: 0.055 },
];

function ChartTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: { payload: ChartPoint }[];
}) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="max-w-[260px] rounded-lg border border-white/10 bg-ink-900/95 p-2.5 shadow-xl backdrop-blur">
      <p className="font-mono text-[9px] text-mist-500">t = {point.label}</p>
      <p className="mt-1 line-clamp-2 text-[11px] leading-snug text-mist-200">{point.text}</p>
      <p className="mt-1.5 text-[9.5px] text-mist-400">
        Stile: <span className="text-mist-200">{point.style}</span>
        {point.ambiguous ? ' · ambiguo' : ''} · conf. {Math.round(point.confidence * 100)}%
      </p>
      <div className="mt-2 space-y-1 text-[10px]">
        <div className="flex items-center justify-between gap-4">
          <span className="text-mist-500">Tossicità frase</span>
          <span className="font-mono font-semibold tabular-nums" style={{ color: point.color }}>
            {point.sentence.toFixed(1)}/10
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-mist-500">Media conversazione</span>
          <span className="font-mono font-semibold tabular-nums text-white">
            {point.conversation.toFixed(1)}/10
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-mist-500">Tensione</span>
          <span className="font-mono font-semibold tabular-nums text-toxic-caution">
            {point.tension.toFixed(1)}/10
          </span>
        </div>
      </div>
    </div>
  );
}

export function TimelineChart({ segments }: { segments: Segment[] }) {
  const analyzed = useMemo(
    () =>
      segments.filter(
        (segment): segment is Segment & { analysis: NonNullable<Segment['analysis']> } =>
          Boolean(segment.analysis)
      ),
    [segments]
  );

  const tensionValues = useMemo(
    () => computeTensionTimeline(analyzed.map((segment) => segment.analysis)),
    [analyzed]
  );

  const data = useMemo<ChartPoint[]>(() => {
    let weightSum = 0;
    let weightedToxicity = 0;
    return analyzed.map((segment, index) => {
      const analysis = segment.analysis;
      const weight = 0.5 + 0.5 * Math.min(1, Math.max(0, analysis.confidence));
      weightSum += weight;
      weightedToxicity += analysis.toxicity * weight;
      const conversation = weightedToxicity / Math.max(1, weightSum);
      return {
        label: formatClock(segment.startMs / 1000),
        seconds: Math.round(segment.startMs / 1000),
        sentence: analysis.toxicity,
        conversation,
        tension: tensionValues[index]?.value ?? 1,
        text: segment.text,
        style: STYLE_META[analysis.primaryStyle].short,
        ambiguous: analysis.ambiguity,
        confidence: analysis.confidence,
        color: bandForScore(toxicityToScore(analysis.toxicity)).color,
      };
    });
  }, [analyzed, tensionValues]);

  const finalColor = useMemo(() => {
    const last = data[data.length - 1];
    return bandForScore(toxicityToScore(last?.conversation ?? 1)).color;
  }, [data]);

  const renderDot = (props: { cx?: number; cy?: number; payload?: ChartPoint }) => {
    const { cx, cy, payload } = props;
    if (cx === undefined || cy === undefined || !payload) return <g />;
    return (
      <circle
        cx={cx}
        cy={cy}
        r={payload.sentence >= 5 ? 3.2 : 2.2}
        fill="#0B0D10"
        stroke={payload.color}
        strokeWidth={1.6}
      />
    );
  };

  return (
    <section className="panel overflow-hidden">
      <div className="panel-header flex-wrap">
        <div>
          <p className="eyebrow">Andamento di tossicità e tensione</p>
          <p className="mt-1 text-[11px] text-mist-500">
            Tossicità per frase, media cumulativa e tensione contestuale (scala 1–10)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[9.5px] text-mist-500">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-[#6E7A8A]" />
            Frase
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full" style={{ backgroundColor: finalColor }} />
            Media conversazione
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 rounded-full bg-toxic-caution" />
            Tensione
          </span>
        </div>
      </div>

      <div className="h-[240px] w-full px-2 pb-3 pt-4 sm:px-4">
        {data.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Activity className="h-5 w-5 text-mist-600" />
            <p className="text-[11px] text-mist-500">
              Il grafico si popola man mano che le frasi vengono analizzate.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={data} margin={{ top: 4, right: 8, left: -22, bottom: 0 }}>
              <defs>
                <linearGradient id="conversationArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={finalColor} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={finalColor} stopOpacity={0.01} />
                </linearGradient>
              </defs>

              {BAND_AREAS.map((area) => (
                <ReferenceArea
                  key={area.y1}
                  y1={area.y1}
                  y2={area.y2}
                  fill={area.fill}
                  fillOpacity={area.opacity}
                  ifOverflow="extendDomain"
                />
              ))}
              <ReferenceLine
                y={5}
                stroke="rgba(240,101,78,0.35)"
                strokeDasharray="3 4"
                ifOverflow="extendDomain"
              />

              <CartesianGrid
                vertical={false}
                stroke="rgba(255,255,255,0.055)"
                strokeDasharray="3 4"
              />
              <XAxis
                dataKey="label"
                tick={{ fill: '#6B7686', fontSize: 9 }}
                tickLine={false}
                axisLine={{ stroke: 'rgba(255,255,255,0.07)' }}
                minTickGap={26}
              />
              <YAxis
                domain={[1, 10]}
                ticks={[1, 2, 4, 6, 8, 10]}
                tick={{ fill: '#6B7686', fontSize: 9 }}
                tickLine={false}
                axisLine={false}
                width={44}
              />
              <Tooltip
                content={<ChartTooltip />}
                cursor={{ stroke: 'rgba(255,255,255,0.18)', strokeDasharray: '3 3' }}
              />

              <Area
                type="monotone"
                dataKey="conversation"
                stroke={finalColor}
                strokeWidth={2}
                fill="url(#conversationArea)"
                animationDuration={550}
                dot={false}
                activeDot={{ r: 3, fill: finalColor, stroke: '#0B0D10', strokeWidth: 2 }}
              />
              <Line
                type="monotone"
                dataKey="sentence"
                stroke="#6E7A8A"
                strokeWidth={1.25}
                strokeDasharray="4 4"
                dot={renderDot as never}
                activeDot={{ r: 3, fill: '#F2F5F8', stroke: '#0B0D10', strokeWidth: 2 }}
                animationDuration={450}
              />
              <Line
                type="monotone"
                dataKey="tension"
                stroke="#F4C95D"
                strokeWidth={1.5}
                dot={false}
                activeDot={{ r: 3, fill: '#F4C95D', stroke: '#0B0D10', strokeWidth: 2 }}
                animationDuration={500}
              />
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {BANDS.map((band) => (
            <span key={band.key} className="inline-flex items-center gap-1 text-[9px] text-mist-600">
              <span className="h-1 w-1 rounded-full" style={{ backgroundColor: band.color }} />
              {band.short}
            </span>
          ))}
        </div>
        <span className="text-[9px] text-mist-600">
          La linea tratteggiata segna la soglia di attenzione (5/10). La tensione misura l&apos;accumulo,
          non la gravità della singola frase.
        </span>
      </div>
    </section>
  );
}
