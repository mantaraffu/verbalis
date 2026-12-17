# VERBALIS

**Semantic Communication Analyzer** — analisi contestuale di stile, tossicità e tensione nel parlato
in tempo reale.

VERBALIS ascolta il parlato, lo trascrive, analizza ogni frase nel contesto e distingue:

- **stile comunicativo multi-label** (ironico, sarcastico, passivo-aggressivo, aggressivo, critico, …);
- **tossicità contestuale 1–10**;
- **tensione comunicativa 1–10**, indipendente dalla tossicità;
- **confidenza e ambiguità** per ogni classificazione.

Non valuta la persona: analizza il contenuto linguistico e il contesto recente. Non è uno strumento
scientifico, diagnostico o predittivo.

![Stack](https://img.shields.io/badge/React-18-0f1115) ![Stack](https://img.shields.io/badge/TypeScript-5.7-0f1115) ![Stack](https://img.shields.io/badge/Express-4-0f1115)

---

## Caratteristiche

- **Ascolto dal vivo reale** con microfono (Web Audio + Web Speech API) e indicatore di livello.
- **Trascrizione progressiva** con segmenti modificabili e timestamp.
- **Modalità DEMO** completa e sempre disponibile: trascrizione simulata, analisi reale.
- **Importazione audio** (Whisper-compatibile) e **importazione testo**.
- **Stili multi-label**: Neutro, Serio, Umoristico, Ironico, Sarcastico, Passivo-aggressivo,
  Provocatorio, Aggressivo, Critico, Giocoso, Ambiguo.
- **Tossicità 1–10** basata sul significato complessivo, non su parole isolate. Negatività, serietà,
  disaccordo e critica non sono automaticamente tossicità.
- **Tensione 1–10** con trend e grafico: distingue una frase negativa isolata da un conflitto che
  cresce.
- **Contesto breve configurabile** (30/60 secondi): frasi recenti, ripetizioni, escalation,
  provocazioni, scherzi, riparazioni, destinatario diretto o citazione.
- **Confidenza separata** dalla gravità; etichetta **Ambiguo** quando le evidenze non bastano.
- **Prosodia quando disponibile** (volume, variabilità, pause, ritmo, enfasi) come indicatore
  tecnico, mai come prova di intenzione. Rilevamento risate dichiaratamente non disponibile.
- **Uscita Arduino / scultura** via Web Serial: tossicità guida il movimento, tensione lo modula,
  lo stile non deforma.
- **Dashboard** con gauge 1–10, pannello comunicativo, timeline tossicità/tensione, categorie,
  analisi della singola frase e ruolo nel contesto.
- **Report finale** con stile prevalente, tossicità media/picco, tensione, confidenza, frasi chiave,
  categorie e **esportazione PDF**.
- **Privacy-first**: nessun audio salvato, trascrizioni e prosodia solo in memoria, eliminazione
  immediata, hardware senza contenuti.
- **Due motori di analisi**: LLM con output JSON (se configurato) oppure motore locale a regole,
  sempre etichettato come *non AI*.

---

## Avvio rapido

Requisiti: **Node.js ≥ 20** e npm.

```bash
cd verbalis
npm install
npm run dev
```

Apri <http://localhost:5173>.

Senza alcuna chiave API l'app è già utilizzabile:

- trascrizione in tempo reale tramite **Web Speech API** del browser (Chrome/Edge consigliati);
- analisi tramite **motore locale euristico**, etichettato nell'interfaccia come
  `Locale · euristica` / *Motore locale a regole (non AI)*;
- DEMO e importazione testo funzionano sempre.

Per abilitare AI e trascrizione server:

```bash
cp .env.example .env
# compila AI_API_KEY (e opzionalmente STT_API_KEY)
npm run dev
```

> Le chiavi restano **solo lato server**. Nessuna chiave viene inclusa nel bundle frontend.

### Script

| Comando | Descrizione |
| --- | --- |
| `npm run dev` | API (porta 8787) + UI Vite (porta 5173) |
| `npm run dev:api` | Solo server API con watch |
| `npm run dev:web` | Solo frontend Vite |
| `npm run build` | Type-check + build di produzione in `dist/` |
| `npm start` | Server API che serve anche `dist/` |
| `npm test` | Test unitari (Vitest) |
| `npm run typecheck` | Type-check client e server |

### Produzione

```bash
npm run build
NODE_ENV=production npm start
```

Il server Express serve `dist/` e le API sulla stessa origine. Imposta `PORT`, `HOST` e
`CORS_ORIGINS` se necessario.

---

## Modalità operative

| Modalità | Trascrizione | Analisi | Requisiti |
| --- | --- | --- | --- |
| **Demo** | Simulata con tempi scriptati | Reale | Nessuno |
| **Ascolto live** | Web Speech API (browser) | Locale o AI | Microfono |
| **Ascolto live (server)** | Whisper a segmenti | Locale o AI | `STT_*` configurato |
| **File audio** | Whisper server | Locale o AI | `STT_*` configurato |
| **Testo** | Incollato dall'utente | Locale o AI | Nessuno |

La modalità di trascrizione si sceglie in *Importa → Impostazioni* (`auto`, `browser`, `server`).
In `auto` il browser usa Web Speech se disponibile, altrimenti il server.

### Browser supportati

- **Chrome / Edge**: Web Speech API + MediaRecorder, esperienza completa.
- **Safari**: Web Speech API disponibile; alcune varianti richiedono interazione utente.
- **Firefox**: Web Speech API non disponibile; usa DEMO, testo o trascrizione server.

Quando il riconoscimento vocale non è disponibile, l'interfaccia lo dichiara esplicitamente.

### Uscita hardware / scultura

- **Web Serial** richiede Chrome/Edge desktop, pagina su localhost o HTTPS e un gesto utente.
- Protocollo **JSON Lines v1** a 115200 baud: solo tossicità, picco, tensione, stile, ambiguità,
  confidenza, `motion` e `active`. Nessun testo o audio.
- Movimento: `0.8 × tossicità normalizzata + 0.2 × tensione normalizzata`; lo stile è escluso.
- Smoothing nel browser, slew limit e failsafe nel firmware.
- Firmware della scultura (Wemos D1 mini + 28BYJ-48, pin D0/D1/D2/D8):
  [`hardware/verbalis_wemos/verbalis_wemos.ino`](hardware/verbalis_wemos/verbalis_wemos.ino).
- Firmware alternativo (Arduino + servo): [`hardware/verbalis_arduino/verbalis_arduino.ino`](hardware/verbalis_arduino/verbalis_arduino.ino).
- Guida completa: [`docs/HARDWARE.md`](docs/HARDWARE.md).

Firefox e Safari non espongono Web Serial: l'app mostra un fallback esplicito e resta utilizzabile.

---

## Configurazione provider AI

Il server parla con qualsiasi endpoint compatibile **OpenAI Chat Completions** che restituisca
JSON. Provider preconfigurati: `openai`, `groq`, `openrouter`, `ollama`, `custom`.

```dotenv
AI_PROVIDER=groq
AI_API_KEY=gsk_...
AI_MODEL=llama-3.3-70b-versatile
# AI_BASE_URL=https://api.groq.com/openai/v1
# AI_TIMEOUT_MS=45000
```

Note:

- `ollama` non richiede chiave (`AI_BASE_URL=http://127.0.0.1:11434/v1`).
- La risposta del modello viene validata e normalizzata lato server. Se il provider fallisce,
  risponde timeout o restituisce JSON non valido, il server **ripiega sul motore locale** e
  l'interfaccia mostra il motivo (`fallbackReason`).
- L'health check (`GET /api/health`) espone solo metadati non sensibili: provider, modello,
  stato e label. Mai chiavi.

### Trascrizione server (Whisper)

```dotenv
STT_PROVIDER=groq            # openai | groq | custom
STT_API_KEY=gsk_...
STT_MODEL=whisper-large-v3-turbo
# STT_BASE_URL=https://api.groq.com/openai/v1
```

Se `STT_API_KEY` è vuota e il provider STT condivide l'host con quello di analisi, viene riusata
`AI_API_KEY`. Limite upload configurabile con `MAX_UPLOAD_MB` (default 25).

---

## Architettura

```
src/                    UI React + session engine (browser)
  components/           Dashboard, CommunicationPanel, HardwarePanel, modali, grafici
  lib/session/          Audio, Web Speech, stato della sessione
  lib/prosody/          Indicatori prosodici derivati
  lib/hardware/         Protocollo JSON Lines + Web Serial
  lib/report.ts         Costruzione del report
  lib/pdf.ts            Esportazione PDF (jsPDF)
server/                 API Express (chiavi e provider restano qui)
  routes.ts             /api/health, /api/analyze, /api/transcribe
  prompts.ts            Schema semantico per il modello
  providers/            LLM e Whisper
shared/                 Codice condiviso client/server
  communication.ts      Stili, tossicità 1–10, tensione, confidenza
  localAnalyzer.ts      Motore locale a regole
  scoring.ts            Indice interno 0–100, bande, tetti di contesto
  types.ts              Contratto dati
  lexicon/              Lessici italiano e inglese
hardware/               Firmware (D1 mini + 28BYJ-48, Arduino + servo) e test del motore
docs/                   Architettura, scoring, privacy, hardware
```

Pipeline: **audio → trascrizione → segmentazione → contesto → analisi semantica → stile/tossicità/
tensione → visualizzazione → report → hardware**. Ogni fase è isolata e sostituibile. Dettagli in
[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## Analisi e punteggio

Ogni frase riceve:

- **stili multi-label** e stile prevalente;
- **tossicità 1–10** con spiegazione semantica;
- **tensione 1–10** rispetto alla finestra contestuale;
- **confidenza** di stile e tossicità, più eventuale **ambiguità**;
- categorie, destinatario, ruolo nel contesto e motivazione.

La tossicità valuta il significato complessivo: critica, dissenso e serietà non sono tossicità;
ironia e scherzo riducono l'intensità solo se non c'è un attacco. La tensione misura l'accumulo del
conflitto e ha un trend separato. L'indice interno 0–100 resta disponibile per grafici e report.

| Scala pubblica | Intervallo |
| --- | --- |
| Rispettoso / neutro | 1–2 |
| Potenziale | 2–4 |
| Moderato | 4–6 |
| Elevato | 6–8 |
| Critico | 8–10 |

Formule complete, tetti anti falso positivo e limiti in [`docs/SCORING.md`](docs/SCORING.md).

---

## Privacy

- Il microfono viene attivato solo dopo consenso esplicito.
- L'audio è elaborato in streaming e **non viene mai memorizzato** dal server.
- Le trascrizioni, le analisi e la prosodia vivono nella memoria della scheda e si eliminano con
  un'azione esplicita.
- L'invio del testo a un provider AI esterno richiede un **secondo consenso** dedicato.
- La finestra contestuale (30/60 s) non conserva dati oltre la sessione.
- Nessun dato biometrico, nessun profilo, nessuna inferenza sulla personalità.
- L'hardware riceve solo metriche derivate, mai testo o audio.
- Con provider non configurato, testo e audio non lasciano la macchina (salvo la trascrizione
  erogata dal browser, gestita dal fornitore del browser stesso).

Dettagli e limitazioni in [`docs/PRIVACY.md`](docs/PRIVACY.md).

---

## Test

```bash
npm test
npm run typecheck
```

Copertura attuale: segmentazione del testo, analisi contestuale (negazioni, citazioni, ironia,
target, escalation, falsi positivi), scoring/tetti, stili comunicativi, tossicità 1–10, tensione,
ambiguità, prosodia e protocollo hardware (smoothing, payload, input invalidi).

Per il test manuale dell'hardware vedi [`docs/HARDWARE.md`](docs/HARDWARE.md).

---

## Avvertenza

VERBALIS analizza **espressioni linguistiche**, non persone. I punteggi sono indicatori
euristici dipendenti dal contesto e dal modello; non costituiscono diagnosi, misura scientifica
né giudizio sulla personalità. Non usarlo come unico criterio per decisioni disciplinari,
legali o sanitarie.
