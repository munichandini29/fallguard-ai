import React, { useEffect, useRef, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "https://fallguard-ai-wip7.onrender.com";

const DEMO_USERS = {
  "caregiver@demo.com": { pass: "care123", role: "CAREGIVER", name: "Ananya Rao" },
  "doctor@demo.com": { pass: "doc123", role: "DOCTOR", name: "Dr. R. Sharma" },
  "admin@demo.com": { pass: "admin123", role: "ADMIN", name: "Muni Chandini" },
};

function playEmergencyBeep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.35);
  } catch {
    // Audio blocked until user interaction
  }
}

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("fallguard_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [email, setEmail] = useState("caregiver@demo.com");
  const [password, setPassword] = useState("care123");
  const [loginError, setLoginError] = useState("");

  const [tab, setTab] = useState("home");
  const [selectedPatientId, setSelectedPatientId] = useState(1);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [showSimulator, setShowSimulator] = useState(false);
  const [soundMuted, setSoundMuted] = useState(false);
  const [backendStatus, setBackendStatus] = useState("CONNECTING");
  const [simulating, setSimulating] = useState(false);
  const prevPendingCountRef = useRef(0);

  const [patients, setPatients] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [devices, setDevices] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [config, setConfig] = useState({ sensitivity: "MEDIUM", cooldown_sec: 15 });

  const [doctorNoteDraft, setDoctorNoteDraft] = useState("");
  const [noteSavedToast, setNoteSavedToast] = useState(false);
  const [profileForm, setProfileForm] = useState({ conditions: "", medications: "", allergies: "", blood_group: "" });
  const [newContact, setNewContact] = useState({ name: "", phone: "", relation: "Backup Family" });
  const [newPatientForm, setNewPatientForm] = useState({
    name: "",
    age: 75,
    gender: "Female",
    blood_group: "O+",
    conditions: "",
    medications: "",
    allergies: "None",
  });
  const [newUserForm, setNewUserForm] = useState({
    name: "",
    email: "",
    role: "CAREGIVER",
    assigned_patient_ids: "1,2,3",
  });

  const syncData = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/bootstrap`);
      if (!res.ok) throw new Error("Waking up");
      const data = await res.json();
      setPatients(data.patients || []);
      const fetchedAlerts = data.alerts || [];
      setAlerts(fetchedAlerts);
      setContacts(data.contacts || []);
      setDevices(data.devices || []);
      setUsersList(data.users || []);
      if (data.config) setConfig(data.config);
      setBackendStatus("ONLINE");

      const pendingNow = fetchedAlerts.filter((a) => a.status === "PENDING").length;
      if (pendingNow > prevPendingCountRef.current && !soundMuted) {
        playEmergencyBeep();
      }
      prevPendingCountRef.current = pendingNow;
    } catch {
      setBackendStatus("CONNECTING");
    }
  };

  useEffect(() => {
    if (!user) return;
    syncData();
    const interval = setInterval(syncData, 2500);
    return () => clearInterval(interval);
  }, [user, soundMuted]);

  const dbUserRecord = usersList.find((u) => u.email === user?.email);
  const assignedIds = dbUserRecord
    ? dbUserRecord.assigned_patient_ids.split(",").map((x) => Number(x)).filter(Boolean)
    : patients.map((p) => p.id);

  const visiblePatients =
    user?.role === "ADMIN" || user?.role === "DOCTOR"
      ? patients
      : patients.filter((p) => assignedIds.includes(p.id));

  const currentPatient =
    visiblePatients.find((p) => p.id === selectedPatientId) || visiblePatients[0] || patients[0];

  useEffect(() => {
    if (currentPatient) {
      setDoctorNoteDraft(currentPatient.doctor_notes || "");
      setProfileForm({
        conditions: currentPatient.conditions || "",
        medications: currentPatient.medications || "",
        allergies: currentPatient.allergies || "",
        blood_group: currentPatient.blood_group || "",
      });
    }
  }, [currentPatient?.id]);

  const handleLogin = (e) => {
    e.preventDefault();
    const acc = DEMO_USERS[email.trim().toLowerCase()];
    if (!acc || acc.pass !== password) {
      setLoginError("Invalid credentials. Use the quick demo buttons below.");
      return;
    }
    const session = { email: email.trim().toLowerCase(), ...acc };
    setUser(session);
    localStorage.setItem("fallguard_user", JSON.stringify(session));
    setTab(acc.role === "CAREGIVER" ? "home" : acc.role === "DOCTOR" ? "doc_dash" : "adm_patients");
  };

  const quickLogin = (demoEmail) => {
    const acc = DEMO_USERS[demoEmail];
    const session = { email: demoEmail, ...acc };
    setUser(session);
    localStorage.setItem("fallguard_user", JSON.stringify(session));
    setTab(acc.role === "CAREGIVER" ? "home" : acc.role === "DOCTOR" ? "doc_dash" : "adm_patients");
  };

  const resolveAlert = async (alertId, action) => {
    await fetch(`${API_BASE}/api/alerts/${alertId}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await syncData();
  };

  const triggerDemoFall = async () => {
    if (!currentPatient) return;
    setSimulating(true);
    try {
      await fetch(`${API_BASE}/api/trigger-alert`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          patient_id: currentPatient.id,
          severity: "CRITICAL",
          confidence: 0.97,
          smv_peak: 3.65,
          tilt_angle: 84.0,
          inactivity_sec: 18,
        }),
      });
      await syncData();
    } finally {
      setSimulating(false);
    }
  };

  if (!user) {
    return (
      <div className="min-h-screen bg-[#060b16] text-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900/90 border border-slate-800 rounded-3xl p-8 shadow-2xl">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black text-2xl mb-3">
              FG
            </div>
            <h1 className="text-2xl font-extrabold text-emerald-400">FallGuard AI</h1>
            <p className="text-xs text-slate-400 mt-1">Clinical Elderly Fall Detection & Care Coordination</p>
          </div>
          <form onSubmit={handleLogin} className="space-y-4">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm" required />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm" required />
            {loginError && <p className="text-xs text-red-400">{loginError}</p>}
            <button type="submit" className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-sm">
              Sign In
            </button>
          </form>
          <div className="mt-6 pt-5 border-t border-slate-800">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 text-center mb-3">Quick Role Demo Access</p>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => quickLogin("caregiver@demo.com")} className="py-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-xs font-bold text-emerald-400">Caregiver</button>
              <button onClick={() => quickLogin("doctor@demo.com")} className="py-2.5 rounded-xl bg-slate-950 border border-cyan-500/40 text-xs font-bold text-cyan-400">Doctor</button>
              <button onClick={() => quickLogin("admin@demo.com")} className="py-2.5 rounded-xl bg-slate-950 border border-purple-500/40 text-xs font-bold text-purple-400">Admin</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const globalPendingAlerts = alerts.filter(
    (a) => a.status === "PENDING" && visiblePatients.some((p) => p.id === a.patient_id)
  );
  const patientAlerts = currentPatient ? alerts.filter((a) => a.patient_id === currentPatient.id) : [];
  const activePendingAlert = patientAlerts.find((a) => a.status === "PENDING");
  const isFallActive = Boolean(activePendingAlert);
  const patientContacts = currentPatient ? contacts.filter((c) => c.patient_id === currentPatient.id) : [];
  const primaryPhone = patientContacts[0]?.phone || "+91 98765 43210";

  const navItems =
    user.role === "CAREGIVER"
      ? [
          ["home", `Caregiver Home (${visiblePatients.length})`],
          ["history", "Alert History"],
          ["device", "Device Status"],
          ["settings", "Medical Profile & Contacts"],
        ]
      : user.role === "DOCTOR"
      ? [
          ["doc_dash", "Clinical Triage"],
          ["doc_analytics", "Patient Analytics"],
          ["doc_history", "Fall Review Log"],
        ]
      : [
          ["adm_patients", "1. Add Patients"],
          ["adm_devices", "2. Pair Devices"],
          ["adm_users", "3. Assign Staff"],
          ["adm_rules", "4. Alert Rules"],
        ];

  return (
    <div className="min-h-screen bg-[#060b16] text-slate-100 font-sans">
      {/* ==================== GLOBAL EMERGENCY ALERT BAR ==================== */}
      {globalPendingAlerts.length > 0 && (
        <div className="bg-red-600 text-white px-4 py-2.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span>🚨 ACTIVE FALL EMERGENCY:</span>
            {globalPendingAlerts.map((ga) => {
              const pObj = patients.find((p) => p.id === ga.patient_id);
              return (
                <button
                  key={ga.id}
                  onClick={() => {
                    setSelectedPatientId(ga.patient_id);
                    if (user.role === "CAREGIVER") setTab("home");
                  }}
                  className="bg-red-800 hover:bg-red-900 px-3 py-1 rounded-lg underline"
                >
                  {pObj?.name || `Patient #${ga.patient_id}`} ({ga.smv_peak}g) — Switch & Respond
                </button>
              );
            })}
          </div>
          <button
            onClick={() => setSoundMuted(!soundMuted)}
            className="bg-red-950/60 px-2.5 py-1 rounded-lg text-[11px]"
          >
            {soundMuted ? "🔇 Unmute Alarm" : "🔊 Alarm Sound On"}
          </button>
        </div>
      )}

      {/* ==================== TOP HEADER ==================== */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur-xl px-4 md:px-8 py-3">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black flex items-center justify-center">
              FG
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base text-emerald-400">FallGuard AI</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                  {backendStatus === "ONLINE" ? "● Connected" : "○ Waking Server..."}
                </span>
              </div>

              {visiblePatients.length > 0 && user.role !== "ADMIN" && (
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Patient:</span>
                  <select
                    value={currentPatient?.id || ""}
                    onChange={(e) => setSelectedPatientId(Number(e.target.value))}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-0.5 text-xs font-semibold text-cyan-300"
                  >
                    {visiblePatients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.age}y) {p.status === "FALL_DETECTED" ? "🚨 FALL" : "✅ Safe"}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {user.role === "CAREGIVER" && (
              <button
                onClick={() => setShowSimulator(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-cyan-500/40 text-cyan-300 text-xs font-semibold"
              >
                🧪 Demo Simulator
              </button>
            )}
            <span className="text-[11px] uppercase px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-slate-700">
              {user.role}
            </span>
            <button
              onClick={() => {
                setUser(null);
                localStorage.removeItem("fallguard_user");
              }}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-red-950/60 text-xs font-semibold"
            >
              Logout
            </button>
          </div>
        </div>

        <nav className="max-w-6xl mx-auto mt-2.5 flex gap-2 overflow-x-auto pb-1">
          {navItems.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition ${
                tab === key
                  ? "bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950"
                  : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
        {/* ==================== CAREGIVER HOME ==================== */}
        {tab === "home" && currentPatient && (
          <>
            <div className="grid sm:grid-cols-3 gap-3">
              {visiblePatients.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setSelectedPatientId(p.id)}
                  className={`p-3.5 rounded-2xl border text-left transition flex items-center justify-between ${
                    p.id === currentPatient.id
                      ? "bg-slate-900 border-cyan-400"
                      : "bg-slate-900/50 border-slate-800 hover:border-slate-700"
                  }`}
                >
                  <div>
                    <p className="font-bold text-sm">{p.name}</p>
                    <p className="text-[11px] text-slate-400">
                      {p.worn_status === "ON_BODY" ? "⌚ On-Body" : "⚠️ Off-Body"} • 🔋 {p.battery}%
                    </p>
                  </div>
                  <span
                    className={`text-xs font-extrabold px-2.5 py-1 rounded-full ${
                      p.status === "FALL_DETECTED"
                        ? "bg-red-500/20 text-red-400 animate-pulse"
                        : "bg-emerald-500/20 text-emerald-400"
                    }`}
                  >
                    {p.status === "FALL_DETECTED" ? "🚨 FALL" : "✅ Safe"}
                  </span>
                </button>
              ))}
            </div>

            <div
              className={`rounded-3xl p-6 md:p-8 border-2 transition-all ${
                isFallActive
                  ? "bg-red-950/80 border-red-500 shadow-2xl shadow-red-500/20"
                  : "bg-emerald-950/25 border-emerald-500/50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl md:text-4xl font-black">
                    {isFallActive ? `🚨 FALL ALERT: ${currentPatient.name}` : `✅ ${currentPatient.name} is Safe`}
                  </h2>
                  <p className="text-xs md:text-sm text-slate-300 mt-2">
                    {isFallActive && activePendingAlert
                      ? `${activePendingAlert.clinical_summary} (${activePendingAlert.trigger_count}x grouped triggers)`
                      : `Last ping: ${new Date(currentPatient.last_seen).toLocaleTimeString()} • Battery: ${currentPatient.battery}%`}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={`tel:${primaryPhone.replace(/\s+/g, "")}`}
                    className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold text-sm"
                  >
                    📞 Call Emergency ({primaryPhone})
                  </a>
                  {activePendingAlert && (
                    <>
                      <button
                        onClick={() => resolveAlert(activePendingAlert.id, "ACKNOWLEDGED")}
                        className="px-4 py-3 rounded-xl bg-emerald-400 text-slate-950 font-extrabold text-sm"
                      >
                        ✓ Acknowledge
                      </button>
                      <button
                        onClick={() => resolveAlert(activePendingAlert.id, "FALSE_ALARM")}
                        className="px-4 py-3 rounded-xl bg-slate-800 border border-slate-600 text-slate-200 font-bold text-sm"
                      >
                        ✕ False Alarm
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-slate-900 border border-cyan-500/30 rounded-2xl p-5 space-y-2">
                <h3 className="font-bold text-sm text-cyan-400">🩺 Doctor’s Care Instructions</h3>
                <p className="text-xs md:text-sm text-slate-200 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  {currentPatient.doctor_notes}
                </p>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2">
                <h3 className="font-bold text-sm text-amber-400">📋 Medical Snapshot</h3>
                <div className="text-xs space-y-1 text-slate-300 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  <p><strong>Conditions:</strong> {currentPatient.conditions}</p>
                  <p><strong>Medications:</strong> <span className="text-amber-300">{currentPatient.medications}</span></p>
                  <p><strong>Blood Group:</strong> {currentPatient.blood_group} • <strong>Allergies:</strong> {currentPatient.allergies}</p>
                </div>
              </div>
            </div>
          </>
        )}

        {/* ==================== HISTORY ==================== */}
        {tab === "history" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-bold">Fall History — {currentPatient?.name}</h2>
            {patientAlerts.map((a) => (
              <div key={a.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap justify-between gap-3">
                <div>
                  <p className="text-xs font-bold">
                    {new Date(a.timestamp).toLocaleString()} • <span className="text-cyan-400">{a.status}</span>
                  </p>
                  <p className="text-xs text-slate-300 mt-1">{a.clinical_summary}</p>
                </div>
                <div className="flex gap-2">
                  <button onClick={() => setSelectedEvent(a)} className="px-3 py-1.5 rounded-lg bg-slate-800 text-xs font-bold">
                    Details
                  </button>
                  {a.status === "PENDING" && (
                    <button onClick={() => resolveAlert(a.id, "ACKNOWLEDGED")} className="px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 text-xs font-bold">
                      ✓ Acknowledge
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ==================== DEVICE STATUS ==================== */}
        {tab === "device" && currentPatient && (
          <div className="grid sm:grid-cols-3 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Wearing Status</p>
              <p className="text-2xl font-black text-emerald-400 mt-1">{currentPatient.worn_status}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Wearable Battery</p>
              <p className={`text-3xl font-black mt-1 ${currentPatient.battery < 20 ? "text-red-400" : "text-emerald-400"}`}>
                {currentPatient.battery}%
              </p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Last Sync</p>
              <p className="text-lg font-bold mt-1">{new Date(currentPatient.last_seen).toLocaleTimeString()}</p>
            </div>
          </div>
        )}

        {/* ==================== MEDICAL PROFILE & CONTACTS ==================== */}
        {tab === "settings" && currentPatient && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 text-xs">
            <h2 className="text-xl font-bold">Medical Profile & Escalation Contacts — {currentPatient.name}</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <input value={profileForm.conditions} onChange={(e) => setProfileForm({ ...profileForm, conditions: e.target.value })} placeholder="Conditions" className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <input value={profileForm.medications} onChange={(e) => setProfileForm({ ...profileForm, medications: e.target.value })} placeholder="Medications" className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <input value={profileForm.blood_group} onChange={(e) => setProfileForm({ ...profileForm, blood_group: e.target.value })} placeholder="Blood Group" className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <input value={profileForm.allergies} onChange={(e) => setProfileForm({ ...profileForm, allergies: e.target.value })} placeholder="Allergies" className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
            </div>
            <button
              onClick={async () => {
                await fetch(`${API_BASE}/api/patients/${currentPatient.id}/profile`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify(profileForm),
                });
                await syncData();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold"
            >
              ✓ Save Medical Profile
            </button>

            <div className="pt-4 border-t border-slate-800 space-y-2">
              <h3 className="font-bold text-sm">Emergency Contacts</h3>
              {patientContacts.map((c) => (
                <div key={c.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between">
                  <span><strong>{c.name}</strong> • {c.phone}</span>
                  <span className="text-cyan-400">{c.relation}</span>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <input placeholder="Name" value={newContact.name} onChange={(e) => setNewContact({ ...newContact, name: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
                <input placeholder="Phone" value={newContact.phone} onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
                <button
                  onClick={async () => {
                    if (!newContact.name || !newContact.phone) return;
                    await fetch(`${API_BASE}/api/contacts`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ patient_id: currentPatient.id, ...newContact }),
                    });
                    setNewContact({ name: "", phone: "", relation: "Backup Family" });
                    await syncData();
                  }}
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold"
                >
                  + Add Contact
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== DOCTOR PORTAL ==================== */}
        {tab === "doc_dash" && currentPatient && (
          <div className="space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <h3 className="font-bold text-sm mb-3">Patient Clinical Triage</h3>
              <div className="grid md:grid-cols-3 gap-3">
                {visiblePatients.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedPatientId(p.id)}
                    className={`p-4 rounded-2xl border text-left ${
                      p.id === currentPatient.id ? "bg-cyan-950/40 border-cyan-400" : "bg-slate-950 border-slate-800"
                    }`}
                  >
                    <div className="flex justify-between">
                      <span className="font-bold text-sm">{p.name}</span>
                      <span className="text-xs font-bold text-amber-400">Risk: {p.risk_score}/100</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{p.conditions}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2 text-xs">
                <h3 className="font-bold text-sm">Risk Score Breakdown ({currentPatient.risk_score}/100)</h3>
                <p className="bg-slate-950 p-3 rounded-xl border border-slate-800">{currentPatient.risk_factors}</p>
                <p><strong>Medications:</strong> {currentPatient.medications}</p>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-2">
                <div className="flex justify-between">
                  <h3 className="font-bold text-sm text-cyan-400">Care Instructions for Caregiver</h3>
                  {noteSavedToast && <span className="text-xs text-emerald-400 font-bold">✓ Sent!</span>}
                </div>
                <textarea rows={3} value={doctorNoteDraft} onChange={(e) => setDoctorNoteDraft(e.target.value)} className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs" />
                <button
                  onClick={async () => {
                    await fetch(`${API_BASE}/api/patients/${currentPatient.id}/notes`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ doctor_notes: doctorNoteDraft }),
                    });
                    setNoteSavedToast(true);
                    setTimeout(() => setNoteSavedToast(false), 2000);
                    await syncData();
                  }}
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
                >
                  Publish Instructions
                </button>
              </div>
            </div>
          </div>
        )}

        {tab === "doc_analytics" && currentPatient && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 text-xs">
            <div className="flex justify-between items-center">
              <h2 className="text-xl font-bold">Fall Analytics — {currentPatient.name}</h2>
              <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold">
                📄 Print Report
              </button>
            </div>
            <div className="grid sm:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <p className="font-bold text-slate-200">Time-of-Day Pattern</p>
                <p>🌅 Morning Transition: <strong>50%</strong></p>
                <p>🌙 Nighttime Movement: <strong>35%</strong></p>
                <p>☀️ Daytime Activity: <strong>15%</strong></p>
              </div>
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <p className="font-bold text-slate-200">Post-Fall Mobility</p>
                <p>Motionless &gt;12s: <strong>{patientAlerts.filter((a) => a.motionless_after).length} incidents</strong></p>
                <p>Total Recorded Falls: <strong>{patientAlerts.length}</strong></p>
              </div>
            </div>
          </div>
        )}

        {tab === "doc_history" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
            <h2 className="text-xl font-bold">All Patient Fall Events</h2>
            {alerts.map((a) => {
              const pName = patients.find((p) => p.id === a.patient_id)?.name || `Patient #${a.patient_id}`;
              return (
                <div key={a.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-cyan-400">{pName} — {new Date(a.timestamp).toLocaleString()}</p>
                    <p className="text-slate-300 mt-1">{a.clinical_summary}</p>
                  </div>
                  <div className="flex gap-2">
                    <button onClick={() => setSelectedEvent(a)} className="px-3 py-1.5 rounded-lg bg-slate-800 font-bold">
                      Details
                    </button>
                    {!a.doctor_reviewed ? (
                      <button
                        onClick={async () => {
                          await fetch(`${API_BASE}/api/alerts/${a.id}/review`, { method: "POST" });
                          await syncData();
                        }}
                        className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 font-bold"
                      >
                        Mark Reviewed
                      </button>
                    ) : (
                      <span className="text-emerald-400 font-bold self-center">✓ Reviewed</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ==================== ADMIN PORTAL ==================== */}
        {tab === "adm_patients" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5 text-xs">
            <h2 className="text-xl font-bold">1. Add / Manage Elderly Patients</h2>
            <div className="grid sm:grid-cols-3 gap-3">
              <input placeholder="Patient Name" value={newPatientForm.name} onChange={(e) => setNewPatientForm({ ...newPatientForm, name: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <input type="number" placeholder="Age" value={newPatientForm.age} onChange={(e) => setNewPatientForm({ ...newPatientForm, age: Number(e.target.value) })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <input placeholder="Blood Group" value={newPatientForm.blood_group} onChange={(e) => setNewPatientForm({ ...newPatientForm, blood_group: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <input placeholder="Conditions" value={newPatientForm.conditions} onChange={(e) => setNewPatientForm({ ...newPatientForm, conditions: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <input placeholder="Medications" value={newPatientForm.medications} onChange={(e) => setNewPatientForm({ ...newPatientForm, medications: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <button
                onClick={async () => {
                  if (!newPatientForm.name) return;
                  await fetch(`${API_BASE}/api/patients`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(newPatientForm),
                  });
                  setNewPatientForm({ name: "", age: 75, gender: "Female", blood_group: "O+", conditions: "", medications: "", allergies: "None" });
                  await syncData();
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold"
              >
                + Enroll Patient
              </button>
            </div>
            <div className="space-y-2 pt-3 border-t border-slate-800">
              {patients.map((p) => (
                <div key={p.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex justify-between">
                  <span><strong>#{p.id} {p.name}</strong> ({p.age}y, {p.blood_group}) — {p.conditions}</span>
                  <span className="text-cyan-400">{p.worn_status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "adm_devices" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 text-xs">
            <h2 className="text-xl font-bold">2. Pair ESP32 Wearables to Patients</h2>
            {devices.map((d) => (
              <div key={d.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap justify-between items-center gap-3">
                <div>
                  <p className="font-bold text-sm">{d.id} ({d.firmware})</p>
                  <p className="text-slate-400">Battery: {d.battery}% • Status: {d.status}</p>
                </div>
                <select
                  value={d.patient_id || ""}
                  onChange={async (e) => {
                    const pid = e.target.value ? Number(e.target.value) : null;
                    await fetch(`${API_BASE}/api/devices/${d.id}/assign`, {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ patient_id: pid }),
                    });
                    await syncData();
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 border border-slate-700"
                >
                  <option value="">-- Unassigned --</option>
                  {patients.map((p) => (
                    <option key={p.id} value={p.id}>#{p.id} {p.name}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        )}

        {tab === "adm_users" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 text-xs">
            <h2 className="text-xl font-bold">3. Assign Caregivers & Doctors to Patients</h2>
            {usersList.map((u) => {
              const uIds = u.assigned_patient_ids.split(",").map((x) => Number(x)).filter(Boolean);
              return (
                <div key={u.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                  <div className="flex justify-between">
                    <span><strong className="text-sm">{u.name}</strong> ({u.email})</span>
                    <span className="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 font-bold">{u.role}</span>
                  </div>
                  <div className="flex flex-wrap gap-3">
                    {patients.map((p) => {
                      const checked = uIds.includes(p.id);
                      return (
                        <label key={p.id} className="flex items-center gap-1.5 cursor-pointer bg-slate-900 px-2.5 py-1 rounded-lg border border-slate-800">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={async () => {
                              const updated = checked ? uIds.filter((id) => id !== p.id) : [...uIds, p.id];
                              await fetch(`${API_BASE}/api/users/${u.id}/assign`, {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({ assigned_patient_ids: updated.join(",") }),
                              });
                              await syncData();
                            }}
                            className="accent-emerald-500"
                          />
                          {p.name}
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
            <div className="grid sm:grid-cols-4 gap-2 pt-3 border-t border-slate-800">
              <input placeholder="Name" value={newUserForm.name} onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <input placeholder="Email" value={newUserForm.email} onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800" />
              <select value={newUserForm.role} onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })} className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800">
                <option value="CAREGIVER">CAREGIVER</option>
                <option value="DOCTOR">DOCTOR</option>
              </select>
              <button
                onClick={async () => {
                  if (!newUserForm.name || !newUserForm.email) return;
                  await fetch(`${API_BASE}/api/users`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(newUserForm),
                  });
                  setNewUserForm({ name: "", email: "", role: "CAREGIVER", assigned_patient_ids: "1,2,3" });
                  await syncData();
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold"
              >
                + Add Staff
              </button>
            </div>
          </div>
        )}

        {tab === "adm_rules" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4 text-xs">
            <h2 className="text-xl font-bold">4. Alert Rules & Debounce Window</h2>
            <div className="flex flex-wrap gap-4">
              <select
                value={config.sensitivity}
                onChange={async (e) => {
                  await fetch(`${API_BASE}/api/config`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ sensitivity: e.target.value, cooldown_sec: config.cooldown_sec }),
                  });
                  await syncData();
                }}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
              >
                <option value="LOW">LOW</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="HIGH">HIGH</option>
              </select>
              <input
                type="number"
                value={config.cooldown_sec}
                onChange={async (e) => {
                  await fetch(`${API_BASE}/api/config`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ sensitivity: config.sensitivity, cooldown_sec: Number(e.target.value) || 15 }),
                  });
                  await syncData();
                }}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 w-32"
              />
            </div>
          </div>
        )}
      </main>

      {/* ==================== DEMO SIMULATOR MODAL ==================== */}
      {showSimulator && currentPatient && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-700 rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-base text-cyan-400">🧪 Demo Simulator</h3>
              <button onClick={() => setShowSimulator(false)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <p className="text-xs text-slate-400">
              Trigger a fall test for <strong>{currentPatient.name}</strong>:
            </p>
            <button
              disabled={simulating}
              onClick={async () => {
                await triggerDemoFall();
                setShowSimulator(false);
              }}
              className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs"
            >
              {simulating ? "Triggering..." : `🚨 Simulate Fall for ${currentPatient.name}`}
            </button>
          </div>
        </div>
      )}

      {/* ==================== CLINICAL DETAILS MODAL ==================== */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-slate-900 border border-slate-700 rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-base text-cyan-400">Clinical Incident Assessment</h3>
              <button onClick={() => setSelectedEvent(null)} className="text-slate-400 hover:text-white">✕</button>
            </div>
            <p className="text-sm text-slate-200 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              {selectedEvent.clinical_summary}
            </p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-slate-400">Impact Severity</p>
                <p className="font-bold text-red-400 mt-0.5">{selectedEvent.severity} ({selectedEvent.smv_peak}g)</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-slate-400">Post-Fall Stillness</p>
                <p className="font-bold text-amber-400 mt-0.5">
                  {selectedEvent.motionless_after ? `Motionless (${selectedEvent.inactivity_sec}s)` : "Recovered quickly"}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-slate-400">Circadian Pattern</p>
                <p className="font-bold text-cyan-400 mt-0.5">{selectedEvent.time_pattern}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-slate-400">Grouped Triggers</p>
                <p className="font-bold text-emerald-400 mt-0.5">{selectedEvent.trigger_count}x (Debounced)</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}