import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FlaskConical, RotateCcw, ShieldCheck } from 'lucide-react';
import { useSession, sessionEngine } from '@/hooks/useSession';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { ScoreGauge } from '@/components/ScoreGauge';
import { ControlPanel } from '@/components/ControlPanel';
import { TranscriptPanel } from '@/components/TranscriptPanel';
import { AnalysisPanel } from '@/components/AnalysisPanel';
import { CommunicationPanel } from '@/components/CommunicationPanel';
import { HardwarePanel } from '@/components/HardwarePanel';
import { CategorySummary } from '@/components/CategorySummary';
import { TimelineChart } from '@/components/TimelineChart';
import { ReportModal } from '@/components/ReportModal';
import { ConsentModal } from '@/components/ConsentModal';
import { PrivacyModal } from '@/components/PrivacyModal';
import { ScoringModal } from '@/components/ScoringModal';
import { SourcesModal, type SourcesTab } from '@/components/SourcesModal';
import { Notices } from '@/components/Notices';
import { STYLE_META, toxicityToScore } from '@shared/communication';
import { bandForScore } from '@shared/scoring';
import type { SessionSummary } from '@shared/types';

export default function App() {
  const snapshot = useSession();
  const { conversation, phase, sourceMode, consent, health, healthError } = snapshot;

  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [sourcesTab, setSourcesTab] = useState<SourcesTab>('audio');
  const [consentOpen, setConsentOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const [scoringOpen, setScoringOpen] = useState(false);

  const lastReport = useRef<SessionSummary | null>(null);

  useEffect(() => {
    const report = snapshot.report;
    if (report && report !== lastReport.current) {
      lastReport.current = report;
      if (report.analyzedSentences > 0 && snapshot.phase === 'stopped') {
        setReportOpen(true);
      }
    }
  }, [snapshot.report, snapshot.phase]);

  const openSources = (tab: SourcesTab) => {
    setSourcesTab(tab);
    setSourcesOpen(true);
  };

  const handleStart = () => {
    if (!consent.mic) {
      setConsentOpen(true);
      return;
    }
    void sessionEngine.startLive();
  };

  const handleConsent = (mic: boolean, cloud: boolean) => {
    sessionEngine.giveConsent(mic, cloud);
    setConsentOpen(false);
    if (mic) void sessionEngine.startLive();
  };

  const handleDeleteAll = () => {
    lastReport.current = null;
    sessionEngine.clearAll();
    setReportOpen(false);
    setPrivacyOpen(false);
    setSourcesOpen(false);
  };

  const handleDemo = () => {
    void sessionEngine.startDemo();
  };

  const toxicityColor = bandForScore(toxicityToScore(conversation.toxicity)).color;

  return (
    <div id="top" className="flex min-h-dvh flex-col">
      <Header
        snapshot={snapshot}
        onOpenSources={openSources}
        onDemo={handleDemo}
        onPrivacy={() => setPrivacyOpen(true)}
        onScoring={() => setScoringOpen(true)}
      />

      <main className="mx-auto w-full max-w-[1500px] flex-1 px-3 pb-2 pt-3 sm:px-5 sm:pt-4 lg:px-8">
        {healthError ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-toxic-caution/25 bg-toxic-caution/[0.055] px-3 py-2.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-toxic-caution" />
            <p className="min-w-[200px] flex-1 text-[10.5px] leading-relaxed text-mist-300">
              <span className="font-semibold text-toxic-caution">Server API non raggiungibile.</span>{' '}
              La trascrizione del browser e l&apos;analisi locale restano disponibili. Avvia il server con{' '}
              <code className="rounded bg-black/30 px-1 text-mist-200">npm run dev:api</code> per abilitare
              AI e Whisper.
            </p>
            <button
              type="button"
              onClick={() => void sessionEngine.refreshHealth()}
              className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-white/[0.03] px-2 py-1 text-[10px] text-mist-300 transition hover:text-white"
            >
              <RotateCcw className="h-3 w-3" />
              Riprova
            </button>
          </div>
        ) : null}

        {sourceMode === 'demo' && (phase === 'listening' || phase === 'paused') ? (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-toxic-caution/25 bg-toxic-caution/[0.05] px-3 py-2">
            <FlaskConical className="h-3.5 w-3.5 text-toxic-caution" />
            <p className="flex-1 text-[10.5px] text-mist-300">
              <span className="font-semibold text-toxic-caution">Modalità DEMO</span> · trascrizione
              simulata con tempi scriptati, analisi e punteggi reali.
            </p>
            <span className="text-[9.5px] text-mist-500">Si conclude automaticamente</span>
          </div>
        ) : null}

        <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
          <div className="flex flex-col gap-3.5 lg:col-span-5 xl:col-span-3">
            <ScoreGauge
              toxicity={conversation.toxicity}
              peakToxicity={conversation.peakToxicity}
              tension={conversation.tension}
              tensionTrend={conversation.tensionTrend}
              color={toxicityColor}
              styleLabel={STYLE_META[conversation.primaryStyle].short}
              ambiguityRatio={conversation.ambiguityRatio}
              confidenceMean={conversation.confidenceMean}
              analyzedCount={conversation.analyzedCount}
              listening={phase === 'listening'}
              elapsedMs={snapshot.elapsedMs}
            />
            <ControlPanel
              snapshot={snapshot}
              onStart={handleStart}
              onOpenSources={() => openSources('audio')}
              onOpenReport={() => setReportOpen(true)}
            />
            <HardwarePanel
              snapshot={snapshot}
              onOpenHardware={() => openSources('hardware')}
            />
          </div>

          <div className="min-h-[520px] lg:col-span-7 xl:col-span-5">
            <TranscriptPanel
              snapshot={snapshot}
              onDemo={handleDemo}
              onOpenSources={() => openSources('text')}
            />
          </div>

          <div className="flex flex-col gap-3.5 lg:col-span-12 xl:col-span-4">
            <CommunicationPanel snapshot={snapshot} />
            <div className="min-h-[420px] flex-1">
              <AnalysisPanel snapshot={snapshot} />
            </div>
            <CategorySummary segments={snapshot.segments} />
          </div>

          <div className="lg:col-span-12">
            <TimelineChart segments={snapshot.segments} />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.05] bg-white/[0.015] px-3 py-2 text-[9.5px] text-mist-600">
          <p className="inline-flex items-center gap-1.5">
            <ShieldCheck className="h-3 w-3 text-toxic-calm/60" />
            Audio elaborato in tempo reale, mai salvato · Prosodia solo come indicatori derivati ·
            Trascrizioni in memoria · Hardware riceve solo metriche, nessun testo
          </p>
          <p>
            {health ? `Analisi: ${health.analysis.active ? health.analysis.label : 'locale euristica'}` : 'Connessione al server…'}
          </p>
        </div>
      </main>

      <Footer onPrivacy={() => setPrivacyOpen(true)} onScoring={() => setScoringOpen(true)} />

      <SourcesModal
        open={sourcesOpen}
        initialTab={sourcesTab}
        snapshot={snapshot}
        onClose={() => setSourcesOpen(false)}
      />
      <ConsentModal
        open={consentOpen}
        health={health}
        initialMic={consent.mic}
        initialCloud={consent.cloud}
        onClose={() => setConsentOpen(false)}
        onAccept={handleConsent}
      />
      <ReportModal
        open={reportOpen}
        summary={snapshot.report}
        sourceMode={sourceMode}
        onClose={() => setReportOpen(false)}
        onDeleteAll={handleDeleteAll}
      />
      <PrivacyModal
        open={privacyOpen}
        health={health}
        onClose={() => setPrivacyOpen(false)}
        onDeleteAll={handleDeleteAll}
      />
      <ScoringModal open={scoringOpen} health={health} onClose={() => setScoringOpen(false)} />
      <Notices notices={snapshot.notices} />
    </div>
  );
}
