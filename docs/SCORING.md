# Metodo di analisi e scoring

VERBALIS distingue due livelli:

1. **Livello comunicativo pubblico** — stile multi-label, tossicità **1–10**, tensione **1–10**,
   confidenza e ambiguità. È quello mostrato nella dashboard, nel report e inviato all'hardware.
2. **Indice interno 0–100** — punteggio storico usato per grafici, filtri e compatibilità. Resta
   disponibile, ma non è più l'unica lettura della conversazione.

Entrambi riguardano l'**espressione linguistica**, non la persona. Non sono misure scientifiche,
diagnosi o giudizi sulla personalità.

## Stili comunicativi

La classificazione è **multi-label**: una frase può avere più etichette. Lo stile è indipendente
dalla tossicità.

| Stile | Lettura tipica |
| --- | --- |
| Neutro | Nessun marcatore prevalente |
| Serio | Contenuto informativo o critico senza attacco |
| Umoristico | Battuta, gioco verbale, assenza di attacco |
| Ironico | Significato letterale ribaltato, senza attacco esplicito |
| Sarcastico | Ironia con intento derisorio o svalutante |
| Passivo-aggressivo | Rassegnazione, rassicurazione apparente, riferimento implicito |
| Provocatorio | Provocazione o sfida, non necessariamente attacco |
| Aggressivo | Attacco diretto alla persona o al gruppo |
| Critico | Critica a contenuto, comportamento o idea |
| Giocoso | Tono leggero, complicità, gioco |
| Ambiguo | Evidenze insufficienti per una lettura affidabile |

La dashboard mostra lo stile prevalente, le etichette secondarie e la distribuzione. La priorità
per lo stile prevalente favorisce sarcasmo, aggressione, passivo-aggressivo e provocazione, ma
quando prevale una critica senza attacco la lettura è **seria**.

## Tossicità 1–10

La tossicità valuta il **significato complessivo nel contesto**. Non sono automaticamente tossicità:

- negatività, serietà, disaccordo o critica;
- una parolaccia isolata senza attacco;
- una citazione o un discorso riportato;
- un'ironia o una battuta senza attacco.

### Derivazione

```
base = 1 + (punteggio interno / 100) × 9
```

Poi si applicano pavimenti e tetti semantici:

| Situazione | Effetto |
| --- | --- |
| Minaccia o incitamento all'odio | almeno 8.5 |
| Discriminazione | almeno 8 |
| Umiliazione rivolta a una persona/gruppo | almeno 6.5 |
| Insulto rivolto a una persona/gruppo | almeno 6 |
| Intimidazione o manipolazione | almeno 5.5 |
| Sarcasmo + attacco | almeno 7 |
| Aggressività + destinatario | almeno 5.5 |
| Passivo-aggressivo + destinatario | almeno 4 (max 6 senza attacco) |
| Provocazione senza attacco | almeno 2.5 |
| Scherzo dichiarato + attacco | almeno 7 |
| Solo volgarità | max 3 |
| Solo critica o dissenso | max 2 |
| Ironia/battuta senza attacco | max 3 |
| Destinatario «idea» senza attacco | max 3 |
| Autoriferimento | max 4 |
| Citazione o discorso riportato | −1 |
| Contesto ipotetico | −1 |
| Negazione | −1.5 |

Il risultato è limitato a **1–10** e arrotondato a un decimale.

> **Regola chiave:** ironia e scherzo dichiarato riducono l'intensità solo quando non c'è attacco.
> Con un attacco presente, la battuta non cancella l'insulto o l'umiliazione.

## Tensione 1–10

La tensione è **separata dalla tossicità**. Misura l'accumulo del conflitto nella finestra recente:

- rapporto di frasi ostili;
- frasi ostili consecutive;
- categorie d'attacco distinte;
- accelerazione della tossicità;
- flag di escalation;
- riparazioni e cambi di tono.

Una singola frase ostile parte da un valore contenuto:

```
tensione = 1 + max(0, tossicità - 4) × 0.45
```

Con una sequenza, il valore cresce in base a ostilità ripetuta, consecutività, categorie distinte e
delta di tossicità. Il **trend** confronta la media delle ultime 3 frasi con le 3 precedenti:

- `rising` se il delta è ≥ 0.55;
- `falling` se il delta è ≤ −0.55;
- `stable` altrimenti;
- `unknown` senza cronologia.

La tensione non è una copia della tossicità: una conversazione con molte critiche serie può avere
tossicità bassa e tensione moderata; una singola minaccia può avere tossicità alta e tensione
ancora contenuta.

## Contesto breve

La finestra contestuale è configurabile in **30 o 60 secondi** (default 60). Il client invia al
server le frasi recenti già analizzate, con:

- testo, categorie e stile;
- tossicità e tensione;
- confidenza, destinatario e flag;
- timestamp.

Il modello distingue destinatario diretto e citazione, ripetizioni, escalation, scherzo,
provocazione e riparazione. La finestra non viene conservata oltre la sessione.

## Confidenza e ambiguità

Ogni classificazione ha una confidenza **0–1**, distinta dalla tossicità:

- più evidenze e multi-parola aumentano la confidenza;
- negazioni, citazioni, ipotetici e storia ostile la riducono;
- con AI, la confidenza dichiarata dal modello viene validata e limitata.

La frase è marcata **Ambiguo** quando la confidenza di stile è insufficiente o quando una frase
molto breve non ha abbastanza indizi. L'ambiguità non inventa intenzioni: segnala che le evidenze
non bastano.

La **prosodia** (volume, variabilità, pause, ritmo, enfasi) può aumentare o ridurre leggermente la
confidenza dello stile e aggiungere note. **Non modifica mai la tossicità**. Le risate non sono
rilevate in questa versione.

## Indice interno 0–100

### Categorie

| Chiave | Etichetta | Peso |
| --- | --- | --- |
| `insult` | Insulti personali | 1.00 |
| `aggression` | Aggressività verbale | 1.05 |
| `threat` | Minacce | 1.12 |
| `discrimination` | Linguaggio discriminatorio | 1.10 |
| `hate` | Incitamento all'odio | 1.15 |
| `humiliation` | Umiliazione e svalutazione | 1.05 |
| `manipulation` | Manipolazione verbale | 0.98 |
| `profanity` | Linguaggio volgare | 0.78 |
| `sarcasm` | Sarcasmo aggressivo | 0.92 |
| `intimidation` | Intimidazione | 1.06 |

Una frase può attivare più categorie. Il fattore applicato è il **peso massimo**, non la somma.

### Punteggio della frase

```
severityRaw ∈ [0, 100]
categoryFactor = max(weight)   // 1.0 se nessuna categoria
score = clamp(round(severityRaw × categoryFactor), 0, 100)
```

### Modulazioni contestuali locali

L'analizzatore locale riduce la severità con:

- **negazione**: ×0.12;
- **citazione o discorso riportato**: ×0.45–0.55;
- **ipotetico esplicito**: ×0.35;
- **auto-direzione**: ×0.55;
- **ironia o scherzo senza attacco**: ×0.65 (con attacco: ×0.96, o ×0.88 con scherzo dichiarato);
- **attenuatori**: ×0.80.

Aumenta con intensificatori (×1.10), destinatario diretto (×1.08), urla/punteggiatura enfatica
(×1.06) ed escalation.

> Una minaccia condizionale reale («Se continui così, te la faccio pagare») non è un esempio
> ipotetico. Il contesto ipotetico richiede marcatori espliciti.

### Tetti anti falsi positivi

| Situazione | Tetto |
| --- | --- |
| Solo volgarità, nessuna categoria d'attacco | 35 |
| Critica o dissenso senza categorie d'attacco | 25 |
| Svalutazione autoriferita | 45 |
| Destinatario «idea» senza odio/minaccia/discriminazione | 35 |

### Bande interne

| Banda | Intervallo |
| --- | --- |
| Rispettoso | 0–19 |
| Problematico | 20–39 |
| Moderato | 40–59 |
| Elevato | 60–79 |
| Molto elevato | 80–100 |

La dashboard pubblica mostra la scala 1–10; le bande interne restano per grafici e report storici.

### Conversazione

```
n ≥ 3:   score = 0.60 × mediaPesata + 0.25 × p90 + 0.15 × picco
n < 3:   score = 0.40 × mediaPesata + 0.30 × p90 + 0.30 × picco
```

La media interna è pesata per confidenza (`0.5 + 0.5 × confidence`). La tossicità conversazionale
1–10 usa una media pesata analoga; il picco resta visibile separatamente.

### Riepilogo categorie

Nel riepilogo UI una categoria viene conteggiata per le frasi con **tossicità ≥ 5/10**. La funzione
storica interna continua a usare la soglia 40/100.

## Ruolo del provider AI

Con un LLM configurato, il modello restituisce per ogni frase: stili multipli, stile prevalente,
tossicità 1–10, tensione, ambiguità, ruolo nel contesto, spiegazione semantica, categorie,
destinatario, confidenza e motivazione. Il server valida la struttura, scarta categorie sconosciute,
limita i valori e completa i campi mancanti con la derivazione deterministica. In caso di errore o
output incompleto, le frasi mancanti sono analizzate localmente e la risposta lo dichiara.

## Limiti

- Il contesto è ricostruito da una finestra limitata, non dall'intera conversazione.
- Ironia, impliciti e minacce velate possono sfuggire o essere sovrastimate.
- Il lessico locale è finito e trasparente: non comprende il significato profondo.
- Culture, lingue e registri diversi possono richiedere soglie differenti.
- La prosodia è un indizio tecnico, non una prova di intenzione.
- Il punteggio non è una prova, non è consulenza legale e non sostituisce una valutazione umana.

Per questi motivi l'interfaccia mostra sempre stile, tossicità, tensione, confidenza, categoria,
frase responsabile e spiegazione: il numero non va letto da solo.
