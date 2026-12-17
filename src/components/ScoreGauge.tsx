import { useEffect, useRef, useState } from 'react';
import { formatDuration } from '@/lib/format';
import { bandForScore } from '@shared/scoring';
import { toxicityToScore } from '@shared/communication';
import type { TensionTrend } from '@shared/types';

function useAnimatedNumber(value: number): number {
  const [display, setDisplay] = useState(value);
  const displayRef = useRef(value);
  displayRef.current = display;

  useEffect(() => {
    const from = displayRef.current;
    if (from === value) return;
    const start = performance.now();
    const duration = 650;
    let raf = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = from + (value - from) * eased;
      setDisplay(next);
      if (progress < 1) raf = requestAnimationFrame(tick);
      else setDisplay(value);
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return display;
}

interface ScoreGaugeProps {
  toxicity: number;
  peakToxicity: number;
  tension: number;
  tensionTrend: TensionTrend;
  color: string;
  styleLabel: string;
  ambiguityRatio: number;
  confidenceMean: number;
  analyzedCount: number;
  listening: boolean;
  elapsedMs: number;
}

const RADIUS = 106;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

function trendSymbol(trend: TensionTrend): string {
  if (trend === 'rising') return '↑';
  if (trend === 'falling') return '↓';
  if (trend === 'stable') return '→';
  return '·';
}

export function ScoreGauge({
  toxicity,
  peakToxicity,
  tension,
  tensionTrend,
  color,
  styleLabel,
  ambiguityRatio,
  confidenceMean,
  analyzedCount,
  listening,
  elapsedMs,
}: ScoreGaugeProps) {
  const animated = useAnimatedNumber(toxicity);
  const progress = Math.min(10, Math.max(1, toxicity)) / 10;
  const offset = CIRCUMFERENCE * (1 - progress);
  const band = bandForScore(toxicityToScore(toxicity));

  const ticks = Array.from({ length: 60 }, (_, index) => {
    const angle = (index / 60) * 2 * Math.PI - Math.PI / 2;
    const inner = 122;
    const outer = 128;
    const active = (index / 60) * 10 <= toxicity;
    return {
      x1: 140 + Math.cos(angle) * inner,
      y1: 140 + Math.sin(angle) * inner,
      x2: 140 + Math.cos(angle) * outer,
      y2: 140 + Math.sin(angle) * outer,
      active,
    };
  });

  return (
    <section className="panel flex h-full flex-col overflow-hidden">
      <div className="panel-header">
        <div>
          <p className="eyebrow">Tossicità contestuale</p>
          <p className="mt-1 text-[11px] text-mist-500">Scala 1–10 · significato e contesto</p>
        </div>
        <span className="chip">
          <span
            className={`h-1.5 w-1.5 rounded-full ${listening ? 'animate-pulse-soft' : ''}`}
            style={{ backgroundColor: color }}
          />
          {analyzedCount > 0 ? styleLabel : 'in attesa'}
        </span>
      </div>

      <div className="flex flex-1 flex-col items-center px-5 pb-5 pt-3">
        <div className="relative w-full max-w-[280px]">
          <svg
            viewBox="0 0 280 280"
            className="w-full"
            role="img"
            aria-label={`Tossicità ${toxicity.toFixed(1)} su 10`}
          >
            <defs>
              <filter id="gauge-glow" x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="7" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {ticks.map((tick, index) => (
              <line
                key={index}
                x1={tick.x1}
                y1={tick.y1}
                x2={tick.x2}
                y2={tick.y2}
                stroke={tick.active ? color : '#242b35'}
                strokeWidth="1.4"
                strokeLinecap="round"
                opacity={tick.active ? 0.75 : 0.7}
              />
            ))}

            <circle
              cx="140"
              cy="140"
              r={RADIUS}
              fill="none"
              stroke="#171d25"
              strokeWidth="13"
            />
            <circle
              cx="140"
              cy="140"
              r={RADIUS}
              fill="none"
              stroke={color}
              strokeWidth="13"
              strokeLinecap="round"
              strokeDasharray={CIRCUMFERENCE}
              strokeDashoffset={offset}
              transform="rotate(-90 140 140)"
              filter="url(#gauge-glow)"
              style={{
                transition: 'stroke-dashoffset 900ms cubic-bezier(0.22,1,0.36,1), stroke 500ms ease',
              }}
            />

            <circle cx="140" cy="140" r="86" fill="rgba(255,255,255,0.015)" stroke="rgba(255,255,255,0.05)" />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center pb-1">
            <span
              className="font-display text-[58px] font-semibold leading-none tracking-tight tabular-nums svg-number"
              style={{ color }}
            >
              {animated.toFixed(1)}
            </span>
            <span className="mt-1 font-display text-[10px] font-medium uppercase tracking-[0.3em] text-mist-500">
              su 10
            </span>
            <span
              className="mt-3 max-w-[160px] text-center font-display text-[12px] font-semibold leading-tight"
              style={{ color }}
            >
              {band.label}
            </span>
          </div>
        </div>

        <p className="mt-1 min-h-[34px] max-w-[300px] text-center text-[11.5px] leading-relaxed text-mist-400">
          {band.description}
        </p>

        <div className="mt-4 grid w-full grid-cols-3 gap-2">
          <div className="stat-card text-center">
            <p className="text-[9px] font-medium uppercase tracking-wider text-mist-500">Analizzate</p>
            <p className="mt-1 font-display text-lg font-semibold tabular-nums text-white">{analyzedCount}</p>
          </div>
          <div className="stat-card text-center">
            <p className="text-[9px] font-medium uppercase tracking-wider text-mist-500">Picco</p>
            <p className="mt-1 font-display text-lg font-semibold tabular-nums text-white">
              {peakToxicity.toFixed(1)}
            </p>
          </div>
          <div className="stat-card text-center">
            <p className="text-[9px] font-medium uppercase tracking-wider text-mist-500">Tensione</p>
            <p className="mt-1 font-display text-lg font-semibold tabular-nums text-white">
              {tension.toFixed(1)}
              <span className="ml-1 text-[11px] text-mist-500">{trendSymbol(tensionTrend)}</span>
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-[10px] text-mist-600">
          <span>Confidenza media {Math.round(confidenceMean * 100)}%</span>
          <span>·</span>
          <span>
            {ambiguityRatio > 0
              ? `${Math.round(ambiguityRatio * 100)}% frasi ambigue`
              : 'Nessuna frase ambigua'}
          </span>
          <span>·</span>
          <span>{analyzedCount > 0 ? formatDuration(elapsedMs) : 'Nessuna analisi'}</span>
        </div>
      </div>
    </section>
  );
}
