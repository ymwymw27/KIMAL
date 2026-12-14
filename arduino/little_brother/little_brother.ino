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

// 상태별 빨간 밝기 (0~255). USB 전원(최대 약 500mA) 안에서 차이를 크게 내려고
// 밝기와 함께 켜지는 칸 수, 깜빡임을 다르게 한다.
// STANDBY: 5칸마다 1칸만 어둡게 (점처럼 드문드문 켜진 대기등)
// WATCHING: 60칸 전부 중간 밝기
// PROXIMITY: 60칸 전부, 거의 꺼짐에서 가장 밝게까지 깊게 뛰는 맥박 (최대 60칸 x 약 7.5mA = 약 450mA)
// 화면의 붉은 맥박과 같은 박자(1.3초에 한 번)로 뛴다
// 별도 5V 2A 어댑터로 스트립에 전원을 주면 NEAR_LEVEL을 255까지 올려도 된다
const int STANDBY_LEVEL = 10;
const int STANDBY_EVERY = 5;
const int WATCH_LEVEL = 30;
const int NEAR_LEVEL = 95;
const unsigned long PULSE_PERIOD = 1300;  // 1.3초에 한 번 뛴다

Adafruit_NeoPixel strip(NUM_LEDS, LED_PIN, NEO_GRB + NEO_KHZ800);

int target = STANDBY_LEVEL;
int current = 0;
int shown = -1;
bool shownSparse = false;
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
  bool sparse = (level == 0);
  if (level == 2) {
    float t = (millis() % PULSE_PERIOD) / (float)PULSE_PERIOD;
    float wave = 0.5 - 0.5 * cos(2 * PI * t);
    target = 2 + (int)((NEAR_LEVEL - 2) * wave);
  } else {
    target = (level == 1) ? WATCH_LEVEL : STANDBY_LEVEL;
  }

  // LED에 쓰는 동안(약 2ms) 아두이노가 웹 신호를 못 받으므로,
  // 웹 글자가 들어오는 중이거나 방금 들어왔으면 LED 쓰기를 잠깐 미룬다
  if (Serial.available() > 0 || millis() - lastRx < 8) return;
  if (millis() - lastFade < 20) return;
  lastFade = millis();

  if (level == 2) {
    current = target;  // 맥박은 파형을 그대로 따라간다
  } else {
    // 약 0.3초에 걸쳐 목표 밝기로 이동
    if (current < target) current = min(current + 12, target);
    if (current > target) current = max(current - 12, target);
  }
  if (current == shown && sparse == shownSparse) return;  // 바뀐 게 없으면 LED에 다시 쓰지 않는다
  shown = current;
  shownSparse = sparse;
  for (int i = 0; i < NUM_LEDS; i++) {
    bool lit = !sparse || i % STANDBY_EVERY == 0;
    strip.setPixelColor(i, lit ? strip.Color(current, 0, 0) : 0);
  }
  strip.show();
}

void loop() {
  readWeb();
  readPir();
  updateLight();
}
