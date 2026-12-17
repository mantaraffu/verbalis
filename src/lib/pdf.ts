import { jsPDF } from 'jspdf';
import type { SessionSummary } from '@shared/types';
import { CATEGORY_META, bandForScore } from '@shared/scoring';
import { STYLE_META, toxicityToScore } from '@shared/communication';
import { formatDuration } from '@shared/text';

type Rgb = [number, number, number];

const PAGE_W = 210;
const PAGE_H = 297;
const MARGIN = 16;
const CONTENT_W = PAGE_W - MARGIN * 2;

const INK: Rgb = [10, 12, 15];
const MUTED: Rgb = [104, 114, 128];
const SOFT: Rgb = [238, 242, 246];
const LINE: Rgb = [222, 228, 235];
const WHITE: Rgb = [255, 255, 255];

function rgb(hex: string): Rgb {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function trendLabel(trend: SessionSummary['tensionTrend']): string {
  if (trend === 'rising') return 'in salita';
  if (trend === 'falling') return 'in calo';
  if (trend === 'stable') return 'stabile';
  return 'non determinata';
}

export interface PdfMeta {
  date?: Date;
  sourceLabel?: string;
}

export function exportReportPdf(summary: SessionSummary, meta: PdfMeta = {}): void {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', compress: true });
  const date = meta.date ?? new Date();
  const toxBand = bandForScore(toxicityToScore(summary.finalToxicity));
  const accent = rgb(toxBand.color);
  const primary = STYLE_META[summary.primaryStyle];
  const primaryColor = rgb(primary.color);
  let y = 0;

  const setFont = (size: number, style: 'normal' | 'bold' | 'italic' = 'normal', color: Rgb = INK) => {
    doc.setFont('helvetica', style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
  };

  const drawFirstHeader = () => {
    doc.setFillColor(INK[0], INK[1], INK[2]);
    doc.rect(0, 0, PAGE_W, 48, 'F');
    doc.setFillColor(accent[0], accent[1], accent[2]);
    doc.rect(0, 46.5, PAGE_W, 1.5, 'F');

    setFont(24, 'bold', WHITE);
    doc.text('VERBALIS', MARGIN, 22);
    setFont(7.2, 'normal', [150, 162, 176]);
    doc.text('SEMANTIC COMMUNICATION ANALYZER', MARGIN, 27.5);

    setFont(9, 'bold', WHITE);
    doc.text('RAPPORTO DI ANALISI', PAGE_W - MARGIN, 18, { align: 'right' });
    setFont(7.6, 'normal', [150, 162, 176]);
    doc.text(
      date.toLocaleString('it-IT', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
      PAGE_W - MARGIN,
      23.5,
      { align: 'right' }
    );
    setFont(10.5, 'normal', [220, 228, 236]);
    doc.text('Comunicazione, tossicità e tensione nel parlato', MARGIN, 39);
    y = 56;
  };

  const drawContinuedHeader = () => {
    doc.setFillColor(INK[0], INK[1], INK[2]);
    doc.rect(0, 0, PAGE_W, 20, 'F');
    setFont(11, 'bold', WHITE);
    doc.text('VERBALIS', MARGIN, 12.5);
    setFont(7.5, 'normal', [150, 162, 176]);
    doc.text('Rapporto di analisi', PAGE_W - MARGIN, 12.5, { align: 'right' });
    y = 30;
  };

  const newPage = () => {
    doc.addPage();
    drawContinuedHeader();
  };

  const ensure = (needed: number): void => {
    if (y + needed > PAGE_H - 24) newPage();
  };

  const paragraph = (
    text: string,
    x: number,
    width: number,
    size: number,
    color: Rgb,
    style: 'normal' | 'bold' | 'italic' = 'normal',
    lineHeight = 4.1
  ): void => {
    setFont(size, style, color);
    const lines = doc.splitTextToSize(text, width) as string[];
    for (const line of lines) {
      ensure(lineHeight + 1);
      doc.text(line, x, y);
      y += lineHeight;
    }
  };

  drawFirstHeader();

  // ------------------------------------------------------------ TOSSICITÀ
  const cardX = MARGIN;
  const cardY = y;
  const cardH = 47;
  doc.setFillColor(SOFT[0], SOFT[1], SOFT[2]);
  doc.roundedRect(cardX, cardY, CONTENT_W, cardH, 3, 3, 'F');
  doc.setFillColor(accent[0], accent[1], accent[2]);
  doc.roundedRect(cardX, cardY, 3.5, cardH, 1.7, 1.7, 'F');

  setFont(36, 'bold', accent);
  const toxicityText = summary.finalToxicity.toFixed(1);
  doc.text(toxicityText, cardX + 12, cardY + 23);
  const scoreWidth = doc.getTextWidth(toxicityText);
  setFont(9, 'normal', MUTED);
  doc.text('/10', cardX + 12 + scoreWidth + 1.5, cardY + 23);

  setFont(12.5, 'bold', INK);
  doc.text(toxBand.label, cardX + 12, cardY + 32);
  setFont(7.6, 'normal', MUTED);
  doc.text('Tossicità contestuale', cardX + 12, cardY + 37.5);
  setFont(7, 'normal', MUTED);
  doc.text(
    `Indice interno ${summary.finalScore}/100 · ${summary.band.short.toLowerCase()}`,
    cardX + 12,
    cardY + 42.5
  );

  setFont(8, 'normal', [70, 80, 94]);
  const description = doc.splitTextToSize(toxBand.description, 90) as string[];
  description.slice(0, 4).forEach((line, index) => {
    doc.text(line, cardX + 84, cardY + 14 + index * 4.2);
  });

  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.roundedRect(cardX + 84, cardY + 31, 31, 6, 1.5, 1.5, 'F');
  setFont(7.2, 'bold', WHITE);
  doc.text(primary.label, cardX + 84 + 15.5, cardY + 35, { align: 'center' });
  setFont(6.8, 'normal', MUTED);
  doc.text(
    `Fonte: ${summary.provider ?? 'analisi locale euristica'}`,
    cardX + 84,
    cardY + 42.5
  );

  y = cardY + cardH + 8;

  // --------------------------------------------------------------- STATS
  const stats = [
    { label: 'DURATA', value: formatDuration(summary.durationMs) },
    { label: 'FRASI', value: `${summary.analyzedSentences}/${summary.totalSentences}` },
    { label: 'TOX MEDIA', value: `${summary.meanToxicity}/10` },
    { label: 'PICCO', value: `${summary.peakToxicity}/10` },
    { label: 'TENSIONE', value: `${summary.tension}/10` },
    { label: 'CONFIDENZA', value: `${Math.round(summary.confidenceMean * 100)}%` },
    { label: 'FRASI ≥ 5/10', value: `${summary.toxicSentences}` },
    { label: 'AMBIGUE', value: `${Math.round(summary.ambiguityRatio * 100)}%` },
  ];
  const gap = 3;
  const perRow = 4;
  const boxW = (CONTENT_W - gap * (perRow - 1)) / perRow;
  stats.forEach((stat, index) => {
    const row = Math.floor(index / perRow);
    const col = index % perRow;
    const x = MARGIN + col * (boxW + gap);
    const boxY = y + row * 21;
    doc.setFillColor(250, 251, 252);
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, boxY, boxW, 18, 2, 2, 'FD');
    setFont(6.2, 'normal', MUTED);
    doc.text(stat.label, x + 3, boxY + 6);
    setFont(10.5, 'bold', INK);
    doc.text(stat.value, x + 3, boxY + 13.5);
  });
  y += 21 * 2 + 7;

  // ------------------------------------------------------ PROFILO STILE
  setFont(11.5, 'bold', INK);
  doc.text('Profilo comunicativo', MARGIN, y);
  y += 6;

  setFont(10, 'bold', primaryColor);
  doc.text(primary.label, MARGIN, y);
  const primaryWidth = doc.getTextWidth(primary.label);
  setFont(7.2, 'normal', MUTED);
  doc.text(
    summary.secondaryStyles.length > 0
      ? `Etichette secondarie: ${summary.secondaryStyles
          .slice(0, 4)
          .map((style) => STYLE_META[style].label)
          .join(', ')}`
      : 'Nessuna etichetta secondaria prevalente',
    MARGIN + primaryWidth + 4,
    y
  );
  y += 5;
  paragraph(primary.description, MARGIN, CONTENT_W, 7.6, [70, 80, 94], 'normal', 3.8);
  y += 1;

  const distribution = summary.styleDistribution
    .filter((entry) => entry.style !== 'ambiguous')
    .slice(0, 4);
  if (distribution.length > 0) {
    setFont(7.2, 'bold', MUTED);
    doc.text('DISTRIBUZIONE STILI', MARGIN, y);
    y += 4.5;
    for (const entry of distribution) {
      ensure(7);
      const meta = STYLE_META[entry.style];
      const color = rgb(meta.color);
      setFont(7.2, 'normal', [70, 80, 94]);
      doc.text(meta.short, MARGIN, y);
      doc.setFillColor(232, 236, 241);
      doc.roundedRect(MARGIN + 30, y - 2.2, CONTENT_W - 40, 2.2, 1.1, 1.1, 'F');
      doc.setFillColor(color[0], color[1], color[2]);
      doc.roundedRect(
        MARGIN + 30,
        y - 2.2,
        Math.max(3, (CONTENT_W - 40) * entry.share),
        2.2,
        1.1,
        1.1,
        'F'
      );
      setFont(6.8, 'normal', MUTED);
      doc.text(`${entry.count}`, PAGE_W - MARGIN, y, { align: 'right' });
      y += 5;
    }
  }

  setFont(8, 'bold', INK);
  doc.text(`Tensione comunicativa: ${summary.tension.toFixed(1)}/10`, MARGIN, y);
  const tensionWidth = doc.getTextWidth(`Tensione comunicativa: ${summary.tension.toFixed(1)}/10`);
  setFont(7.6, 'normal', MUTED);
  doc.text(`(${trendLabel(summary.tensionTrend)})`, MARGIN + tensionWidth + 2, y);
  y += 5;
  paragraph(
    'La tensione misura l\u2019accumulo del conflitto nel tempo, non la gravità della singola frase. La prosodia, quando disponibile, è un indizio tecnico e non una prova di intenzione.',
    MARGIN,
    CONTENT_W,
    7,
    MUTED,
    'normal',
    3.6
  );
  y += 3;

  // ---------------------------------------------------------- CATEGORIE
  setFont(11.5, 'bold', INK);
  doc.text('Categorie rilevate', MARGIN, y);
  y += 6;

  if (summary.categories.length === 0) {
    paragraph(
      'Nessuna categoria di tossicità sopra la soglia semantica di 5/10. Il linguaggio è risultato rispettoso o contiene solo elementi ambigui.',
      MARGIN,
      CONTENT_W,
      8.2,
      MUTED,
      'normal',
      4
    );
    y += 2;
  } else {
    const maxCount = Math.max(...summary.categories.map((item) => item.count), 1);
    for (const item of summary.categories.slice(0, 6)) {
      ensure(11);
      const meta = CATEGORY_META[item.category];
      const color = rgb(meta.color);
      setFont(8.6, 'bold', INK);
      doc.text(meta.label, MARGIN, y);
      setFont(7.4, 'normal', MUTED);
      doc.text(`${item.count}x · media interna ${item.avgScore}/100`, PAGE_W - MARGIN, y, {
        align: 'right',
      });
      y += 2;
      doc.setFillColor(232, 236, 241);
      doc.roundedRect(MARGIN, y, CONTENT_W, 2.2, 1.1, 1.1, 'F');
      doc.setFillColor(color[0], color[1], color[2]);
      doc.roundedRect(MARGIN, y, Math.max(3, (CONTENT_W * item.count) / maxCount), 2.2, 1.1, 1.1, 'F');
      y += 8;
    }
  }

  y += 2;

  // --------------------------------------------------------- FRASI CHIAVE
  if (summary.topSentences.length > 0) {
    setFont(11.5, 'bold', INK);
    doc.text('Frasi più significative', MARGIN, y);
    y += 7;

    for (const sentence of summary.topSentences.slice(0, 5)) {
      ensure(32);
      const sentenceBand = bandForScore(toxicityToScore(sentence.toxicity));
      const chipColor = rgb(sentenceBand.color);
      const styleMeta = STYLE_META[sentence.primaryStyle];
      const styleColor = rgb(styleMeta.color);

      doc.setFillColor(chipColor[0], chipColor[1], chipColor[2]);
      doc.roundedRect(MARGIN, y - 4, 12, 6.6, 1.6, 1.6, 'F');
      setFont(7.2, 'bold', WHITE);
      doc.text(sentence.toxicity.toFixed(1), MARGIN + 6, y + 0.4, { align: 'center' });

      setFont(8.8, 'bold', INK);
      const textLines = doc.splitTextToSize(`«${sentence.text}»`, CONTENT_W - 16) as string[];
      for (const line of textLines.slice(0, 4)) {
        ensure(5);
        doc.text(line, MARGIN + 16, y);
        y += 4.3;
      }
      y += 0.6;

      setFont(7, 'bold', styleColor);
      doc.text(styleMeta.label, MARGIN + 16, y);
      const styleWidth = doc.getTextWidth(styleMeta.label);
      const labels = sentence.categories
        .map((category) => CATEGORY_META[category].short)
        .join(' · ');
      if (labels) {
        setFont(6.8, 'normal', MUTED);
        doc.text(`· ${labels}`, MARGIN + 16 + styleWidth + 1.5, y);
      }
      setFont(6.8, 'normal', MUTED);
      doc.text(
        `confidenza ${Math.round(sentence.confidence * 100)}%${sentence.ambiguity ? ' · ambigua' : ''}`,
        PAGE_W - MARGIN,
        y,
        { align: 'right' }
      );
      y += 4.2;

      paragraph(
        sentence.semanticExplanation,
        MARGIN + 16,
        CONTENT_W - 16,
        7.2,
        [70, 80, 94],
        'normal',
        3.7
      );
      if (sentence.contextNote) {
        paragraph(sentence.contextNote, MARGIN + 16, CONTENT_W - 16, 6.6, MUTED, 'italic', 3.4);
      }
      y += 5;
      ensure(4);
    }
  }

  // ------------------------------------------------------------- RIEPILOGO
  y += 1;
  const narrativeLines = doc.splitTextToSize(summary.narrative, CONTENT_W - 8) as string[];
  const boxH = Math.max(24, narrativeLines.length * 4 + 13);
  ensure(boxH + 4);
  doc.setFillColor(244, 247, 249);
  doc.roundedRect(MARGIN, y, CONTENT_W, boxH, 2.5, 2.5, 'F');
  setFont(8.4, 'bold', INK);
  doc.text('Riepilogo', MARGIN + 4, y + 6.5);
  y += 11;
  paragraph(summary.narrative, MARGIN + 4, CONTENT_W - 8, 7.8, [70, 80, 94], 'normal', 4);
  y = Math.max(y, 0);

  // --------------------------------------------------------------- NOTE
  ensure(30);
  y += 3;
  doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
  doc.setLineWidth(0.25);
  doc.line(MARGIN, y, PAGE_W - MARGIN, y);
  y += 5;
  paragraph(
    'Nota metodologica: VERBALIS analizza il contenuto linguistico e il contesto recente, non la persona. La tossicità 1-10 valuta il significato complessivo; la tensione 1-10 misura l\u2019accumulo del conflitto; lo stile è multi-label e indipendente. Critica, dissenso, serietà e volgarità isolata non sono tossicità di per sé. Ironia e scherzo dichiarato non annullano automaticamente un attacco o un\u2019umiliazione. La prosodia, quando disponibile, è un indizio tecnico e non una prova di intenzione. Non usare il report per diagnosi o giudizi sulla personalità. Il report è generato localmente e non viene inviato a terze parti.',
    MARGIN,
    CONTENT_W,
    6.5,
    MUTED,
    'normal',
    3.35
  );

  // ------------------------------------------------------------- FOOTER
  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setDrawColor(LINE[0], LINE[1], LINE[2]);
    doc.setLineWidth(0.2);
    doc.line(MARGIN, PAGE_H - 14, PAGE_W - MARGIN, PAGE_H - 14);
    setFont(6.4, 'normal', MUTED);
    doc.text(
      `VERBALIS \u00b7 ${meta.sourceLabel ?? 'sessione'} \u00b7 ${date.toLocaleDateString('it-IT')}`,
      MARGIN,
      PAGE_H - 9
    );
    doc.text(`Pagina ${page} di ${pages}`, PAGE_W - MARGIN, PAGE_H - 9, { align: 'right' });
  }

  const stamp = date.toISOString().slice(0, 16).replace(/[:T]/g, '-');
  doc.save(`VERBALIS-report-${stamp}.pdf`);
}
