/*
 * VERBALIS — firmware di esempio per Arduino (protocollo seriale v1)
 * ------------------------------------------------------------------
 * Riceve righe JSON dal browser (Web Serial, 115200 baud) e traduce
 * "motion" in un movimento graduale del servo. Non riceve testo, audio
 * o dati biometrici: solo metriche già calcolate e smussate.
 *
 * Hardware minimo:
 *   - Arduino Uno/Nano/ESP32 (esempio testato come sintassi per AVR)
 *   - servo su pin 9 (segnale), alimentazione esterna consigliata
 *   - LED integrato sul pin 13 come indicatore di attività
 *
 * Libreria: Servo (inclusa nell'IDE Arduino). Nessuna dipendenza JSON.
 *
 * Formato atteso (una riga per messaggio):
 *   {"v":1,"type":"state","seq":42,"ts":...,"toxicity":7.2,
 *    "peakToxicity":8.1,"tension":5.4,"style":"sarcastic",
 *    "ambiguous":false,"confidence":0.71,"motion":0.65,"active":true}
 *
 * Se non arrivano pacchetti per 2,5 s, il movimento torna gradualmente
 * al centro e il LED si spegne. Il firmware non interpreta il testo.
 *
 * Modalità debug: invia informazioni di stato via seriale quando attiva.
 * Comandi speciali:
 *   {"test":"motion","direction":"clockwise"}  // ruota orario
 *   {"test":"motion","direction":"counter"}    // ruota antiorario
 *   {"debug":true}                             // attiva debug
 *   {"motion":0.5}                             // forza movimento diretto
 */

#include <Servo.h>
#include <math.h>
#include <stdlib.h>
#include <string.h>

// Sensore di temperatura (se presente)
static const int TEMP_PIN = A0;
static const float TEMP_OFFSET = 0.0;  // Offset per calibrazione

static const int SERVO_PIN = 9;
static const int LED_PIN = 13;
static const unsigned long FAILSAFE_MS = 2500;
static const unsigned long LOOP_MS = 20;

// Modalità debug
static bool debugMode = false;

Servo sculpture;
char lineBuffer[256];
unsigned int lineLength = 0;

float targetMotion = 0.0f;
float currentAngle = 90.0f;
bool active = false;
bool ambiguous = false;
unsigned long lastPacketAt = 0;
unsigned long lastDebugAt = 0;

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
  
  if (strstr(line, "\"type\":\"state\"") == nullptr) return;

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

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  digitalWrite(LED_PIN, LOW);
  sculpture.attach(SERVO_PIN);
  sculpture.write(90);
  currentAngle = 90.0f;
  lastPacketAt = millis();
  
  // Inizializzazione sensore temperatura
  analogReference(DEFAULT);
}

void loop() {
  readSerial();

  if (millis() - lastPacketAt > FAILSAFE_MS) {
    active = false;
    ambiguous = false;
    targetMotion = 0.0f;
  }

  // Controllo temperatura
  float temperature = readTemperature();
  if (temperature > 70.0f) {  // Soglia di sicurezza
    targetMotion = 0.0f;  // Ferma il movimento in caso di sovraccarico
    Serial.println("{\"v\":1,\"type\":\"warning\",\"temp\":true}");
  }

  // motion 0..1 → angolo 20..160 (centro 90). Lo smoothing principale
  // avviene nel browser; qui aggiungiamo un slew limit di sicurezza.
  const float desiredAngle = 20.0f + targetMotion * 140.0f;
  const float difference = desiredAngle - currentAngle;
  const float maxStep = 2.0f; // gradi per ciclo (≈100 °/s a 20 ms)
  if (difference > maxStep) currentAngle += maxStep;
  else if (difference < -maxStep) currentAngle -= maxStep;
  else currentAngle = desiredAngle;

  sculpture.write(static_cast<int>(currentAngle + 0.5f));

  if (active) {
    if (ambiguous) {
      // Lampeggio lento: dati presenti ma ambigui.
      digitalWrite(LED_PIN, (millis() / 350) % 2 == 0 ? HIGH : LOW);
    } else {
      digitalWrite(LED_PIN, HIGH);
    }
  } else {
    digitalWrite(LED_PIN, LOW);
  }

  delay(LOOP_MS);
}

// Funzione per leggere la temperatura
float readTemperature() {
  int sensorValue = analogRead(TEMP_PIN);
  float voltage = sensorValue * (5.0 / 1023.0);
  float temperatureC = (voltage - 0.5) * 100.0;  // Converte tensione in Celsius
  return temperatureC + TEMP_OFFSET;
}
