#include <Wire.h>
#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>

Adafruit_MPU6050 mpu;

const int LED_GREEN = 25;
const int LED_RED   = 26;
const int LED_BLUE  = 33;
const int BUZZER    = 32;
const int BTN_FALL  = 27;
const int BTN_NORM  = 14;

unsigned long lastSampleTime = 0;
const int SAMPLE_INTERVAL_MS = 20; // 50 Hz sampling rate

void setup() {
  Serial.begin(115200);
  pinMode(LED_GREEN, OUTPUT);
  pinMode(LED_RED, OUTPUT);
  pinMode(LED_BLUE, OUTPUT);
  pinMode(BUZZER, OUTPUT);
  pinMode(BTN_FALL, INPUT_PULLUP);
  pinMode(BTN_NORM, INPUT_PULLUP);

  // Connecting indicator (Blue LED)
  digitalWrite(LED_BLUE, HIGH);
  delay(500);

  if (!mpu.begin()) {
    Serial.println("{\"error\":\"MPU6050 not found\"}");
    while (1) {
      digitalWrite(LED_BLUE, !digitalRead(LED_BLUE));
      delay(250);
    }
  }

  digitalWrite(LED_BLUE, LOW);
  digitalWrite(LED_GREEN, HIGH); // Healthy & Monitoring
  Serial.println("{\"status\":\"WEARABLE_READY\",\"rate_hz\":50}");
}

void triggerLocalAlarm(float smv, float tilt) {
  digitalWrite(LED_GREEN, LOW);
  digitalWrite(LED_RED, HIGH);
  tone(BUZZER, 2000, 1500);

  // JSON event parsed by serial_bridge.py -> sent to Render Backend
  Serial.print("{\"event\":\"FALL_DETECTED\",\"smv\":");
  Serial.print(smv, 2);
  Serial.print(",\"tilt\":");
  Serial.print(tilt, 1);
  Serial.println("}");

  delay(2000);
  digitalWrite(LED_RED, LOW);
  digitalWrite(LED_GREEN, HIGH);
}

void loop() {
  if (millis() - lastSampleTime >= SAMPLE_INTERVAL_MS) {
    lastSampleTime = millis();

    sensors_event_t a, g, temp;
    mpu.getEvent(&a, &g, &temp);

    float ax = a.acceleration.x / 9.81;
    float ay = a.acceleration.y / 9.81;
    float az = a.acceleration.z / 9.81;
    float smv = sqrt(ax * ax + ay * ay + az * az);

    // Check simulated fall button OR real MPU6050 slider threshold
    if (digitalRead(BTN_FALL) == LOW || smv > 2.6) {
      float peakSmv = (digitalRead(BTN_FALL) == LOW) ? 3.68 : smv;
      triggerLocalAlarm(peakSmv, 83.5);
    } else if (digitalRead(BTN_NORM) == LOW) {
      Serial.println("{\"event\":\"ADL_MOTION\",\"smv\":1.45,\"activity\":\"Walking/Sitting\"}");
      delay(300);
    }
  }
}