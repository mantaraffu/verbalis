/*
 * VERBALIS — firmware per Wemos D1 mini (ESP8266) + 28BYJ-48 (protocollo seriale v1)
 * ---------------------------------------------------------------------------------
 * Riceve righe JSON dal browser (Web Serial, 115200 baud) e traduce
 * "motion" in una rotazione graduale del motore passo-passo, che avvolge
 * i tiranti sulla puleggia e allunga la molla. Non riceve testo, audio
 * o dati biometrici: solo metriche già calcolate e smussate.
 *
 * Hardware:
 *   - Wemos D1 mini o clone (scheda nell'IDE: "LOLIN(WEMOS) D1 mini")
 *   - 28BYJ-48 5 V con scheda driver ULN2003
 *   - LED integrato (GPIO2 / D4, acceso con LOW) come indicatore di attività
 *
 * Collegamenti ULN2003 → D1 mini:
 *   IN1 → D0 (GPIO16)   IN2 → D1 (GPIO5)
 *   IN3 → D2 (GPIO4)    IN4 → D8 (GPIO15)
 *   +   → 5V            -   → G
 * D8 deve stare basso all'avvio: l'ingresso dell'ULN2003 lo tiene già
 * basso, quindi non serve altro. Su alcuni cloni D0 è collegato a RST
 * da un ponticello per il deep sleep: se c'è, va aperto.
 * Il motore assorbe circa 240 mA: da USB funziona, ma un alimentatore
 * 5 V esterno (con GND in comune) è più stabile.
 *
 * Il 28BYJ-48 non sa dove si trova: all'accensione la posizione attuale
 * vale come "molla a riposo" (motion = 0). Prima di accendere, ruota la
 * puleggia a mano finché i tiranti sono appena in tensione, oppure usa
 * i comandi di test per spostare lo zero.
 *
 * Quando il browser apre la porta, il D1 mini può riavviarsi (DTR/RTS).
 * La posizione è salvata nella memoria RTC, che sopravvive al riavvio
 * ma non allo spegnimento: dopo un riavvio la puleggia riparte da dove
 * era, senza perdere lo zero.
 *
 * Libreria: nessuna. La sequenza a mezzo passo è generata qui.
 *
 * Formato atteso (una riga per messaggio):
 *   {"v":1,"type":"state","seq":42,"ts":...,"toxicity":7.2,
 *    "peakToxicity":8.1,"tension":5.4,"style":"sarcastic",
 *    "ambiguous":false,"confidence":0.71,"motion":0.65,"active":true}
 *
 * Se non arrivano pacchetti per 2,5 s, la puleggia torna gradualmente
 * allo zero (molla a riposo) e il LED si spegne. Con "ambiguous":true
 * il motore gira a metà velocità.
 *
 * Comandi speciali:
 *   {"test":"motion","direction":"clockwise"}  // sposta lo zero di 1/16 di giro
 *   {"test":"motion","direction":"counter"}    // idem, verso opposto
 *   {"debug":true}                             // attiva debug
 *   {"motion":0.5}                             // forza movimento diretto
 */

#include <user_interface.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>

static const int COIL_PINS[4] = {D0, D1, D2, D8};
static const int LED_PIN = LED_BUILTIN;
static const int LED_ON = LOW;   // il LED del D1 mini è collegato al contrario
static const int LED_OFF = HIGH;

// Sensore di temperatura TMP36 su A0. Disattivato di default: con A0
// scollegato la lettura è casuale e potrebbe fermare il motore.
static const bool USE_TEMP_SENSOR = false;
static const int TEMP_PIN = A0;
static const float TEMP_OFFSET = 0.0;  // Offset per calibrazione

// 28BYJ-48: 64 mezzi passi × riduzione 1:64 ≈ 4096 mezzi passi per giro.
static const long STEPS_PER_REV = 4096;
// Rotazione della puleggia tra motion = 0 e motion = 1. Con la gola da
// r = 6 mm, 270° avvolgono circa 28 mm per tirante (≈ 57 mm di molla).
static const float RANGE_DEGREES = 270.0f;
static const long RANGE_STEPS = (long)(STEPS_PER_REV * RANGE_DEGREES / 360.0f);
static const long JOG_STEPS = STEPS_PER_REV / 16;
// Tempo minimo tra due mezzi passi: 1500 µs ≈ 10 giri/min, sicuro a 5 V.
// Con dati ambigui si raddoppia, come previsto dal protocollo.
static const unsigned long STEP_INTERVAL_US = 1500;
static const unsigned long STEP_INTERVAL_AMBIGUOUS_US = 3000;
// Se la molla si allunga nel verso sbagliato, metti true.
static const bool INVERT_DIRECTION = false;

static const unsigned long FAILSAFE_MS = 2500;
static const unsigned long LOOP_MS = 20;

static const uint8_t HALF_STEP[8][4] = {
  {1, 0, 0, 0}, {1, 1, 0, 0}, {0, 1, 0, 0}, {0, 1, 1, 0},
  {0, 0, 1, 0}, {0, 0, 1, 1}, {0, 0, 0, 1}, {1, 0, 0, 1},
};

// Posizione salvata nella memoria RTC (sopravvive al riavvio da USB).
static const uint32_t RTC_MAGIC = 0x56455242;  // "VERB"
struct RtcPosition {
  uint32_t magic;
  int32_t step;
  int32_t phase;
  uint32_t check;
};

// Modalità debug
static bool debugMode = false;

char lineBuffer[256];
unsigned int lineLength = 0;

float targetMotion = 0.0f;
long currentStep = 0;     // posizione logica: 0 = molla a riposo
long jogRemaining = 0;    // passi fisici da fare senza cambiare la posizione logica
int phase = 0;
bool coilsOn = false;
bool active = false;
bool ambiguous = false;
unsigned long lastPacketAt = 0;
unsigned long lastDebugAt = 0;
unsigned long lastStepAt = 0;
unsigned long lastControlAt = 0;

float readTemperature();

bool extractNumber(const char *source, const char *key, float &out) {
  const char *position = strstr(source, key);
  if (position == nullptr) return false;
  position += strlen(key);
  while (*position == ' ' || *position == ':' || *position == '"') position++;
  char *end = nullptr;
  const float value = strtod(position, &end);
  if (end == position) return false;
  if (!isfinite(value)) return false;
  out = value;
  return true;
}

bool extractBool(const char *source, const char *key) {
  const char *position = strstr(source, key);
  if (position == nullptr) return false;
  position += strlen(key);
  while (*position == ' ' || *position == ':' || *position == '"') position++;
  return strncmp(position, "true", 4) == 0;
}

void writeCoils(int newPhase) {
  for (int i = 0; i < 4; i++) {
    digitalWrite(COIL_PINS[i], HALF_STEP[newPhase][i] ? HIGH : LOW);
  }
  coilsOn = true;
}

uint32_t rtcCheck(const RtcPosition &saved) {
  return saved.magic ^ (uint32_t)saved.step ^ ((uint32_t)saved.phase << 16) ^ 0xA5A5A5A5;
}

void savePosition() {
  RtcPosition saved = {RTC_MAGIC, (int32_t)currentStep, (int32_t)phase, 0};
  saved.check = rtcCheck(saved);
  ESP.rtcUserMemoryWrite(0, reinterpret_cast<uint32_t *>(&saved), sizeof(saved));
}

void restorePosition() {
  // All'accensione la memoria RTC contiene valori casuali: si parte da zero.
  if (ESP.getResetInfoPtr()->reason == REASON_DEFAULT_RST) return;
  RtcPosition saved;
  if (!ESP.rtcUserMemoryRead(0, reinterpret_cast<uint32_t *>(&saved), sizeof(saved))) return;
  if (saved.magic != RTC_MAGIC || saved.check != rtcCheck(saved)) return;
  if (saved.step < 0 || saved.step > RANGE_STEPS || saved.phase < 0 || saved.phase > 7) return;
  currentStep = saved.step;
  phase = saved.phase;
}

void releaseCoils() {
  if (!coilsOn) return;
  for (int i = 0; i < 4; i++) digitalWrite(COIL_PINS[i], LOW);
  coilsOn = false;
}

// Un mezzo passo fisico. direction: +1 avvolge (allunga la molla), -1 rilascia.
void stepOnce(int direction) {
  if (INVERT_DIRECTION) direction = -direction;
  phase = (phase + direction + 8) % 8;
  writeCoils(phase);
}

void handleLine(char *line) {
  if (strstr(line, "\"type\":\"hello\"") != nullptr) {
    Serial.println("{\"v\":1,\"type\":\"ack\",\"app\":\"VERBALIS\"}");
    return;
  }

  // Modalità debug: verifica se è un comando di debug
  if (strstr(line, "\"debug\":true") != nullptr) {
    debugMode = true;
    Serial.println("{\"v\":1,\"type\":\"debug\",\"mode\":\"enabled\"}");
    return;
  }

  // Test: sposta fisicamente la puleggia senza cambiare la posizione
  // logica, così lo zero si può regolare con la molla a riposo.
  if (strstr(line, "\"test\":\"motion\"") != nullptr) {
    if (strstr(line, "\"clockwise\"") != nullptr) jogRemaining += JOG_STEPS;
    else if (strstr(line, "\"counter\"") != nullptr) jogRemaining -= JOG_STEPS;
    Serial.println("{\"v\":1,\"type\":\"test\",\"jog\":true}");
    return;
  }

  if (strstr(line, "\"type\":\"state\"") == nullptr) {
    // Movimento diretto: {"motion":0.5}
    float motion = 0;
    if (extractNumber(line, "\"motion\"", motion)) {
      targetMotion = constrain(motion, 0.0f, 1.0f);
      active = true;
      ambiguous = false;
      lastPacketAt = millis();
    }
    return;
  }

  float version = 0;
  float toxicity = 0;
  float peakToxicity = 0;
  float tension = 0;
  float motion = 0;
  if (!extractNumber(line, "\"v\"", version) || (int)version != 1) return;
  if (!extractNumber(line, "\"toxicity\"", toxicity)) return;
  if (!extractNumber(line, "\"peakToxicity\"", peakToxicity)) return;
  if (!extractNumber(line, "\"tension\"", tension)) return;
  if (!extractNumber(line, "\"motion\"", motion)) return;

  toxicity = constrain(toxicity, 1.0f, 10.0f);
  peakToxicity = constrain(peakToxicity, 1.0f, 10.0f);
  tension = constrain(tension, 1.0f, 10.0f);
  targetMotion = constrain(motion, 0.0f, 1.0f);
  active = extractBool(line, "\"active\"");
  ambiguous = extractBool(line, "\"ambiguous\"");
  lastPacketAt = millis();

  // Invia informazioni di debug ogni secondo
  if (debugMode && millis() - lastDebugAt > 1000) {
    Serial.print("{\"v\":1,\"type\":\"debug\",\"active\":");
    Serial.print(active ? "true" : "false");
    Serial.print(",\"motion\":");
    Serial.print(targetMotion, 2);
    Serial.print(",\"step\":");
    Serial.print(currentStep);
    Serial.print(",\"toxicity\":");
    Serial.print(toxicity, 1);
    Serial.print(",\"tension\":");
    Serial.print(tension, 1);
    Serial.println("}");
    lastDebugAt = millis();
  }
}

void readSerial() {
  while (Serial.available() > 0) {
    const char character = static_cast<char>(Serial.read());
    if (character == '\n' || character == '\r') {
      if (lineLength > 0) {
        lineBuffer[lineLength] = '\0';
        handleLine(lineBuffer);
        lineLength = 0;
      }
    } else if (lineLength < sizeof(lineBuffer) - 1) {
      lineBuffer[lineLength++] = character;
    } else {
      // Riga troppo lunga: scartala per non bloccare la lettura.
      lineLength = 0;
    }
  }
}

void updateControl() {
  if (millis() - lastPacketAt > FAILSAFE_MS) {
    active = false;
    ambiguous = false;
    targetMotion = 0.0f;
  }

  // Controllo temperatura
  if (USE_TEMP_SENSOR) {
    float temperature = readTemperature();
    if (temperature > 70.0f) {  // Soglia di sicurezza
      targetMotion = 0.0f;  // Rilascia la molla in caso di sovraccarico
      Serial.println("{\"v\":1,\"type\":\"warning\",\"temp\":true}");
    }
  }

  if (active) {
    if (ambiguous) {
      // Lampeggio lento: dati presenti ma ambigui.
      digitalWrite(LED_PIN, (millis() / 350) % 2 == 0 ? LED_ON : LED_OFF);
    } else {
      digitalWrite(LED_PIN, LED_ON);
    }
  } else {
    digitalWrite(LED_PIN, LED_OFF);
  }
}

// motion 0..1 → 0..RANGE_STEPS. Lo smoothing principale avviene nel
// browser; qui la velocità massima del motore fa da slew limit.
void updateStepper() {
  const unsigned long interval = ambiguous ? STEP_INTERVAL_AMBIGUOUS_US : STEP_INTERVAL_US;
  if (micros() - lastStepAt < interval) return;

  if (jogRemaining != 0) {
    const int direction = jogRemaining > 0 ? 1 : -1;
    stepOnce(direction);
    jogRemaining -= direction;
    savePosition();
    lastStepAt = micros();
    return;
  }

  const long targetStep = lround(targetMotion * RANGE_STEPS);
  if (targetStep != currentStep) {
    const int direction = targetStep > currentStep ? 1 : -1;
    stepOnce(direction);
    currentStep += direction;
    savePosition();
    lastStepAt = micros();
  } else if (currentStep == 0) {
    // Molla a riposo: spegni le bobine perché il motore non scaldi.
    // Altrove restano alimentate per tenere la molla in tensione.
    releaseCoils();
  }
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LED_OFF);
  for (int i = 0; i < 4; i++) {
    pinMode(COIL_PINS[i], OUTPUT);
    digitalWrite(COIL_PINS[i], LOW);
  }
  restorePosition();
  savePosition();
  lastPacketAt = millis();
}

void loop() {
  readSerial();

  if (millis() - lastControlAt >= LOOP_MS) {
    lastControlAt = millis();
    updateControl();
  }

  updateStepper();
}

// Legge un TMP36 su A0. Sul D1 mini A0 accetta 0–3,3 V (partitore interno).
float readTemperature() {
  int sensorValue = analogRead(TEMP_PIN);
  float voltage = sensorValue * (3.3 / 1023.0);
  float temperatureC = (voltage - 0.5) * 100.0;  // Converte tensione in Celsius
  return temperatureC + TEMP_OFFSET;
}
