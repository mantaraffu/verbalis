// Sweep continuo di un servo sul pin D2 = GPIO2 (ESP32 DevKit, core esp32 3.x)
// Usa direttamente il PWM LEDC: 50 Hz, impulso 500-2500 us

const int SERVO_PIN = 2;       // D2 sulla serigrafia
const int FREQ = 50;          // 50 Hz = periodo 20 ms
const int RES = 14;           // risoluzione 14 bit (0..16383)
const int MIN_US = 500;       // impulso a 0°
const int MAX_US = 2500;      // impulso a 180°
const int STEP_DELAY = 15;    // ms tra un grado e l'altro

void scriviAngolo(int angolo) {
  int us = map(angolo, 0, 180, MIN_US, MAX_US);
  uint32_t duty = (uint32_t)us * ((1 << RES) - 1) / 20000;
  ledcWrite(SERVO_PIN, duty);
}

void setup() {
  ledcAttach(SERVO_PIN, FREQ, RES);
}

void loop() {
  for (int a = 0; a <= 180; a++) {
    scriviAngolo(a);
    delay(STEP_DELAY);
  }
  for (int a = 180; a >= 0; a--) {
    scriviAngolo(a);
    delay(STEP_DELAY);
  }
}
