# Architettura

VERBALIS è composto da tre livelli: **client React**, **API Express** e **codice condiviso**
(`shared/`). Il confine tra client e server è deliberato: il browser non vede mai chiavi API e il
server non conserva audio, testo o report.

```
┌──────────────────────────── Browser (React) ────────────────────────────┐
│  UI (App, CommunicationPanel, AnalysisPanel, HardwarePanel, modali)      │
│      │                                                                  │
│  SessionEngine ── stato, consenso, segmenti, contesto, report           │
│      ├── MicrophoneCapture   Web Audio / MediaRecorder                  │
│      ├── BrowserSpeech       Web Speech API                             │
│      ├── ChunkRecorder       segmenti audio → /api/transcribe           │
│      ├── ProsodyTracker      indicatori derivati (mai audio salvato)     │
│      ├── HardwareBridge      Web Serial → Arduino (JSON Lines)          │
│      └── api.ts              /api/health · /api/analyze                 │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │ fetch JSON / multipart
┌───────────────────────────────▼─────────────────────────────────────────┐
│  Express (server/)                                                      │
│      middleware sicurezza + CORS + rate limit                           │
│      routes.ts ── validazione Zod ── fallback locale                    │
│      providers/analysis.ts     LLM OpenAI-compatible → JSON validato    │
│      providers/transcription.ts Whisper /audio/transcriptions           │
│      prompts.ts                schema stili/tossicità/tensione/contesto │
└───────────────────────────────┬─────────────────────────────────────────┘
                                │
┌───────────────────────────────▼─────────────────────────────────────────┐
│  shared/  (importato da client e server)                                │
│      communication.ts  stili, tossicità 1–10, tensione, ambiguità        │
│      localAnalyzer.ts  regole contestuali                               │
│      scoring.ts        indice interno 0–100, bande, tetti, aggregazione  │
│      types.ts          contratto dati unico                              │
│      text.ts           normalizzazione e segmentazione                  │
│      lexicon/          italiano + inglese                               │
└─────────────────────────────────────────────────────────────────────────┘
```

## Moduli separati

| Modulo | Responsabilità | Non fa |
| --- | --- | --- |
| Trascrizione (`BrowserSpeech`, `ChunkRecorder`, `providers/transcription.ts`) | Audio → testo | Non valuta il significato |
| Contesto (`shared/communication.ts`) | Finestra recente, ruolo, escalation, riparazione | Non conserva dati oltre la sessione |
| Stile | Etichette multi-label indipendenti | Non determina la tossicità |
| Tossicità | Valore 1–10 dal significato complessivo | Non misura la personalità |
| Tensione | Accumulo del conflitto e trend | Non è una copia della tossicità |
| Prosodia (`ProsodyTracker`) | Volume, variabilità, pause, ritmo, enfasi | Non prova intenzioni, non rileva risate |
| Hardware (`HardwareBridge`, `protocol.ts`) | Metriche derivate → Arduino | Non riceve testo o audio |

## Flusso di una sessione

1. **Consenso** — l'utente accetta l'uso del microfono. L'invio del testo a un provider AI
   richiede un consenso separato e revocabile.
2. **Acquisizione** — `MicrophoneCapture` apre `getUserMedia`, misura il livello RMS e fornisce
   lo stream. `ProsodyTracker` riceve solo il livello e i tempi delle frasi finali.
3. **Trascrizione** — Web Speech API emette risultati parziali e finali; in alternativa i segmenti
   audio vengono inviati a `/api/transcribe`.
4. **Segmentazione** — le frasi finali diventano `Segment` con `id`, testo, timestamp, stato e
   prosodia disponibile/non disponibile.
5. **Contesto** — `SessionEngine` costruisce una finestra di 30/60 secondi con le frasi già
   analizzate (stile, tossicità, tensione, destinatario, flag, confidenza).
6. **Analisi** — le frasi sono raggruppate in batch (max 12) e inviate a `/api/analyze`. Il server
   usa il provider AI se attivo, altrimenti il motore locale. Errori e timeout producono comunque
   un risultato locale con `fallbackReason`.
7. **Derivazione semantica** — `shared/communication.ts` assegna stili multipli, stile prevalente,
   tossicità 1–10, tensione, confidenza, ambiguità, ruolo nel contesto e spiegazione. La prosodia
   può ritoccare solo la confidenza dello stile.
8. **Visualizzazione** — gauge, pannello comunicativo, timeline, categorie e pannello della frase
   leggono lo stesso snapshot immutabile.
9. **Hardware** — a ogni aggiornamento `SessionEngine` sincronizza il target; `HardwareBridge`
   smussa e invia JSON Lines ogni 100 ms. Errori seriali non bloccano l'analisi.
10. **Report** — allo stop viene costruito un `SessionSummary` deterministico (template, non AI)
    ed esportabile in PDF. Nessun dato viene scritto su disco.

## Stato del client

`SessionEngine` è una classe con `subscribe`/`getSnapshot` consumata da `useSyncExternalStore`.
Lo snapshot è immutabile e contiene:

- fase (`idle`, `requesting`, `listening`, `paused`, `stopped`), modalità sorgente;
- segmenti, trascrizione parziale, selezione;
- livello microfono, prosodia corrente, durata, stato STT;
- consenso, impostazioni (lingua, STT, finestra contestuale), salute del server;
- punteggio interno, comunicazione aggregata, report, notifiche;
- stato hardware (`supported`, `status`, porta, errore, valori correnti/target).

Le impostazioni (`lingua`, `modalità trascrizione`, `finestra contestuale`) sono in
`localStorage`. Il consenso vive in `sessionStorage` e scade con la scheda. I contenuti della
sessione restano in memoria e possono essere cancellati senza toccare impostazioni e consenso.

## API

| Endpoint | Metodo | Uso |
| --- | --- | --- |
| `/api/health` | GET | Provider attivi, label, limiti. Nessun segreto. |
| `/api/analyze` | POST | Analisi di un batch (max 12 frasi, 1500 caratteri ciascuna) |
| `/api/transcribe` | POST | Upload audio multipart, max `MAX_UPLOAD_MB` |
| `/api/transcribe/config` | GET | Disponibilità e motivo della trascrizione server |

Rate limit: analisi 180 richieste / 5 minuti per IP; trascrizione 20 / 10 minuti. Sono limiti in
memoria, adatti a istanza singola; per deployment orizzontali serve uno store condiviso.

### Contratto di analisi

Ogni frase della risposta contiene:

- `styles`, `primaryStyle`, `secondaryStyles`;
- `toxicity` 1–10, `tension` 1–10;
- `styleConfidence`, `toxicityConfidence`, `ambiguity`;
- `semanticExplanation`, `contextRole`, `contextNote`;
- categorie, destinatario, flag, confidenza, motivazione e `source` (`ai` o `local`).

Il server valida la risposta con normalizzazione Zod-like: categorie sconosciute scartate, punteggi
limitati, confidenza 0–1, campi semantici mancanti derivati deterministicamente. Le frasi mancanti
o malformate sono rianalizzate localmente. Se il provider fallisce, la risposta resta HTTP 200 con
`fallbackReason`.

La richiesta include `prosody` opzionale per frase e una cronologia contestuale ricca. La prosodia
non viene mai usata per alzare la tossicità.

### Errori

- `400` richiesta non valida o file mancante;
- `413` upload oltre il limite;
- `429` rate limit;
- `5xx` errori interni o del provider (l'analisi ripiega comunque in locale con HTTP 200).

## Hardware

- Trasporto: **Web Serial** (Chrome/Edge desktop, localhost/HTTPS, gesto utente).
- Protocollo: **JSON Lines v1**, 115200 baud, loop a 100 ms.
- Payload: tossicità corrente, picco, tensione, stile, ambiguità, confidenza, `motion`, `active`.
- Movimento: `0.8 × tossicità normalizzata + 0.2 × tensione normalizzata`; lo stile è escluso.
- Smoothing esponenziale nel browser; slew limit e failsafe nel firmware.
- Scheda: Wemos D1 mini + 28BYJ-48 (ULN2003 su D0/D1/D2/D8); alternativa Arduino + servo.
- Nessun testo, audio o identificatore personale viene inviato.

Dettagli, cablaggio e firmware: [`docs/HARDWARE.md`](HARDWARE.md).

## Sicurezza

- Chiavi API solo in variabili d'ambiente server, mai serializzate verso il client.
- Header: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`, `Permissions-Policy`,
  `Cross-Origin-Opener-Policy`; CSP completa in produzione.
- CORS limitato a stessa origine, localhost e origini esplicite (`CORS_ORIGINS`).
- Upload in memoria con filtro MIME e limite di dimensione; nessuna scrittura su disco.
- `app.disable('x-powered-by')` e messaggi di errore pubblici senza dettagli sensibili.
- La porta seriale viene aperta solo su azione dell'utente e chiusa allo scollegamento.

## Scelte tecniche

- **Vite + React 18**: build rapida, proxy `/api` in sviluppo, bundle statico in produzione.
- **Express**: sufficiente per gli endpoint, facile da integrare con provider OpenAI-compatible.
- **Recharts**: timeline leggera e dichiarativa, con tossicità e tensione separate.
- **jsPDF**: report PDF generato interamente nel browser, senza servizi esterni.
- **Web Serial**: nessuna dipendenza nativa `serialport` nel bundle; richiede Chromium.
- **Nessun database**: scelta di privacy e semplicità. La persistenza non è un requisito.

## Limiti noti

- Web Speech API dipende dal browser e può inviare audio al fornitore del browser.
- La trascrizione server richiede un provider Whisper-compatibile configurato.
- Web Serial non è disponibile in Firefox/Safari; serve un bridge esterno documentato.
- I rate limit sono per processo.
- Il motore locale è deterministico e trasparente, ma non comprende il significato profondo:
  è un fallback dichiarato, non un sostituto di un LLM.
- La prosodia è limitata a indicatori derivati; il rilevamento risate non è incluso.
- Il report testuale è generato da template, non da un modello linguistico.
