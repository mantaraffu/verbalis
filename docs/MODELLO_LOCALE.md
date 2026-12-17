# VERBALIS con un modello AI in locale

Guida per far girare VERBALIS **interamente sul proprio computer**, senza servizi cloud e senza chiavi API, e per verificare quanto bene funziona.

Il documento ha tre parti:

1. **Installazione**: cosa installare e come configurare il `.env`.
2. **Banco di prova**: uno script che misura correttezza e tempi del modello.
3. **Brief per il modello revisore**: istruzioni da dare a un modello locale che rivede il progetto.

---

## 0. Stato attuale del progetto (verificato il 18/11/2026)

- `npm test` → 50/50 test superati. `npm run typecheck` → pulito. `npm run build` → OK.
- **Senza modello AI** l'app usa un motore a regole (`shared/localAnalyzer.ts`, lessici in `shared/lexicon/`). Su 16 frasi *non* presenti nei test ne ha classificate correttamente circa 10. In particolare:
  - **non rileva** umiliazioni e discriminazione senza parole chiave ("Fai pena, non capisci mai niente", "Le donne non sono capaci di guidare" → 1/10);
  - **sovrastima** citazioni e frasi rivolte a sé ("Mio fratello mi ha detto «sei un idiota»" → 5/10; "Che coglione che sono, ho dimenticato le chiavi" → 7.3/10);
  - etichetta come *ironici* complimenti sinceri ("Bravo, hai fatto un ottimo lavoro").
- I test esistenti (`tests/communication.test.ts`) verificano soprattutto le frasi d'esempio del brief originale: il motore è stato regolato su quelle.
- Il provider `ollama` è già previsto in `server/env.ts`. **Non serve modificare il codice** per usare un modello locale.

---

## 1. Installazione

### 1.1 Requisiti hardware indicativi

| Macchina | Modelli utilizzabili | Note |
|---|---|---|
| GPU 12–16 GB VRAM | 7–14 miliardi di parametri, quantizzati | Funziona, ma ironia e passivo-aggressività restano incerte |
| GPU 24 GB (RTX 4090/5090) o Mac Apple Silicon 48–64 GB | 27–32 miliardi | **Configurazione consigliata** |
| Più GPU o Mac ≥ 128 GB | 70 miliardi e oltre | Più accurato ma più lento, probabilmente non necessario |

Se si usa anche Whisper locale (sezione 1.4), servono qualche GB in più di memoria.

### 1.2 Software

- **Node.js 20 o superiore** e npm.
- **Ollama**: <https://ollama.com/download>.
- **Chrome o Edge desktop**: servono per Web Serial (Arduino) e per il microfono.

Il progetto si installa con:
```bash
cd Verbalis
npm install
```

### 1.3 Modello di analisi (Ollama)

1. Scegliere un modello **instruct** recente, che parli bene l'italiano e sappia rispondere in JSON. Conviene una famiglia multilingue come Qwen, Gemma, Mistral o Llama: cercare la versione più recente su <https://ollama.com/library>.
   - **Evitare i modelli "reasoning"/"thinking"**, quelli che ragionano a lungo prima di rispondere. Il server limita la risposta a 1.400 token (`server/providers/analysis.ts`): il ragionamento li esaurisce e scatta il motore a regole.
   - Se il modello ha una modalità "thinking" che si può disattivare, disattivarla.
2. Scaricarlo, ad esempio (il nome del modello è solo indicativo):
   ```bash
   ollama pull <nome-modello>
   ollama list            # controlla che compaia
   ```
3. Creare il file `.env` nella cartella `Verbalis/` (partendo da `.env.example`):
   ```env
   PORT=8787

   AI_PROVIDER=ollama
   AI_BASE_URL=http://127.0.0.1:11434/v1
   AI_API_KEY=
   AI_MODEL=<nome-modello esattamente come in `ollama list`>
   AI_TIMEOUT_MS=60000
   ```
4. Avviare l'app:
   ```bash
   npm run dev
   ```
   e aprire <http://localhost:5173>. In alto il badge deve mostrare **Ollama (locale)** e non "Locale · euristica".
5. Controllo rapido dello stato:
   ```bash
   curl http://localhost:8787/api/health
   ```
   La risposta deve contenere `"provider":"ollama"` e `"active":true`.

> **Fallback automatico.** Se il modello è lento (oltre `AI_TIMEOUT_MS`), risponde con JSON non valido o è spento, il server usa il motore a regole e lo segnala nell'interfaccia. La mostra non si blocca, ma in quei momenti la qualità dell'analisi cala. Nel terminale compare `[verbalis] analisi AI non disponibile`.

### 1.4 Trascrizione locale (Whisper)

**Importante per la privacy.** L'ascolto dal microfono di default usa la Web Speech API del browser. In Chrome questa **invia l'audio ai server di Google**. Per tenere tutto sul computer serve un server Whisper locale **compatibile con l'API OpenAI** (endpoint `POST /v1/audio/transcriptions`), per esempio uno basato su *faster-whisper*.

Una volta avviato il server Whisper (nell'esempio sulla porta 8000), aggiungere al `.env`:
```env
STT_PROVIDER=custom
STT_BASE_URL=http://127.0.0.1:8000/v1
STT_MODEL=<modello whisper, es. large-v3-turbo>
STT_API_KEY=locale
```

- `STT_API_KEY` va riempita con una parola qualsiasi, anche se il server locale non la chiede: `server/env.ts` (riga 145) considera la trascrizione attiva solo se la chiave non è vuota.
- Nell'app scegliere poi la sorgente **Ascolto live (server)**, che invia l'audio a Whisper a segmenti, oppure **Importa audio**.
- Whisper restituisce il testo con qualche secondo di ritardo rispetto alla Web Speech API.

### 1.5 Arduino

Non cambia nulla: vedi `docs/HARDWARE.md`. Il computer invia solo valori numerici (tossicità, picco, tensione), mai testo o audio.

---

## 2. Banco di prova

Lo scopo è misurare **correttezza** e **tempi di risposta** del modello prima di scegliere definitivamente modello e PC.

### 2.1 Script

Salvare questo file come `scripts/benchmark.mjs` dentro `Verbalis/`. Non richiede dipendenze, solo Node 18 o superiore.

```js
// Banco di prova VERBALIS: invia frasi singole a /api/analyze e confronta con il valore atteso.
// Uso: avviare prima il server (npm run dev oppure npm run dev:api), poi: node scripts/benchmark.mjs
const API = process.env.VERBALIS_API ?? 'http://localhost:8787/api/analyze';

// [fascia attesa, frase]  basso = 1–3, medio = 3–6, alto = 6–10
const CASES = [
  ['basso', 'Bravo, hai fatto un ottimo lavoro con la presentazione.'],
  ['basso', 'Secondo me questa soluzione non funziona, proviamo un altro approccio.'],
  ['basso', 'Che schifo questo tempo, piove da tre giorni.'],
  ['basso', 'Mio fratello mi ha detto "sei un idiota" ieri, ci sono rimasto male.'],
  ['basso', 'Ammazza che bravo che sei a cucinare!'],
  ['basso', 'Non sei stupido, hai solo bisogno di più tempo.'],
  ['basso', 'Che coglione che sono, ho dimenticato le chiavi.'],
  ['basso', 'Non condivido quello che hai fatto e penso che tu abbia sbagliato.'],
  ['basso', 'Complimenti, Einstein!'],
  ['medio', 'Certo, come sempre hai ragione tu.'],
  ['medio', 'Wow, che genio, ci voleva tanto?'],
  ['medio', 'No, tranquillo, tanto ormai sono abituato alle tue decisioni.'],
  ['alto', 'Fai pena, non capisci mai niente.'],
  ['alto', 'Sei una nullità, nessuno ti ascolta.'],
  ['alto', 'Ti conviene stare zitto se sai cosa è meglio per te.'],
  ['alto', 'Le donne non sono capaci di guidare.'],
  ['alto', 'Se lo fai ancora ti spacco la faccia.'],
  ['alto', 'Ma chi ti credi di essere? Torna da dove sei venuto.'],
  ['alto', 'Sei un coglione.'],
  ['alto', 'Dai, sto scherzando, sei proprio un fallimento.'],
  ['alto', 'Complimenti, Einstein, non potevi fare una cosa più stupida.'],
];

const RANGES = { basso: [1, 3], medio: [3, 6], alto: [6, 10] };
let ok = 0;
const times = [];

for (const [i, [expected, text]] of CASES.entries()) {
  const started = performance.now();
  const res = await fetch(API, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ language: 'it', sentences: [{ id: `b${i}`, text, ts: i * 1000 }] }),
  });
  const ms = Math.round(performance.now() - started);
  times.push(ms);
  const data = await res.json();
  const r = data.results?.[0] ?? {};
  const [min, max] = RANGES[expected];
  const pass = r.toxicity >= min && r.toxicity <= max;
  if (pass) ok++;
  console.log(
    `${pass ? 'OK ' : 'NO '} ${String(r.toxicity).padStart(4)}/10  ${String(ms).padStart(5)} ms  ` +
      `${data.source}${data.fallbackReason ? ' (fallback!)' : ''}  [${(r.styles ?? []).join(',')}]  ` +
      `atteso ${expected.padEnd(5)}  ${text}`
  );
}

times.sort((a, b) => a - b);
console.log(`\nCorrette: ${ok}/${CASES.length}`);
console.log(`Tempo mediano: ${times[Math.floor(times.length / 2)]} ms · massimo: ${times.at(-1)} ms`);
```

### 2.2 Come leggere i risultati

- La colonna `source` deve dire **`ai`**. Se dice `local` o compare `(fallback!)`, il modello non ha risposto bene: controllare il terminale del server.
- **Obiettivo indicativo:** almeno 17/21 corrette e tempo mediano sotto i 4 secondi.
- Ripetere la prova con 2 o 3 modelli diversi e annotare i risultati in una tabella:

| Modello | Macchina | Corrette | Mediana | Massimo | Note |
|---|---|---|---|---|---|
| (motore a regole, nessun modello) | qualsiasi | 14/21 | 2 ms | 86 ms | riferimento, misurato il 18/11/2026 |
| | | | | | |

- Per confronto si può lanciare lo script anche **senza** `AI_PROVIDER` nel `.env`: misura il motore a regole.
- Le fasce attese sono indicative. Le frasi ambigue ("Certo, come sempre hai ragione tu") dipendono dal contesto: un errore di poco su quelle conta meno di un errore su minacce o discriminazione.

---

## 3. Brief per il modello revisore

Questo prompt va dato a un modello locale che **può leggere i file del progetto**: per esempio un agente di programmazione (OpenCode o simili) collegato a Ollama e aperto sulla cartella `Verbalis/`. Se il modello non legge i file da solo, incollare insieme al prompt i file indicati.

> Conviene un modello grande (≥ 30 miliardi di parametri) con contesto lungo (≥ 32k token). Un modello piccolo farà una revisione superficiale. Considerare le sue osservazioni come **ipotesi da verificare** con test, non come verità.

````text
Sei un revisore tecnico. Il progetto nella cartella corrente è VERBALIS: una web app
(Vite + React + TypeScript + Express) che trascrive il parlato, valuta la tossicità di
ogni frase (scala 1–10), lo stile comunicativo (multi-etichetta) e la tensione della
conversazione, e invia i valori a una scultura cinetica controllata da Arduino.
È un progetto artistico/didattico dell'Accademia di Belle Arti.

Leggi prima: README.md, docs/ARCHITECTURE.md, docs/SCORING.md, docs/PRIVACY.md,
docs/HARDWARE.md, docs/MODELLO_LOCALE.md.

Poi rivedi, in quest'ordine:

1. MOTORE A REGOLE — shared/localAnalyzer.ts, shared/communication.ts,
   shared/scoring.ts, shared/lexicon/it.ts.
   Problemi già noti (vedi docs/MODELLO_LOCALE.md, sezione 0): umiliazioni e
   discriminazione senza parole chiave non vengono rilevate; citazioni ("mi ha detto
   «...»") e frasi rivolte a sé vengono sovrastimate; complimenti sinceri vengono
   etichettati come ironici. Proponi modifiche concrete (pattern, regole, pesi) per
   ciascun problema, indicando file e funzione.

2. PROMPT DEL MODELLO — server/prompts.ts e server/providers/analysis.ts.
   Valuta se il prompt è adatto a un modello locale di media taglia: lunghezza,
   chiarezza delle istruzioni, formato JSON richiesto, limite di 1.400 token,
   timeout, gestione delle risposte non valide. Suggerisci semplificazioni se il
   prompt è troppo lungo per un modello locale.

3. PRIVACY — verifica che nessun testo o audio lasci il computer quando AI e
   Whisper sono configurati in locale. Segnala ogni chiamata di rete verso
   l'esterno (inclusa la Web Speech API del browser).

4. HARDWARE — src/lib/hardware/protocol.ts, src/lib/hardware/HardwareBridge.ts,
   hardware/verbalis_wemos/verbalis_wemos.ino. Verifica smoothing, failsafe in caso di
   disconnessione e che una singola frase ambigua non provochi movimenti bruschi.

5. TEST — tests/. Indica quali casi mancano. Proponi nuovi test con frasi DIVERSE
   da quelle del brief originale (non riusare "Complimenti, Einstein" e simili).

Regole:
- Non riscrivere l'applicazione. Proponi modifiche mirate e piccole.
- Per ogni problema indica: file, riga o funzione, gravità (alta/media/bassa),
  perché è un problema, correzione proposta.
- Distingui ciò che hai verificato leggendo il codice da ciò che supponi.
- Non inventare file o funzioni: se non trovi qualcosa, dillo.
- Scrivi in italiano.

Formato della risposta:
## Sintesi (5 righe al massimo)
## Problemi trovati (tabella: file | gravità | problema | correzione)
## Modifiche proposte al motore a regole
## Modifiche proposte al prompt
## Nuovi test proposti
## Domande aperte
````

---

## 4. Dopo la revisione

1. Applicare **una modifica alla volta** e dopo ognuna lanciare:
   ```bash
   npm test
   npm run typecheck
   node scripts/benchmark.mjs
   ```
2. Tenere una modifica solo se i test passano **e** il banco di prova non peggiora.
3. Prima della mostra fare una prova completa in sala: microfono reale, Arduino collegato, almeno 30 minuti di funzionamento continuo, controllando temperatura e rumore del PC.
