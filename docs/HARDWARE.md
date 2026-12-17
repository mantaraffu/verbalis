# Hardware: Wemos D1 mini, 28BYJ-48, Web Serial e scultura

VERBALIS pilota la scultura tramite un **Wemos D1 mini** (ESP8266, anche clone) e un motore
passo-passo **28BYJ-48**, collegati al browser via **Web Serial**. Il motore ruota una puleggia a
due gole che avvolge i tiranti e allunga la molla (vedi `hardware/case/` nel progetto della
scocca). Resta disponibile anche il firmware di esempio per Arduino con servo. Il confine
è deliberato:

- il browser acquisisce audio, trascrive, analizza stile, tossicità, tensione e prosodia;
- il browser calcola un valore di movimento già smussato;
- la scheda riceve **solo metriche derivate** e gestisce il movimento fisico.

La scheda **non riceve testo, audio, trascrizioni o identificatori personali**. Non prende decisioni
semantiche: esegue il movimento richiesto.

---

## Requisiti

### Browser

- **Chrome o Edge desktop** (Web Serial API).
- Pagina servita da `http://localhost` oppure HTTPS.
- Un gesto esplicito dell'utente (clic su *Collega Arduino*).
- Firefox e Safari non espongono Web Serial: l'interfaccia mostra un fallback esplicito.

### Hardware (configurazione della scultura)

- **Wemos D1 mini** o clone (ESP8266, convertitore USB CH340).
- Motore passo-passo **28BYJ-48 5 V** con scheda driver **ULN2003**.
- Cavo USB **dati** (non solo ricarica).
- Firmware: [`hardware/verbalis_wemos/verbalis_wemos.ino`](../hardware/verbalis_wemos/verbalis_wemos.ino).
- Nell'IDE Arduino: core **esp8266** (Gestore schede), scheda **LOLIN(WEMOS) D1 mini (clone)**.
  Nessuna libreria esterna: la sequenza dei passi è scritta nel firmware.

### Collegamento ULN2003 → D1 mini

| ULN2003 | D1 mini | GPIO |
| --- | --- | --- |
| IN1 | D0 | 16 |
| IN2 | D1 | 5 |
| IN3 | D2 | 4 |
| IN4 | D8 | 15 |
| + | 5V | — |
| − | G | — |

> - D8 deve essere basso all'avvio: l'ingresso dell'ULN2003 lo tiene già basso, non serve altro.
> - Su alcuni cloni D0 è collegato a RST da un ponticello per il deep sleep: se c'è, va aperto.
> - Il motore assorbe circa 240 mA: da USB funziona, ma un alimentatore 5 V esterno (GND in comune)
>   è più stabile.
> - Il LED integrato (D4) indica attività: acceso con dati attivi, lampeggio lento se il risultato è
>   ambiguo, spento senza dati.

### Escursione e zero

- `motion` 0 → 1 corrisponde a **270°** di puleggia (≈ 3072 mezzi passi, circa 28 mm di tirante per
  lato con la gola da r = 6 mm). Si cambia con `RANGE_DEGREES`.
- Il 28BYJ-48 non ha un fine corsa: **all'accensione la posizione attuale vale come zero** (molla a
  riposo). Prima di dare corrente, ruota la puleggia a mano finché i tiranti sono appena tesi.
- Quando Chrome apre la porta, il D1 mini può riavviarsi (DTR/RTS). La posizione è salvata nella
  memoria RTC, che sopravvive al riavvio ma non allo spegnimento: lo zero non si perde.
- Se la molla si accorcia invece di allungarsi, imposta `INVERT_DIRECTION = true` nel firmware.
- Il sensore di temperatura su A0 è disattivato (`USE_TEMP_SENSOR = false`): con A0 scollegato la
  lettura è casuale e fermerebbe il motore.

### Alternativa: Arduino con servo

Il firmware di esempio [`hardware/verbalis_arduino/verbalis_arduino.ino`](../hardware/verbalis_arduino/verbalis_arduino.ino)
usa un Arduino Uno/Nano con un servo sul pin 9 (alimentazione esterna, GND in comune) e il LED sul
pin 13. Usa lo stesso protocollo, quindi l'app funziona allo stesso modo.

---

## Protocollo seriale v1

- Trasporto: USB seriale.
- Baud rate: **115200**.
- Formato: **JSON Lines** (una riga JSON per messaggio, terminata da `\n`).
- Direzione: browser → Arduino per lo stato; Arduino → browser solo per `ack`.
- Cadenza: circa **100 ms** durante una sessione attiva.
- Estensioni: qualsiasi nuovo campo deve essere opzionale e ignorato dai firmware v1. Non
  rinominare i campi esistenti senza incrementare `v`.

### Handshake

Alla connessione il browser invia:

```json
{"v":1,"type":"hello","app":"VERBALIS","baud":115200}
```

Il firmware risponde (una volta):

```json
{"v":1,"type":"ack","app":"VERBALIS"}
```

### Stato

```json
{
  "v": 1,
  "type": "state",
  "seq": 42,
  "ts": 1730000000000,
  "toxicity": 7.2,
  "peakToxicity": 8.1,
  "tension": 5.4,
  "style": "sarcastic",
  "ambiguous": false,
  "confidence": 0.71,
  "motion": 0.65,
  "active": true
}
```

| Campo | Tipo | Significato |
| --- | --- | --- |
| `v` | number | Versione protocollo. Attualmente `1`. |
| `type` | string | `state`, `hello` o `ack`. |
| `seq` | number | Contatore crescente dei messaggi di stato. |
| `ts` | number | Timestamp Unix in millisecondi (lato browser). |
| `toxicity` | number | Tossicità corrente smussata, scala **1–10**. |
| `peakToxicity` | number | Picco di tossicità della sessione, scala **1–10**. |
| `tension` | number | Tensione corrente smussata, scala **1–10**. |
| `style` | string | Etichetta di stile prevalente. Solo informativa. |
| `ambiguous` | boolean | Evidenze insufficienti: il firmware rallenta il movimento. |
| `confidence` | number | Confidenza 0–1. Non modifica la tossicità. |
| `motion` | number | Movimento suggerito 0–1, già smussato. |
| `active` | boolean | `false` quando non c'è un'analisi attiva o la tossicità è neutra. |

### Formula del movimento

```
motion = 0.8 × normalize(toxicity) + 0.2 × normalize(tension)
normalize(x) = clamp((x - 1) / 9, 0, 1)
```

- **La tossicità guida il movimento** (80%).
- **La tensione lo modula** (20%).
- **Lo stile non entra nella formula**: un'etichetta ironica o provocatoria non deforma la scultura.
- La prosodia non entra nella formula e non modifica la tossicità.

### Smoothing

Nel browser:

- tossicità: `alpha = 0.12` (0.045 se la frase è ambigua);
- tensione: `alpha = 0.08` (0.035 se ambigua);
- aggiornamento del loop: 100 ms;
- il picco non viene smussato verso il basso durante la sessione.

Nel firmware (D1 mini + 28BYJ-48):

- velocità massima del motore come slew limit: 1 mezzo passo ogni 1,5 ms (≈ 10 giri/min, escursione
  completa in circa 2,4 s);
- con `ambiguous: true` la velocità si dimezza;
- failsafe: se non arrivano pacchetti per 2,5 s, la puleggia torna gradualmente a zero (molla a
  riposo) e il LED si spegne;
- a zero le bobine si spengono per non scaldare il motore; altrove restano alimentate per tenere la
  molla in tensione.

Nel firmware Arduino con servo: slew limit di circa 2° per ciclo (20 ms) e failsafe dopo 2,5 s.

---

## Installazione del firmware

1. Apri `hardware/verbalis_wemos/verbalis_wemos.ino` nell'IDE Arduino.
2. Seleziona la scheda **LOLIN(WEMOS) D1 mini (clone)** e la porta USB (su macOS
   `/dev/cu.usbserial-…`).
3. Carica lo sketch.
4. Chiudi il monitor seriale dell'IDE prima di collegare il browser: la porta può essere occupata.

Da terminale, con `arduino-cli`:

```bash
arduino-cli compile --upload -p /dev/cu.usbserial-XXXX \
  --fqbn esp8266:esp8266:d1_mini_clone hardware/verbalis_wemos
```

Mentre l'app è collegata la porta è occupata: clicca **Scollega** prima di caricare un nuovo
firmware.

---

## Uso nell'app

1. Apri VERBALIS in Chrome/Edge desktop su `localhost` o HTTPS.
2. Clicca l'icona **USB** nell'header oppure apri *Sorgenti → Hardware*.
3. Clicca **Collega Arduino** e seleziona la porta nella finestra del browser.
4. Avvia ascolto, demo o analisi di un testo.
5. Controlla i valori e il movimento nel pannello *Uscita hardware*.
6. Usa **Scollega** per chiudere la porta. Se il cavo viene rimosso, l'app mostra un errore e
   continua a funzionare: nessuna analisi viene bloccata.

### Browser senza Web Serial

Se Web Serial non è disponibile, l'app resta completamente utilizzabile. Per pilotare comunque
l'hardware serve un **bridge locale** che:

1. riceva gli stessi messaggi JSON Lines dal browser (ad esempio via WebSocket locale);
2. li inoltri alla porta seriale a 115200 baud;
3. non registri testo o audio;
4. implementi lo stesso protocollo v1.

Un bridge di questo tipo è un componente esterno e non è incluso nel bundle: usare `pyserial`
(Python) o `serialport` (Node) è una scelta opzionale dell'utente. Non aggiungere dipendenze al
frontend per aggirare Web Serial.

---

## Test

### Test automatici (nessun hardware)

```bash
npm test
```

Coprono:

- formula del movimento;
- smoothing e rallentamento su ambiguità;
- clamping e payload JSON;
- assenza di `NaN` con input invalido;
- stato `unsupported` senza Web Serial.

### Test del motore senza l'app

Lo script [`hardware/verbalis_wemos/test_motore.py`](../hardware/verbalis_wemos/test_motore.py)
invia gli stessi messaggi dell'app (metà corsa, fine corsa, ritorno a zero) e stampa la posizione in
passi riportata dal firmware:

```bash
pip install pyserial
python3 hardware/verbalis_wemos/test_motore.py /dev/cu.usbserial-XXXX
```

Risultato atteso: `ack`, poi `step` che sale a 1536, poi a 3072 e torna a 0.

### Comandi di test del firmware

| Comando | Effetto |
| --- | --- |
| `{"debug":true}` | Ogni secondo il firmware risponde con `active`, `motion`, `step`, tossicità e tensione. |
| `{"motion":0.5}` | Movimento diretto, senza un messaggio `state` completo. |
| `{"test":"motion","direction":"clockwise"}` | Sposta lo zero di 1/16 di giro (regolazione della molla a riposo). |
| `{"test":"motion","direction":"counter"}` | Idem, nel verso opposto. |

### Test manuale con la scheda

1. Carica il firmware e apri un monitor seriale a 115200: dovresti vedere `ack` dopo `hello`.
2. Invia una riga di prova:
   ```json
   {"v":1,"type":"state","seq":1,"toxicity":9,"peakToxicity":9,"tension":5,"motion":0.85,"active":true}
   ```
   La puleggia deve ruotare gradualmente e allungare la molla.
3. Invia un valore `motion` basso (`0.1`) e verifica il ritorno graduale.
4. Interrompi l'invio: dopo 2,5 s la puleggia deve tornare a zero e il LED spegnersi.
5. Invia JSON malformato: il firmware deve ignorarlo senza bloccarsi.
6. Scollega il cavo USB durante una sessione: l'app deve mostrare l'errore e continuare a
   funzionare; ricollega e riconnetti.

### Test browser

1. Chrome/Edge desktop, `npm run dev`, apri `http://localhost:5173`.
2. Header → icona USB → *Collega Arduino*.
3. Concedi la porta; verifica stato *Connesso* e `portLabel`.
4. Avvia la demo: il pannello hardware deve mostrare tossicità, picco, tensione e movimento.
5. Verifica che una frase ironica senza attacco non produca un picco di movimento.
6. Apri un browser senza Web Serial (Firefox/Safari): deve comparire il fallback, senza errori
   bloccanti.

---

## Sicurezza e privacy

- Il collegamento è sempre avviato da un gesto utente.
- Non vengono inviati testo, audio, trascrizioni o dati biometrici.
- Il firmware non conserva dati e non ha rete.
- L'app valida e limita i valori prima dell'invio; il firmware applica un secondo clamp.
- Un errore seriale non blocca l'analisi: la sessione continua e l'utente può riconnettersi.
