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

system_config = {
    "sensitivity": "MEDIUM",
    "cooldown_sec": 15,
    "model_version": "v1.3-SVM-RBF (SisFall-50Hz)",
}

SENSITIVITY_THRESHOLDS = {"LOW": 0.80, "MEDIUM": 0.60, "HIGH": 0.40}


def get_db():
  conn = sqlite3.connect(DB_PATH)
  conn.row_factory = sqlite3.Row
  return conn


def init_db():
  conn = get_db()
  c = conn.cursor()

  c.execute("""
        CREATE TABLE IF NOT EXISTS patients (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            age INTEGER NOT NULL,
            gender TEXT NOT NULL,
            blood_group TEXT NOT NULL,
            conditions TEXT NOT NULL,
            medications TEXT NOT NULL,
            allergies TEXT NOT NULL,
            risk_score INTEGER NOT NULL,
            risk_factors TEXT NOT NULL,
            doctor_notes TEXT NOT NULL,
            status TEXT DEFAULT 'SAFE',
            worn_status TEXT DEFAULT 'ON_BODY',
            battery INTEGER DEFAULT 88,
            signal TEXT DEFAULT 'Strong (-54 dBm)',
            last_seen TEXT NOT NULL,
            latest_smv REAL DEFAULT 1.01,
            latest_confidence REAL DEFAULT 0.04
        )
    """)

  c.execute("""
        CREATE TABLE IF NOT EXISTS alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id INTEGER NOT NULL,
            timestamp TEXT NOT NULL,
            last_triggered TEXT NOT NULL,
            trigger_count INTEGER DEFAULT 1,
            severity TEXT NOT NULL,
            clinical_summary TEXT NOT NULL,
            motionless_after INTEGER DEFAULT 1,
            time_pattern TEXT NOT NULL,
            confidence REAL NOT NULL,
            smv_peak REAL NOT NULL,
            tilt_angle REAL NOT NULL,
            inactivity_sec INTEGER DEFAULT 15,
            status TEXT DEFAULT 'PENDING',
            doctor_reviewed INTEGER DEFAULT 0
        )
    """)

  c.execute("""
        CREATE TABLE IF NOT EXISTS contacts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            patient_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            phone TEXT NOT NULL,
            relation TEXT NOT NULL
        )
    """)

  c.execute("""
        CREATE TABLE IF NOT EXISTS devices (
            id TEXT PRIMARY KEY,
            patient_id INTEGER,
            firmware TEXT NOT NULL,
            status TEXT NOT NULL,
            battery INTEGER NOT NULL,
            worn_status TEXT NOT NULL
        )
    """)

  c.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT NOT NULL,
            role TEXT NOT NULL,
            assigned_patient_ids TEXT NOT NULL
        )
    """)

  if c.execute("SELECT COUNT(*) FROM patients").fetchone()[0] == 0:
    now_iso = datetime.now(timezone.utc).isoformat()
    c.executemany(
        """
            INSERT INTO patients (name, age, gender, blood_group, conditions, medications, allergies, risk_score, risk_factors, doctor_notes, status, worn_status, battery, signal, last_seen, latest_smv, latest_confidence)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                "Mrs. Lakshmi Devi",
                76,
                "Female",
                "O+",
                "Postural Hypotension, Mild Osteoporosis",
                "Amlodipine 5mg, Aspirin 75mg (Blood Thinner)",
                "Penicillin",
                78,
                (
                    "Postural hypotension (+30), 2 falls in 30 days (+28),"
                    " Morning risk (+20)"
                ),
                (
                    "Monitor blood pressure before morning walk. Patient is on"
                    " blood thinners—check for head bumps after any slip."
                ),
                "SAFE",
                "ON_BODY",
                88,
                "Strong (-54 dBm)",
                now_iso,
                1.01,
                0.04,
            ),
            (
                "Mr. Venkat Rao",
                81,
                "Male",
                "B+",
                "Type 2 Diabetes, Benign Vertigo",
                "Metformin 500mg, Betahistine 16mg",
                "None",
                62,
                (
                    "Vertigo episodes (+27), Nocturnal washroom trips (+20),"
                    " Age >80 (+15)"
                ),
                (
                    "Assist when rising from bed at night. Keep walker within"
                    " arm's reach."
                ),
                "SAFE",
                "ON_BODY",
                72,
                "Good (-63 dBm)",
                now_iso,
                1.02,
                0.03,
            ),
            (
                "Mrs. Padma Kumari",
                73,
                "Female",
                "A+",
                "Hypertension, Early Arthritis",
                "Telmisartan 40mg, Calcium + D3",
                "Sulfa drugs",
                41,
                "Joint stiffness (+21), 1 minor slip in 60 days (+20)",
                (
                    "Encourage slow posture transitions. Wearable battery"
                    " needs charging soon."
                ),
                "SAFE",
                "OFF_BODY",
                17,
                "Weak (-78 dBm)",
                now_iso,
                0.99,
                0.02,
            ),
        ],
    )

    c.executemany(
        """
            INSERT INTO alerts (patient_id, timestamp, last_triggered, trigger_count, severity, clinical_summary, motionless_after, time_pattern, confidence, smv_peak, tilt_angle, inactivity_sec, status, doctor_reviewed)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        [
            (
                1,
                "2026-11-29T07:14:22Z",
                "2026-11-29T07:14:28Z",
                2,
                "HIGH",
                (
                    "High-impact lateral fall followed by 24s of stillness"
                    " (possible orthostatic dizziness)."
                ),
                1,
                "Morning (06:00–10:00)",
                0.96,
                3.42,
                82.5,
                24,
                "ACKNOWLEDGED",
                1,
            ),
            (
                2,
                "2026-12-01T02:18:05Z",
                "2026-12-01T02:18:11Z",
                2,
                "HIGH",
                (
                    "Sudden balance loss during nighttime movement with 19s"
                    " post-fall inactivity."
                ),
                1,
                "Nighttime (21:00–05:00)",
                0.94,
                3.31,
                81.0,
                19,
                "ACKNOWLEDGED",
                1,
            ),
        ],
    )

    c.executemany(
        "INSERT INTO contacts (patient_id, name, phone, relation) VALUES (?, ?,"
        " ?, ?)",
        [
            (1, "Ananya Rao (Daughter)", "+91 98765 43210", "Primary Family"),
            (2, "Karthik Rao (Son)", "+91 98450 11223", "Primary Family"),
            (3, "Suresh Kumar (Spouse)", "+91 99001 44556", "Primary Family"),
        ],
    )

    c.executemany(
        "INSERT INTO devices (id, patient_id, firmware, status, battery,"
        " worn_status) VALUES (?, ?, ?, ?, ?, ?)",
        [
            ("ESP32-NODE-01", 1, "v2.4.1-50Hz", "ONLINE", 88, "ON_BODY"),
            ("ESP32-NODE-02", 2, "v2.4.1-50Hz", "ONLINE", 72, "ON_BODY"),
            ("ESP32-NODE-03", 3, "v2.3.9-50Hz", "ONLINE", 17, "OFF_BODY"),
            ("ESP32-NODE-04", None, "v2.4.1-50Hz", "STANDBY", 100, "UNASSIGNED"),
        ],
    )

    c.executemany(
        "INSERT INTO users (name, email, role, assigned_patient_ids) VALUES (?, ?,"
        " ?, ?)",
        [
            ("Ananya Rao", "caregiver@demo.com", "CAREGIVER", "1,2,3"),
            ("Dr. R. Sharma", "doctor@demo.com", "DOCTOR", "1,2,3"),
            ("Muni Chandini", "admin@demo.com", "ADMIN", "1,2,3"),
        ],
    )
  else:
    c.execute(
        "UPDATE users SET assigned_patient_ids = '1,2,3' WHERE email ="
        " 'caregiver@demo.com' AND assigned_patient_ids = '1,2'"
    )

  conn.commit()
  conn.close()


init_db()


def classify_time_pattern(dt: datetime) -> str:
  hr = dt.hour
  if 5 <= hr < 11:
    return "Morning Transition (05:00–11:00)"
  if 11 <= hr < 18:
    return "Daytime Activity (11:00–18:00)"
  return "Nighttime Movement (18:00–05:00)"


class SensorWindowPayload(BaseModel):
  patient_id: int = 1
  acc: List[List[float]]
  gyro: List[List[float]]


class DirectAlertPayload(BaseModel):
  patient_id: int = 1
  severity: str = "CRITICAL"
  confidence: float = 0.97
  smv_peak: float = 3.65
  tilt_angle: float = 84.0
  inactivity_sec: int = 18


class AlertActionPayload(BaseModel):
  action: str


class DoctorNotePayload(BaseModel):
  doctor_notes: str


class PatientProfilePayload(BaseModel):
  conditions: str
  medications: str
  allergies: str
  blood_group: str


class NewPatientPayload(BaseModel):
  name: str
  age: int
  gender: str = "Female"
  blood_group: str = "O+"
  conditions: str
  medications: str
  allergies: str = "None"


class ContactPayload(BaseModel):
  patient_id: int
  name: str
  phone: str
  relation: str


class DeviceAssignPayload(BaseModel):
  patient_id: Optional[int] = None


class UserPayload(BaseModel):
  name: str
  email: str
  role: str
  assigned_patient_ids: str


class UserAssignPayload(BaseModel):
  assigned_patient_ids: str


class ConfigPayload(BaseModel):
  sensitivity: str
  cooldown_sec: int


@app.get("/")
def health():
  return {"service": "FallGuard AI Backend", "status": "online"}


@app.get("/api/bootstrap")
def bootstrap_data():
  conn = get_db()
  for p in conn.execute("SELECT id, status FROM patients").fetchall():
    pending_cnt = conn.execute(
        "SELECT COUNT(*) as cnt FROM alerts WHERE patient_id = ? AND status ="
        " 'PENDING'",
        (p["id"],),
    ).fetchone()["cnt"]
    if pending_cnt == 0 and p["status"] == "FALL_DETECTED":
      conn.execute(
          "UPDATE patients SET status = 'SAFE' WHERE id = ?", (p["id"],)
      )
    elif pending_cnt > 0 and p["status"] != "FALL_DETECTED":
      conn.execute(
          "UPDATE patients SET status = 'FALL_DETECTED' WHERE id = ?",
          (p["id"],),
      )
  conn.commit()

  patients = [
      dict(r)
      for r in conn.execute("SELECT * FROM patients ORDER BY id ASC").fetchall()
  ]
  alerts = [
      dict(r)
      for r in conn.execute("SELECT * FROM alerts ORDER BY id DESC").fetchall()
  ]
  contacts = [
      dict(r)
      for r in conn.execute("SELECT * FROM contacts ORDER BY id ASC").fetchall()
  ]
  devices = [
      dict(r)
      for r in conn.execute("SELECT * FROM devices ORDER BY id ASC").fetchall()
  ]
  users = [
      dict(r)
      for r in conn.execute("SELECT * FROM users ORDER BY id ASC").fetchall()
  ]
  conn.close()
  return {
      "patients": patients,
      "alerts": alerts,
      "contacts": contacts,
      "devices": devices,
      "users": users,
      "config": system_config,
  }


def record_or_debounce_fall(
    conn,
    patient_id: int,
    smv_peak: float,
    tilt_angle: float,
    confidence: float,
    inactivity_sec: int,
):
  now_dt = datetime.now(timezone.utc)
  now_iso = now_dt.isoformat()
  cooldown = system_config["cooldown_sec"]

  existing = conn.execute(
      "SELECT * FROM alerts WHERE patient_id = ? AND status = 'PENDING' ORDER"
      " BY id DESC LIMIT 1",
      (patient_id,),
  ).fetchone()

  if existing:
    prev_dt = datetime.fromisoformat(existing["last_triggered"])
    if (now_dt - prev_dt).total_seconds() <= cooldown:
      new_count = existing["trigger_count"] + 1
      max_smv = max(existing["smv_peak"], smv_peak)
      conn.execute(
          "UPDATE alerts SET last_triggered = ?, trigger_count = ?, smv_peak ="
          " ? WHERE id = ?",
          (now_iso, new_count, round(max_smv, 2), existing["id"]),
      )
      conn.execute(
          "UPDATE patients SET status = 'FALL_DETECTED', worn_status ="
          " 'ON_BODY', last_seen = ?, latest_smv = ? WHERE id = ?",
          (now_iso, round(max_smv, 2), patient_id),
      )
      return existing["id"], True

  severity = (
      "CRITICAL"
      if smv_peak >= 3.3
      else ("HIGH" if smv_peak >= 2.8 else "MODERATE")
  )
  motionless = 1 if inactivity_sec >= 12 else 0
  summary = (
      f"{severity.title()}-impact fall ({smv_peak:.2f}g) with"
      f" {tilt_angle:.0f}° posture shift; "
      + (
          f"patient stayed motionless for {inactivity_sec}s."
          if motionless
          else "brief post-fall movement detected."
      )
  )
  pattern = classify_time_pattern(now_dt)

  cur = conn.cursor()
  cur.execute(
      """
        INSERT INTO alerts (patient_id, timestamp, last_triggered, trigger_count, severity, clinical_summary, motionless_after, time_pattern, confidence, smv_peak, tilt_angle, inactivity_sec, status)
        VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 'PENDING')
    """,
      (
          patient_id,
          now_iso,
          now_iso,
          severity,
          summary,
          motionless,
          pattern,
          round(confidence, 3),
          round(smv_peak, 2),
          round(tilt_angle, 1),
          inactivity_sec,
      ),
  )
  alert_id = cur.lastrowid

  conn.execute(
      "UPDATE patients SET status = 'FALL_DETECTED', worn_status = 'ON_BODY',"
      " last_seen = ?, latest_smv = ?, latest_confidence = ?, risk_score ="
      " MIN(99, risk_score + 6) WHERE id = ?",
      (now_iso, round(smv_peak, 2), round(confidence, 3), patient_id),
  )
  conn.execute(
      "UPDATE devices SET worn_status = 'ON_BODY', status = 'ONLINE' WHERE"
      " patient_id = ?",
      (patient_id,),
  )
  return alert_id, False


@app.post("/api/predict-window")
def predict_window(payload: SensorWindowPayload):
  acc = np.array(payload.acc, dtype=float)
  gyro = np.array(payload.gyro, dtype=float)
  if acc.shape[0] < 20:
    raise HTTPException(status_code=400, detail="Insufficient samples")

  feats = extract_features(acc, gyro).reshape(1, -1)
  prob_fall = float(model.predict_proba(feats)[0][1])
  threshold = SENSITIVITY_THRESHOLDS.get(system_config["sensitivity"], 0.60)
  is_fall = prob_fall >= threshold
  smv_peak = float(np.max(np.sqrt(np.sum(acc**2, axis=1))))
  tilt_angle = float(feats[0][5])
  now_iso = datetime.now(timezone.utc).isoformat()

  conn = get_db()
  if is_fall:
    alert_id, debounced = record_or_debounce_fall(
        conn, payload.patient_id, smv_peak, tilt_angle, prob_fall, 18
    )
  else:
    alert_id, debounced = None, False
    conn.execute(
        "UPDATE patients SET last_seen = ?, latest_smv = ?, latest_confidence ="
        " ? WHERE id = ?",
        (now_iso, round(smv_peak, 2), round(prob_fall, 3), payload.patient_id),
    )
  conn.commit()
  conn.close()
  return {"is_fall": is_fall, "debounced": debounced, "alert_id": alert_id}


@app.get("/api/trigger-alert")
def trigger_alert_get(
    patient_id: int = 1,
    smv_peak: float = 3.65,
    tilt_angle: float = 84.0,
    confidence: float = 0.97,
    inactivity_sec: int = 18,
):
  conn = get_db()
  alert_id, debounced = record_or_debounce_fall(
      conn, patient_id, smv_peak, tilt_angle, confidence, inactivity_sec
  )
  conn.commit()
  conn.close()
  return {"alert_id": alert_id, "debounced": debounced}


@app.post("/api/trigger-alert")
def trigger_alert(payload: DirectAlertPayload):
  conn = get_db()
  alert_id, debounced = record_or_debounce_fall(
      conn,
      payload.patient_id,
      payload.smv_peak,
      payload.tilt_angle,
      payload.confidence,
      payload.inactivity_sec,
  )
  conn.commit()
  conn.close()
  return {"alert_id": alert_id, "debounced": debounced}


@app.post("/api/alerts/{alert_id}/resolve")
def resolve_alert(alert_id: int, payload: AlertActionPayload):
  action = payload.action.upper()
  conn = get_db()
  alert = conn.execute(
      "SELECT * FROM alerts WHERE id = ?", (alert_id,)
  ).fetchone()
  if not alert:
    conn.close()
    raise HTTPException(status_code=404, detail="Alert not found")

  conn.execute("UPDATE alerts SET status = ? WHERE id = ?", (action, alert_id))
  remaining = conn.execute(
      "SELECT COUNT(*) as cnt FROM alerts WHERE patient_id = ? AND status ="
      " 'PENDING'",
      (alert["patient_id"],),
  ).fetchone()["cnt"]
  if remaining == 0:
    conn.execute(
        "UPDATE patients SET status = 'SAFE', latest_smv = 1.01 WHERE id = ?",
        (alert["patient_id"],),
    )
  if action == "FALSE_ALARM":
    conn.execute(
        "UPDATE patients SET risk_score = MAX(20, risk_score - 5) WHERE id = ?",
        (alert["patient_id"],),
    )
  conn.commit()
  conn.close()
  return {"status": action}


@app.post("/api/alerts/{alert_id}/review")
def doctor_review_alert(alert_id: int):
  conn = get_db()
  conn.execute(
      "UPDATE alerts SET doctor_reviewed = 1 WHERE id = ?", (alert_id,)
  )
  conn.commit()
  conn.close()
  return {"reviewed": True}


@app.post("/api/patients")
def create_patient(payload: NewPatientPayload):
  now_iso = datetime.now(timezone.utc).isoformat()
  conn = get_db()
  cur = conn.cursor()
  cur.execute(
      """
        INSERT INTO patients (name, age, gender, blood_group, conditions, medications, allergies, risk_score, risk_factors, doctor_notes, status, worn_status, battery, signal, last_seen, latest_smv, latest_confidence)
        VALUES (?, ?, ?, ?, ?, ?, ?, 45, 'Newly enrolled patient — baseline monitoring active', 'Initial geriatric assessment pending.', 'SAFE', 'OFF_BODY', 100, 'Standby', ?, 1.0, 0.02)
    """,
      (
          payload.name,
          payload.age,
          payload.gender,
          payload.blood_group,
          payload.conditions,
          payload.medications,
          payload.allergies,
          now_iso,
      ),
  )
  new_pid = cur.lastrowid
  for u in conn.execute("SELECT * FROM users").fetchall():
    ids = [x for x in u["assigned_patient_ids"].split(",") if x]
    ids.append(str(new_pid))
    conn.execute(
        "UPDATE users SET assigned_patient_ids = ? WHERE id = ?",
        (",".join(ids), u["id"]),
    )
  conn.commit()
  conn.close()
  return {"id": new_pid}


@app.post("/api/patients/{patient_id}/notes")
def update_doctor_notes(patient_id: int, payload: DoctorNotePayload):
  conn = get_db()
  conn.execute(
      "UPDATE patients SET doctor_notes = ? WHERE id = ?",
      (payload.doctor_notes, patient_id),
  )
  conn.commit()
  conn.close()
  return {"updated": True}


@app.post("/api/patients/{patient_id}/profile")
def update_patient_profile(patient_id: int, payload: PatientProfilePayload):
  conn = get_db()
  conn.execute(
      "UPDATE patients SET conditions = ?, medications = ?, allergies = ?,"
      " blood_group = ? WHERE id = ?",
      (
          payload.conditions,
          payload.medications,
          payload.allergies,
          payload.blood_group,
          patient_id,
      ),
  )
  conn.commit()
  conn.close()
  return {"updated": True}


@app.post("/api/contacts")
def add_contact(payload: ContactPayload):
  conn = get_db()
  conn.execute(
      "INSERT INTO contacts (patient_id, name, phone, relation) VALUES (?, ?, ?,"
      " ?)",
      (payload.patient_id, payload.name, payload.phone, payload.relation),
  )
  conn.commit()
  conn.close()
  return {"added": True}


@app.post("/api/devices/{device_id}/assign")
def assign_device(device_id: str, payload: DeviceAssignPayload):
  conn = get_db()
  dev = conn.execute(
      "SELECT * FROM devices WHERE id = ?", (device_id,)
  ).fetchone()
  if not dev:
    conn.close()
    raise HTTPException(status_code=404, detail="Device not found")

  worn = "ON_BODY" if payload.patient_id else "UNASSIGNED"
  status = "ONLINE" if payload.patient_id else "STANDBY"
  conn.execute(
      "UPDATE devices SET patient_id = ?, worn_status = ?, status = ? WHERE id"
      " = ?",
      (payload.patient_id, worn, status, device_id),
  )
  if payload.patient_id:
    conn.execute(
        "UPDATE patients SET worn_status = ?, battery = ? WHERE id = ?",
        (worn, dev["battery"], payload.patient_id),
    )
  conn.commit()
  conn.close()
  return {"updated": True}


@app.post("/api/users")
def add_user(payload: UserPayload):
  conn = get_db()
  conn.execute(
      "INSERT INTO users (name, email, role, assigned_patient_ids) VALUES (?, ?,"
      " ?, ?)",
      (payload.name, payload.email, payload.role, payload.assigned_patient_ids),
  )
  conn.commit()
  conn.close()
  return {"added": True}


@app.post("/api/users/{user_id}/assign")
def update_user_assignments(user_id: int, payload: UserAssignPayload):
  conn = get_db()
  conn.execute(
      "UPDATE users SET assigned_patient_ids = ? WHERE id = ?",
      (payload.assigned_patient_ids, user_id),
  )
  conn.commit()
  conn.close()
  return {"updated": True}


@app.post("/api/config")
def update_config(payload: ConfigPayload):
  system_config["sensitivity"] = payload.sensitivity.upper()
  system_config["cooldown_sec"] = max(5, min(120, payload.cooldown_sec))
  return system_config