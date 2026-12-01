import json
import requests
import serial

BACKEND_URL = (
    "https://your-render-app.onrender.com/api/trigger-alert"  # Update after Render deploy
)
SERIAL_PORT = "COM3"  # Or rfc2217://localhost:4000 for Wokwi VS Code

ser = serial.serial_for_url(SERIAL_PORT, baudrate=115200, timeout=1)
print("Listening to ESP32 wearable stream...")

while True:
  line = ser.readline().decode("utf-8", errors="ignore").strip()
  if line.startswith("{"):
    data = json.loads(line)
    print("Wearable:", data)
    if data.get("event") == "FALL_DETECTED":
      res = requests.post(
          BACKEND_URL,
          json={
              "severity": "CRITICAL",
              "confidence": 0.97,
              "smv_peak": data.get("smv", 3.6),
              "tilt_angle": data.get("tilt", 83.0),
              "inactivity_sec": 12,
              "battery": 86,
              "notes": "Live Trigger from Wokwi ESP32 Wearable Node",
          },
      )
      print("Backend Alert Response:", res.status_code, res.json())