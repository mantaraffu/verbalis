# Privacy e sicurezza

VERBALIS è progettato per ridurre al minimo i dati trattati. Il principio è semplice: **l'audio non
viene conservato**, le trascrizioni restano in memoria, la prosodia è solo un indicatore derivato e
ogni invio esterno richiede un consenso esplicito.

## Cosa viene trattato

| Dato | Dove vive | Persistenza |
| --- | --- | --- |
| Audio del microfono | Browser e, se attiva, memoria del server durante la richiesta | Nessuna |
| Trascrizione | Memoria della scheda (`SessionEngine`) | Nessuna |
| Analisi, stile, tossicità, tensione | Memoria della scheda | Nessuna |
| Indicatori prosodici (volume, ritmo, pause, enfasi) | Memoria della scheda | Nessuna |
| Finestra contestuale (30/60 s) | Memoria della scheda; inviata al server solo con la richiesta di analisi | Nessuna oltre la sessione |
| Report PDF | Generato nel browser, scaricato sul dispositivo | Gestito dall'utente |
| Impostazioni (lingua, STT, finestra contestuale) | `localStorage` | Persistente finché non cancellate |
| Consenso | `sessionStorage` | Fino alla chiusura della scheda |
| Metriche hardware | Browser → porta seriale locale | Nessuna |
| Chiavi API | Variabili d'ambiente del server | Mai nel browser |

Non esistono database, account, analytics di terze parti o tracciamento pubblicitario.

## Consenso

Sono previsti due consensi distinti:

1. **Microfono** — obbligatorio per l'ascolto dal vivo. L'audio non parte finché non viene concesso.
2. **Invio del testo a un provider AI esterno** — opzionale e revocabile. Se assente, l'analisi usa
   il motore locale e il testo non lascia la macchina (tranne che per la trascrizione del browser,
   gestita dal fornitore del browser).

La modalità DEMO non richiede microfono né chiavi: la trascrizione è simulata, l'analisi è reale e
locale (o AI solo se il consenso cloud è attivo).

La connessione hardware richiede sempre un gesto esplicito dell'utente e può essere revocata
scollegando la porta.

## Trascrizione

- **Web Speech API (browser).** Il riconoscimento può essere erogato dal fornitore del browser
  (ad esempio Google per Chrome). VERBALIS non controlla quel trattamento: valgono le informative
  del browser. L'interfaccia lo dichiara.
- **Whisper server.** I segmenti audio sono inviati al provider configurato (`OpenAI`, `Groq` o
  endpoint personalizzato) e non vengono scritti su disco dal server VERBALIS. Il provider applica
  le proprie politiche di conservazione.
- **DEMO / testo.** Nessun audio viene acquisito o inviato.

## Analisi

- **Motore locale.** Gira interamente nella pagina (o nel server, per le richieste API). Nessun
  dato esce dalla macchina.
- **Provider AI.** Se configurato e autorizzato, il testo delle frasi (non l'audio) viene inviato
  all'endpoint scelto, insieme alla finestra contestuale delle frasi recenti. Il server non registra
  il contenuto delle frasi nei log; registra solo messaggi di errore sintetici, con eventuali token
  API oscurati.

## Prosodia

- Volume, variabilità, pause, ritmo ed enfasi sono calcolati come indicatori aggregati dal flusso
  del microfono. Non viene salvata alcuna forma d'onda o registrazione.
- Non identifichiamo il parlante e non usiamo la voce per diagnosi, emozioni o giudizi sulla
  personalità.
- Gli indicatori possono ritoccare la **confidenza dello stile** e aggiungere note. **Non modificano
  mai la tossicità**.
- Il rilevamento delle risate non è disponibile: richiederebbe un modello audio dedicato.

## Hardware

- Se colleghi Arduino o una scultura via Web Serial, il browser invia solo tossicità corrente,
  picco, tensione e un valore di movimento già smussato.
- Nessun testo, audio, trascrizione o identificatore personale viene inviato via seriale.
- Il firmware non conserva dati e non ha rete.
- La porta viene aperta solo dopo un gesto utente e chiusa allo scollegamento o alla chiusura della
  pagina. Un errore seriale non blocca l'analisi.

## Sicurezza lato server

- Chiavi API solo in variabili d'ambiente; mai serializzate nelle risposte o nel bundle.
- Header di sicurezza: `X-Content-Type-Options`, `Referrer-Policy`, `X-Frame-Options`,
  `Permissions-Policy` (microfono solo same-origin), `Cross-Origin-Opener-Policy`; CSP completa in
  produzione.
- CORS ristretto a stessa origine, localhost e origini esplicitamente autorizzate.
- Upload audio in memoria, con filtro MIME e limite di dimensione.
- Rate limit per IP su analisi e trascrizione.
- Messaggi di errore pubblici privi di dettagli interni o segreti.
- Validazione di prosodia e cronologia contestuale per evitare payload arbitrari o molto grandi.

## Controllo dell'utente

- **Elimina dati** cancella segmenti, analisi, stile, tossicità, tensione, prosodia, report e
  trascrizione parziale dalla memoria.
- **Cancella trascrizioni e report** in *Sorgenti → Impostazioni* fa la stessa cosa senza toccare
  consenso e impostazioni.
- La finestra contestuale è configurabile (30/60 s) e non conserva dati oltre la sessione.
- Il report PDF viene creato solo su azione esplicita e scaricato localmente.
- La chiusura o il ricaricamento della scheda elimina i contenuti della sessione.
- Le impostazioni possono essere rimosse cancellando i dati del sito dal browser.

## Cosa VERBALIS non fa

- Non identifica persone, voci o biometricamente gli speaker.
- Non conserva registrazioni audio.
- Non rileva emozioni, intenzioni o risate come prove.
- Non costruisce profili o punteggi di personalità.
- Non condivide dati con terze parti oltre ai provider configurati dall'utente.
- Non usa i contenuti per addestrare modelli.

## Limitazioni e responsabilità

La trascrizione automatica può contenere errori che influenzano l'analisi. La prosodia può essere
influenzata da microfono, rumore e auto-gain. L'utente resta responsabile del trattamento dei dati di
terzi registrati durante una conversazione e deve rispettare le normative applicabili (ad esempio
consenso degli interlocutori, GDPR, norme sull'uso di registrazioni). VERBALIS è uno strumento di
supporto, non una consulenza legale.
