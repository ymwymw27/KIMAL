// LITTLE BROTHER 조명 코드 (아두이노 UNO)
// 필요한 라이브러리: Adafruit NeoPixel (라이브러리 매니저에서 설치)
//
// 연결
//   PIR 센서 OUT  -> 디지털 2번
//   LED 스트립 DIN(초록선) -> 330옴 저항 -> 디지털 6번
//   LED 스트립 5V(빨간선)  -> 5V
//   LED 스트립 GND(흰선)   -> GND
//   PIR 센서 VCC -> 5V, GND -> GND
//
// 웹과 주고받는 말
//   아두이노 -> 웹: "PIR:1" (가까이 사람 있음) / "PIR:0" (없음)
//   웹 -> 아두이노: "L0" 대기 / "L1" 관찰 / "L2" 근접
//   웹이 3초 넘게 아무 말이 없으면 아두이노 혼자 PIR 값만 보고 밝기를 정한다.

#include <Adafruit_NeoPixel.h>

const int PIR_PIN = 2;
const int LED_PIN = 6;
const int NUM_LEDS = 60;        // 1m 60칸 전체

// 상태별 빨간 밝기 (0~255)
// USB 전원(최대 약 500mA)으로 60칸을 켜므로 최대값을 85로 제한한다: 60칸 x 약 6.7mA = 약 400mA
// 눈은 어두운 쪽 차이를 크게 느끼므로 대기는 아주 어둡게, 관찰은 그보다 확실히 밝게 둔다
// 별도 5V 2A 어댑터로 스트립에 전원을 주면 {8, 60, 255}로 올려도 된다
const int LEVELS[3] = {3, 22, 85};

// 근접일 때는 화면의 붉은 맥박과 같은 박자(밝아지는 데 1.3초, 어두워지는 데 1.3초)로 뛴다
const int PULSE_LOW = 40;
const unsigned long PULSE_PERIOD = 2600;

Adafruit_NeoPixel strip(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);

int target = LEVELS[0];
int current = 0;
int shown = -1;
int webLevel = 0;
unsigned long lastWebMessage = 0;
bool pirStable = false;
bool pirRaw = false;
unsigned long pirChangedAt = 0;
unsigned long lastPirReport = 0;
unsigned long lastFade = 0;
unsigned long lastRx = 0;   // 웹에서 마지막으로 글자를 받은 시각
String line = "";

void setup() {
  Serial.begin(9600);
  pinMode(PIR_PIN, INPUT);
  strip.begin();
  strip.clear();
  strip.show();
}

void readWeb() {
  while (Serial.available()) {
    char c = Serial.read();
    lastRx = millis();
    if (c == '\n') {
      line.trim();
      if (line == "L0") webLevel = 0;
      if (line == "L1") webLevel = 1;
      if (line == "L2") webLevel = 2;
      if (line.startsWith("L")) lastWebMessage = millis();
      line = "";
    } else if (line.length() < 16) {
      line += c;
    }
  }
}

void readPir() {
  bool now = digitalRead(PIR_PIN) == HIGH;
  if (now != pirRaw) {
    pirRaw = now;
    pirChangedAt = millis();
  }
  // 0.2초 동안 같은 값일 때만 믿는다 (순간적인 오작동 무시)
  if (pirRaw != pirStable && millis() - pirChangedAt > 200) {
    pirStable = pirRaw;
    Serial.println(pirStable ? "PIR:1" : "PIR:0");
    lastPirReport = millis();
  }
  // 0.5초마다 현재 값을 다시 알려준다
  if (millis() - lastPirReport > 500) {
    Serial.println(pirStable ? "PIR:1" : "PIR:0");
    lastPirReport = millis();
  }
}

void updateLight() {
  bool webAlive = lastWebMessage > 0 && millis() - lastWebMessage < 3000;
  int level = webAlive ? webLevel : (pirStable ? 2 : 0);
  target = LEVELS[level];
  if (level == 2) {
    float t = (millis() % PULSE_PERIOD) / (float)PULSE_PERIOD;
    float wave = 0.5 - 0.5 * cos(2 * PI * t);
    target = PULSE_LOW + (int)((LEVELS[2] - PULSE_LOW) * wave);
  }

  // LED에 쓰는 동안(약 2ms) 아두이노가 웹 신호를 못 받으므로,
  // 웹 글자가 들어오는 중이거나 방금 들어왔으면 LED 쓰기를 잠깐 미룬다
  if (Serial.available() > 0 || millis() - lastRx < 8) return;

  // 약 0.3초에 걸쳐 목표 밝기로 이동 (0.02초마다)
  if (millis() - lastFade >= 20) {
    lastFade = millis();
    if (current < target) current = min(current + 12, target);
    if (current > target) current = max(current - 12, target);
    if (current == shown) return;  // 바뀐 게 없으면 LED에 다시 쓰지 않는다
    shown = current;
    for (int i = 0; i < NUM_LEDS; i++) {
      strip.setPixelColor(i, strip.Color(current, 0, 0));
    }
    strip.show();
  }
}

void loop() {
  readWeb();
  readPir();
  updateLight();
}
