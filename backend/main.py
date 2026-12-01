from datetime import datetime, timezone
import os
import sqlite3
from typing import List, Optional
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
import joblib
import numpy as np
from pydantic import BaseModel
from train_dummy_model import extract_features, generate_dataset

app = FastAPI(title="FallGuard AI Backend")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DB_PATH = "fallguard.db"
MODEL_PATH = "fall_svm_model.pkl"

# Ensure model exists on startup (great for Render cold deployments)
if not os.path.exists(MODEL_PATH):
  from sklearn.pipeline import make_pipeline
  from sklearn.preprocessing import StandardScaler
  from sklearn.svm import SVC

  X, y = generate_dataset()
  clf = make_pipeline(
      StandardScaler(), SVC(kernel="rbf", C=2.0, probability=True)
  )
  clf.fit(X, y)
  joblib.dump(clf, MODEL_PATH)

model = joblib.load(MODEL_PATH)

# In-memory live telemetry buffer for Doctor/Admin live plot
live_telemetry = {
    "status": "SAFE",  # SAFE | FALL_DETECTED | OFFLINE
    "battery": 88,
    "signal": "Strong (-54 dBm)",
    "last_seen": datetime.now(timezone.utc).isoformat(),
    "sensitivity": "MEDIUM",  # LOW (0.80), MEDIUM (0.60), HIGH (0.40)
    "latest_smv": 1.01,
    "latest_confidence": 0.04,
    "waveform": [1.0] * 50,
}

SENSITIVITY_THRESHOLDS = {"LOW": 0.80, "MEDIUM": 0.60, "HIGH": 0.40}


def init_db():
  conn = sqlite3.connect(DB_PATH)
  c = conn.cursor()
  c.execute("""
        CREATE TABLE IF NOT EXISTS alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            severity TEXT NOT NULL,
            confidence REAL NOT NULL,
            smv_peak REAL NOT NULL,
            tilt_angle REAL NOT NULL,
            inactivity_sec INTEGER DEFAULT 15,
            status TEXT DEFAULT 'PENDING',
            acknowledged_by TEXT,
            notes TEXT
        )
    """)
  # Seed 2 sample historical alerts so dashboard looks populated immediately
  c.execute("SELECT COUNT(*) FROM alerts")
  if c.fetchone()[0] == 0:
    c.execute(
        """
            INSERT INTO alerts (timestamp, severity, confidence, smv_peak, tilt_angle, inactivity_sec, status, acknowledged_by, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "2026-11-28T09:14:22Z",
            "HIGH",
            0.96,
            3.42,
            82.5,
            24,
            "ACKNOWLEDGED",
            "Primary Caregiver",
            "Slipped near bathroom; checked and safe.",
        ),
    )
    c.execute(
        """
            INSERT INTO alerts (timestamp, severity, confidence, smv_peak, tilt_angle, inactivity_sec, status, acknowledged_by, notes)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            "2026-11-30T18:42:10Z",
            "MODERATE",
            0.89,
            2.95,
            76.0,
            12,
            "ACKNOWLEDGED",
            "Dr. Sharma",
            "Lost balance while standing up.",
        ),
    )
  conn.commit()
  conn.close()


init_db()


class SensorWindowPayload(BaseModel):
  acc: List[List[float]]  # 100 x 3
  gyro: List[List[float]]  # 100 x 3
  battery: Optional[int] = 88


class DirectAlertPayload(BaseModel):
  severity: str = "CRITICAL"
  confidence: float = 0.98
  smv_peak: float = 3.65
  tilt_angle: float = 84.0
  inactivity_sec: int = 10
  battery: int = 87
  notes: Optional[str] = "Detected by ESP32 Wearable Node"


class SettingsPayload(BaseModel):
  sensitivity: str


@app.get("/")
def health():
  return {"service": "FallGuard AI Backend", "status": "online"}


@app.get("/api/status")
def get_status():
  return live_telemetry


@app.post("/api/predict-window")
def predict_window(payload: SensorWindowPayload):
  acc = np.array(payload.acc, dtype=float)
  gyro = np.array(payload.gyro, dtype=float)
  if acc.shape[0] < 20:
    raise HTTPException(
        status_code=400, detail="Insufficient samples in window"
    )

  feats = extract_features(acc, gyro).reshape(1, -1)
  prob_fall = float(model.predict_proba(feats)[0][1])
  threshold = SENSITIVITY_THRESHOLDS.get(live_telemetry["sensitivity"], 0.60)
  is_fall = prob_fall >= threshold

  smv_series = np.sqrt(np.sum(acc**2, axis=1)).round(2).tolist()
  now_iso = datetime.now(timezone.utc).isoformat()

  live_telemetry["last_seen"] = now_iso
  live_telemetry["battery"] = payload.battery
  live_telemetry["latest_smv"] = float(np.max(smv_series))
  live_telemetry["latest_confidence"] = round(prob_fall, 3)
  live_telemetry["waveform"] = smv_series[-50:]

  alert_id = None
  if is_fall:
    live_telemetry["status"] = "FALL_DETECTED"
    conn = sqlite3.connect(DB_PATH)
    c = conn.cursor()
    severity = "CRITICAL" if prob_fall > 0.85 else "HIGH"
    c.execute(
        """
            INSERT INTO alerts (timestamp, severity, confidence, smv_peak, tilt_angle, inactivity_sec, status, notes)
            VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)
        """,
        (
            now_iso,
            severity,
            round(prob_fall, 3),
            round(float(feats[0][0]), 2),
            round(float(feats[0][5]), 1),
            10,
            "Real-time AI Model Classification Trigger",
        ),
    )
    alert_id = c.lastrowid
    conn.commit()
    conn.close()

  return {
      "is_fall": is_fall,
      "confidence": round(prob_fall, 3),
      "threshold": threshold,
      "features": {
          "smv_max": round(float(feats[0][0]), 2),
          "jerk_max": round(float(feats[0][3]), 2),
          "tilt_change_deg": round(float(feats[0][5]), 1),
      },
      "alert_id": alert_id,
  }


@app.post("/api/trigger-alert")
def trigger_alert(payload: DirectAlertPayload):
  now_iso = datetime.now(timezone.utc).isoformat()
  live_telemetry["status"] = "FALL_DETECTED"
  live_telemetry["last_seen"] = now_iso
  live_telemetry["battery"] = payload.battery
  live_telemetry["latest_smv"] = payload.smv_peak
  live_telemetry["latest_confidence"] = payload.confidence
  live_telemetry["waveform"] = [
      1.0,
      0.9,
      0.4,
      0.3,
      3.65,
      2.8,
      1.2,
      1.0,
      1.0,
      1.0,
  ] * 5

  conn = sqlite3.connect(DB_PATH)
  c = conn.cursor()
  c.execute(
      """
        INSERT INTO alerts (timestamp, severity, confidence, smv_peak, tilt_angle, inactivity_sec, status, notes)
        VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?)
    """,
      (
          now_iso,
          payload.severity,
          payload.confidence,
          payload.smv_peak,
          payload.tilt_angle,
          payload.inactivity_sec,
          payload.notes,
      ),
  )
  alert_id = c.lastrowid
  conn.commit()
  conn.close()
  return {"message": "Emergency alert logged", "alert_id": alert_id}


@app.get("/api/alerts")
def list_alerts():
  conn = sqlite3.connect(DB_PATH)
  conn.row_factory = sqlite3.Row
  c = conn.cursor()
  c.execute("SELECT * FROM alerts ORDER BY id DESC")
  rows = [dict(r) for r in c.fetchall()]
  conn.close()
  return rows


@app.post("/api/alerts/{alert_id}/acknowledge")
def acknowledge_alert(alert_id: int):
  conn = sqlite3.connect(DB_PATH)
  c = conn.cursor()
  c.execute(
      "UPDATE alerts SET status = 'ACKNOWLEDGED', acknowledged_by = 'Family"
      " Caregiver' WHERE id = ?",
      (alert_id,),
  )
  if c.rowcount == 0:
    conn.close()
    raise HTTPException(status_code=404, detail="Alert not found")
  conn.commit()
  conn.close()
  live_telemetry["status"] = "SAFE"
  return {"message": "Alert acknowledged", "status": "SAFE"}


@app.post("/api/reset-status")
def reset_status():
  live_telemetry["status"] = "SAFE"
  live_telemetry["latest_smv"] = 1.01
  live_telemetry["latest_confidence"] = 0.03
  live_telemetry["waveform"] = [1.0] * 50
  return {"status": "SAFE"}


@app.post("/api/settings")
def update_settings(payload: SettingsPayload):
  level = payload.sensitivity.upper()
  if level not in SENSITIVITY_THRESHOLDS:
    raise HTTPException(status_code=400, detail="Invalid sensitivity level")
  live_telemetry["sensitivity"] = level
  return {
      "sensitivity": level,
      "threshold": SENSITIVITY_THRESHOLDS[level],
  }