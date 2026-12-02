import React, { useEffect, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "https://fallguard-ai-wip7.onrender.com";

const DEMO_USERS = {
  "caregiver@demo.com": { pass: "care123", role: "CAREGIVER", name: "Ananya Rao" },
  "doctor@demo.com": { pass: "doc123", role: "DOCTOR", name: "Dr. R. Sharma" },
  "admin@demo.com": { pass: "admin123", role: "ADMIN", name: "Muni Chandini" },
};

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
  const [backendStatus, setBackendStatus] = useState("CONNECTING");
  const [simulating, setSimulating] = useState(false);

  // Shared Database State
  const [patients, setPatients] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [devices, setDevices] = useState([]);
  const [usersList, setUsersList] = useState([]);
  const [config, setConfig] = useState({ sensitivity: "MEDIUM", cooldown_sec: 15, model_version: "v1.3-SVM-RBF" });

  // Form States
  const [historyFilter, setHistoryFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [doctorNoteDraft, setDoctorNoteDraft] = useState("");
  const [noteSavedToast, setNoteSavedToast] = useState(false);
  const [profileForm, setProfileForm] = useState({ conditions: "", medications: "", allergies: "", blood_group: "" });
  const [newContact, setNewContact] = useState({ name: "", phone: "", relation: "Backup Family" });
  const [newUserForm, setNewUserForm] = useState({ name: "", email: "", role: "CAREGIVER", assigned_patients: "Mrs. Lakshmi Devi" });

  const syncData = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/bootstrap`);
      if (!res.ok) throw new Error("Backend waking up");
      const data = await res.json();
      setPatients(data.patients || []);
      setAlerts(data.alerts || []);
      setContacts(data.contacts || []);
      setDevices(data.devices || []);
      setUsersList(data.users || []);
      if (data.config) setConfig(data.config);
      setBackendStatus("ONLINE");
    } catch {
      setBackendStatus("CONNECTING");
    }
  };

  useEffect(() => {
    if (!user) return;
    syncData();
    const interval = setInterval(syncData, 3000);
    return () => clearInterval(interval);
  }, [user]);

  const currentPatient = patients.find((p) => p.id === selectedPatientId) || patients[0];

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
    setTab(acc.role === "CAREGIVER" ? "home" : acc.role === "DOCTOR" ? "doc_dash" : "adm_dash");
  };

  const quickLogin = (demoEmail) => {
    const acc = DEMO_USERS[demoEmail];
    const session = { email: demoEmail, ...acc };
    setUser(session);
    localStorage.setItem("fallguard_user", JSON.stringify(session));
    setTab(acc.role === "CAREGIVER" ? "home" : acc.role === "DOCTOR" ? "doc_dash" : "adm_dash");
  };

  const resolveAlert = async (alertId, action) => {
    await fetch(`${API_BASE}/api/alerts/${alertId}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    await syncData();
  };

  const triggerDemoFall = async (isFall) => {
    if (!currentPatient) return;
    setSimulating(true);
    try {
      const acc = Array.from({ length: 100 }, (_, i) =>
        isFall
          ? i >= 45 && i <= 52
            ? [3.55, 1.2, 2.4]
            : [0.95, 0.05, 0.04]
          : [0.1, 0.05, i >= 40 && i <= 50 ? 1.65 : 1.01]
      );
      const gyro = Array.from({ length: 100 }, (_, i) =>
        isFall && i >= 45 && i <= 52 ? [230, 180, 140] : [5, 4, 2]
      );
      await fetch(`${API_BASE}/api/predict-window`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: currentPatient.id, acc, gyro }),
      });
      await syncData();
    } finally {
      setSimulating(false);
    }
  };

  const saveDoctorNote = async () => {
    if (!currentPatient) return;
    await fetch(`${API_BASE}/api/patients/${currentPatient.id}/notes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ doctor_notes: doctorNoteDraft }),
    });
    setNoteSavedToast(true);
    setTimeout(() => setNoteSavedToast(false), 2500);
    await syncData();
  };

  const savePatientProfile = async () => {
    if (!currentPatient) return;
    await fetch(`${API_BASE}/api/patients/${currentPatient.id}/profile`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(profileForm),
    });
    await syncData();
  };

  // ==================== LOGIN SCREEN ====================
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
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              required
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm"
              required
            />
            {loginError && <p className="text-xs text-red-400">{loginError}</p>}
            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-sm"
            >
              Sign In
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-800">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 text-center mb-3">Quick Role Demo Access</p>
            <div className="grid grid-cols-3 gap-2">
              <button onClick={() => quickLogin("caregiver@demo.com")} className="py-2.5 rounded-xl bg-slate-950 border border-emerald-500/40 text-xs font-bold text-emerald-400">
                Caregiver
              </button>
              <button onClick={() => quickLogin("doctor@demo.com")} className="py-2.5 rounded-xl bg-slate-950 border border-cyan-500/40 text-xs font-bold text-cyan-400">
                Doctor
              </button>
              <button onClick={() => quickLogin("admin@demo.com")} className="py-2.5 rounded-xl bg-slate-950 border border-purple-500/40 text-xs font-bold text-purple-400">
                Admin
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const patientAlerts = currentPatient ? alerts.filter((a) => a.patient_id === currentPatient.id) : [];
  const activePendingAlert = patientAlerts.find((a) => a.status === "PENDING");
  const isFallActive = Boolean(activePendingAlert) || currentPatient?.status === "FALL_DETECTED";
  const patientContacts = currentPatient ? contacts.filter((c) => c.patient_id === currentPatient.id) : [];
  const primaryPhone = patientContacts[0]?.phone || "+91 98765 43210";

  const filteredAlerts = patientAlerts.filter((a) => {
    const matchesSearch =
      a.clinical_summary.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.time_pattern.toLowerCase().includes(searchQuery.toLowerCase());
    if (!matchesSearch) return false;
    if (historyFilter === "PENDING") return a.status === "PENDING";
    if (historyFilter === "UNREVIEWED") return !a.doctor_reviewed;
    return true;
  });

  const navItems =
    user.role === "CAREGIVER"
      ? [
          ["home", "Caregiver Home"],
          ["history", "Alert History"],
          ["device", "Device Status"],
          ["settings", "Medical Profile & Settings"],
        ]
      : user.role === "DOCTOR"
      ? [
          ["doc_dash", "Clinical Triage"],
          ["doc_analytics", "Patient Analytics"],
          ["doc_history", "Fall Review Log"],
        ]
      : [
          ["adm_dash", "System Health"],
          ["adm_devices", "Device Pairing"],
          ["adm_users", "Users & Roles"],
        ];

  return (
    <div className="min-h-screen bg-[#060b16] text-slate-100 font-sans">
      {/* ==================== TOP BAR WITH MULTI-PATIENT SWITCHER ==================== */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/95 backdrop-blur-xl px-4 md:px-8 py-3">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black flex items-center justify-center">
              FG
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base text-emerald-400">FallGuard AI</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full border ${
                    backendStatus === "ONLINE"
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                      : "bg-amber-500/10 text-amber-300 border-amber-500/30"
                  }`}
                >
                  {backendStatus === "ONLINE" ? "● Connected" : "○ Waking Server..."}
                </span>
              </div>

              {/* Multi-Patient Switcher Dropdown */}
              {patients.length > 0 && (
                <div className="mt-1 flex items-center gap-1.5">
                  <span className="text-[11px] text-slate-400">Monitoring:</span>
                  <select
                    value={currentPatient?.id || 1}
                    onChange={(e) => setSelectedPatientId(Number(e.target.value))}
                    className="bg-slate-950 border border-slate-700 rounded-lg px-2 py-0.5 text-xs font-semibold text-cyan-300 focus:outline-none"
                  >
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.age}y) {p.status === "FALL_DETECTED" ? "🚨" : ""}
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
        {backendStatus !== "ONLINE" && (
          <div className="rounded-2xl bg-amber-950/50 border border-amber-500/40 px-4 py-3 flex items-center justify-between text-xs text-amber-200">
            <span>⏳ Connecting to Render cloud server... Free instances wake up in ~25 seconds.</span>
            <button onClick={syncData} className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold">
              Retry
            </button>
          </div>
        )}

        {/* ==================== A. CAREGIVER DASHBOARD ==================== */}
        {tab === "home" && currentPatient && (
          <>
            {/* High-Contrast Emergency / Safe Banner */}
            <div
              className={`rounded-3xl p-6 md:p-8 border-2 transition-all ${
                isFallActive
                  ? "bg-red-950/80 border-red-500 shadow-2xl shadow-red-500/20"
                  : "bg-emerald-950/25 border-emerald-500/50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        currentPatient.worn_status === "ON_BODY"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-amber-500/20 text-amber-300"
                      }`}
                    >
                      {currentPatient.worn_status === "ON_BODY" ? "⌚ Sensor On-Body" : "⚠️ Sensor Off-Body"}
                    </span>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        currentPatient.battery < 20 ? "bg-red-500/30 text-red-200" : "bg-slate-800 text-slate-300"
                      }`}
                    >
                      🔋 Battery: {currentPatient.battery}% {currentPatient.battery < 20 ? "(Charge Soon!)" : ""}
                    </span>
                  </div>

                  <h2 className="text-2xl md:text-4xl font-black mt-3">
                    {isFallActive
                      ? `🚨 FALL ALERT: ${currentPatient.name}`
                      : `✅ ${currentPatient.name} is Safe`}
                  </h2>
                  <p className="text-xs md:text-sm text-slate-300 mt-2">
                    {isFallActive && activePendingAlert
                      ? `${activePendingAlert.clinical_summary} (Grouped triggers: ${activePendingAlert.trigger_count}x)`
                      : `Monitoring active • Last ping: ${new Date(currentPatient.last_seen).toLocaleTimeString()}`}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={`tel:${primaryPhone.replace(/\s+/g, "")}`}
                    className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold text-sm shadow-lg"
                  >
                    📞 Call Emergency
                  </a>
                  {activePendingAlert && (
                    <>
                      <button
                        onClick={() => resolveAlert(activePendingAlert.id, "ACKNOWLEDGED")}
                        className="px-4 py-3 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-extrabold text-sm"
                      >
                        ✓ Acknowledge
                      </button>
                      <button
                        onClick={() => resolveAlert(activePendingAlert.id, "FALSE_ALARM")}
                        className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-600 text-slate-200 font-bold text-sm"
                      >
                        ✕ Mark False Alarm
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Doctor's Care Instructions + Quick Medical Summary */}
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-slate-900/80 border border-cyan-500/30 rounded-2xl p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-cyan-400">🩺 Doctor’s Care Instructions</h3>
                  <span className="text-[11px] text-slate-400">Dr. R. Sharma</span>
                </div>
                <p className="text-xs md:text-sm text-slate-200 leading-relaxed bg-slate-950/90 p-3.5 rounded-xl border border-slate-800">
                  {currentPatient.doctor_notes}
                </p>
              </div>

              <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-sm text-amber-400">📋 Critical Medical Snapshot</h3>
                  <button onClick={() => setTab("settings")} className="text-xs text-cyan-400 hover:underline">
                    Edit Profile →
                  </button>
                </div>
                <div className="text-xs space-y-1.5 text-slate-300 bg-slate-950/90 p-3.5 rounded-xl border border-slate-800">
                  <p>
                    <strong>Conditions:</strong> {currentPatient.conditions}
                  </p>
                  <p>
                    <strong>Medications:</strong> <span className="text-amber-300">{currentPatient.medications}</span>
                  </p>
                  <p>
                    <strong>Blood Group:</strong> {currentPatient.blood_group} • <strong>Allergies:</strong>{" "}
                    {currentPatient.allergies}
                  </p>
                </div>
              </div>
            </div>

            {/* Grouped Incident Feed */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-sm">Recent Fall Incidents (Grouped & Debounced)</h3>
                <button onClick={() => setTab("history")} className="text-xs text-cyan-400 hover:underline">
                  View All ({patientAlerts.length}) →
                </button>
              </div>
              <div className="space-y-2.5">
                {patientAlerts.slice(0, 4).map((a) => (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                            a.status === "PENDING"
                              ? "bg-red-500/20 text-red-400"
                              : a.status === "FALSE_ALARM"
                              ? "bg-slate-700 text-slate-300"
                              : "bg-emerald-500/20 text-emerald-400"
                          }`}
                        >
                          {a.status}
                        </span>
                        <span className="text-xs font-bold">{new Date(a.timestamp).toLocaleString()}</span>
                        {a.trigger_count > 1 && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300">
                            {a.trigger_count} grouped triggers
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{a.clinical_summary}</p>
                    </div>
                    {a.status === "PENDING" && (
                      <button
                        onClick={() => resolveAlert(a.id, "ACKNOWLEDGED")}
                        className="px-3 py-1.5 rounded-lg bg-emerald-400 text-slate-950 text-xs font-bold"
                      >
                        ✓ Acknowledge
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </>
        )}

        {/* ==================== CAREGIVER DEVICE STATUS ==================== */}
        {tab === "device" && currentPatient && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Wearing Status</p>
              <p
                className={`text-2xl font-black mt-1 ${
                  currentPatient.worn_status === "ON_BODY" ? "text-emerald-400" : "text-amber-400"
                }`}
              >
                {currentPatient.worn_status === "ON_BODY" ? "On-Body / Worn" : "Off-Body"}
              </p>
              <p className="text-xs text-slate-400 mt-2">Skin-contact & micro-motion check</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Wearable Battery</p>
              <p className={`text-3xl font-black mt-1 ${currentPatient.battery < 20 ? "text-red-400" : "text-emerald-400"}`}>
                {currentPatient.battery}%
              </p>
              <p className="text-xs text-slate-400 mt-2">
                {currentPatient.battery < 20 ? "⚠️ Low battery! Please charge." : "~15 hrs remaining"}
              </p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Last Sync / Ping</p>
              <p className="text-lg font-bold mt-1">{new Date(currentPatient.last_seen).toLocaleTimeString()}</p>
              <p className="text-xs text-emerald-400 mt-2">{currentPatient.signal}</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
              <p className="text-xs text-slate-400">Sensor Health Check</p>
              <p className="text-sm font-bold text-cyan-400">MPU6050 50Hz OK</p>
              <button
                onClick={() => setShowSimulator(true)}
                className="mt-2 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold"
              >
                Open Test Simulator
              </button>
            </div>
          </div>
        )}

        {/* ==================== CAREGIVER MEDICAL PROFILE & CONTACTS ==================== */}
        {tab === "settings" && currentPatient && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div>
              <h2 className="text-xl font-bold">Patient Medical Profile ({currentPatient.name})</h2>
              <p className="text-xs text-slate-400">Shared directly with the attending geriatrician during emergencies</p>
            </div>

            <div className="grid sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Pre-existing Conditions (BP, Diabetes, Vertigo, Osteoporosis)</label>
                <input
                  value={profileForm.conditions}
                  onChange={(e) => setProfileForm({ ...profileForm, conditions: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Current Medications (Highlight Blood Thinners)</label>
                <input
                  value={profileForm.medications}
                  onChange={(e) => setProfileForm({ ...profileForm, medications: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Blood Group</label>
                <input
                  value={profileForm.blood_group}
                  onChange={(e) => setProfileForm({ ...profileForm, blood_group: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Allergies</label>
                <input
                  value={profileForm.allergies}
                  onChange={(e) => setProfileForm({ ...profileForm, allergies: e.target.value })}
                  className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-slate-800"
                />
              </div>
            </div>
            <button onClick={savePatientProfile} className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs">
              ✓ Save Medical Profile to Database
            </button>

            <div className="border-t border-slate-800 pt-5 space-y-3">
              <h3 className="font-bold text-sm">Emergency Escalation Contacts</h3>
              {patientContacts.map((c) => (
                <div key={c.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between text-xs">
                  <span>
                    <strong>{c.name}</strong> • {c.phone}
                  </span>
                  <span className="text-cyan-400">{c.relation}</span>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <input
                  placeholder="Name"
                  value={newContact.name}
                  onChange={(e) => setNewContact({ ...newContact, name: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
                <input
                  placeholder="Phone (+91...)"
                  value={newContact.phone}
                  onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
                  className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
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
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
                >
                  + Add Escalation Contact
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ==================== B. DOCTOR CLINICAL TRIAGE & TREATMENT ==================== */}
        {tab === "doc_dash" && currentPatient && (
          <div className="space-y-6">
            {/* Patient Triage Queue */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <h3 className="font-bold text-sm mb-3">High-Risk Patient Triage Queue (Click to inspect patient)</h3>
              <div className="grid md:grid-cols-3 gap-3">
                {patients.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => setSelectedPatientId(p.id)}
                    className={`p-4 rounded-2xl border text-left transition ${
                      p.id === currentPatient.id
                        ? "bg-cyan-950/40 border-cyan-400"
                        : "bg-slate-950 border-slate-800 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex justify-between items-center">
                      <span className="font-bold text-sm">{p.name}</span>
                      <span
                        className={`text-xs font-black px-2 py-0.5 rounded ${
                          p.risk_score >= 75 ? "bg-red-500/20 text-red-400" : "bg-amber-500/20 text-amber-300"
                        }`}
                      >
                        Risk: {p.risk_score}/100
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">{p.conditions}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Why Risk Score Is High + Care Instructions Editor */}
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-sm">Clinical Fall Risk Breakdown</h3>
                  <span className="text-xl font-black text-amber-400">{currentPatient.risk_score} / 100</span>
                </div>
                <p className="text-xs text-slate-300 bg-slate-950 p-3.5 rounded-xl border border-slate-800">
                  <strong>Contributing Factors:</strong> {currentPatient.risk_factors}
                </p>
                <div className="text-xs text-slate-400 space-y-1">
                  <p>• <strong>Active Medications:</strong> {currentPatient.medications}</p>
                  <p>• <strong>Allergies:</strong> {currentPatient.allergies} • <strong>Blood Group:</strong> {currentPatient.blood_group}</p>
                </div>
              </div>

              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <div className="flex justify-between items-center">
                  <h3 className="font-bold text-sm text-cyan-400">Care Instructions for Caregiver</h3>
                  {noteSavedToast && <span className="text-xs text-emerald-400 font-bold">✓ Synced to Caregiver!</span>}
                </div>
                <textarea
                  rows={3}
                  value={doctorNoteDraft}
                  onChange={(e) => setDoctorNoteDraft(e.target.value)}
                  className="w-full p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-200"
                />
                <button
                  onClick={saveDoctorNote}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs"
                >
                  Publish Instructions to Caregiver
                </button>
              </div>
            </div>

            {/* Plain-Language Clinical Fall Events */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <h3 className="font-bold text-sm mb-3">Recent Fall Incidents — Clinical Interpretation</h3>
              <div className="space-y-2.5">
                {patientAlerts.map((a) => (
                  <div
                    key={a.id}
                    className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-cyan-400">{new Date(a.timestamp).toLocaleString()}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded bg-slate-800 text-slate-300">{a.time_pattern}</span>
                        {a.doctor_reviewed ? (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-bold">
                            ✓ Reviewed
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-slate-200">{a.clinical_summary}</p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => setSelectedEvent(a)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
                      >
                        Clinical Details
                      </button>
                      {!a.doctor_reviewed && (
                        <button
                          onClick={async () => {
                            await fetch(`${API_BASE}/api/alerts/${a.id}/review`, { method: "POST" });
                            await syncData();
                          }}
                          className="px-3 py-1.5 rounded-lg bg-cyan-500 text-slate-950 text-xs font-bold"
                        >
                          Mark Reviewed
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================== DOCTOR ANALYTICS & HISTORY ==================== */}
        {tab === "doc_analytics" && currentPatient && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex justify-between items-center">
              <div>
                <h2 className="text-xl font-bold">Fall Pattern Analytics — {currentPatient.name}</h2>
                <p className="text-xs text-slate-400">Identifies circadian risk windows to optimize medication timing</p>
              </div>
              <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs">
                📄 Print Summary
              </button>
            </div>
            <div className="grid md:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <h4 className="font-bold text-slate-200">Time-of-Day Pattern Breakdown</h4>
                <p>🌅 Morning Transition (05:00–11:00): <strong>50%</strong> (Orthostatic BP drop risk)</p>
                <p>🌙 Nighttime Movement (18:00–05:00): <strong>35%</strong> (Nocturnal washroom trips)</p>
                <p>☀️ Daytime Activity (11:00–18:00): <strong>15%</strong></p>
              </div>
              <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <h4 className="font-bold text-slate-200">Post-Fall Mobility Observation</h4>
                <p>• Motionless &gt;15s after impact: <strong>{patientAlerts.filter((a) => a.motionless_after).length} incidents</strong></p>
                <p>• Quick self-recovery (&lt;12s): <strong>{patientAlerts.filter((a) => !a.motionless_after).length} incidents</strong></p>
              </div>
            </div>
          </div>
        )}

        {(tab === "history" || tab === "doc_history") && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold">Fall Incident History</h2>
              <div className="flex flex-wrap gap-2">
                <input
                  placeholder="Search pattern or summary..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-xs"
                />
                {["ALL", "PENDING", "UNREVIEWED"].map((f) => (
                  <button
                    key={f}
                    onClick={() => setHistoryFilter(f)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                      historyFilter === f ? "bg-cyan-500 text-slate-950" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2.5">
              {filteredAlerts.map((a) => (
                <div key={a.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold">
                      {new Date(a.timestamp).toLocaleString()} • <span className="text-cyan-400">{a.status}</span>
                    </p>
                    <p className="text-xs text-slate-300 mt-1">{a.clinical_summary}</p>
                  </div>
                  <button onClick={() => setSelectedEvent(a)} className="text-xs text-cyan-400 font-bold">
                    Details →
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== C. ADMIN PORTAL ==================== */}
        {tab === "adm_dash" && (
          <div className="space-y-6">
            <div className="grid sm:grid-cols-4 gap-4">
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Active Wearables</p>
                <p className="text-3xl font-black text-emerald-400 mt-1">
                  {devices.filter((d) => d.status === "ONLINE").length} / {devices.length}
                </p>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Total Incidents</p>
                <p className="text-3xl font-black text-cyan-400 mt-1">{alerts.length}</p>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Debounce Cooldown</p>
                <p className="text-3xl font-black text-amber-400 mt-1">{config.cooldown_sec}s</p>
              </div>
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">AI Sensitivity</p>
                <p className="text-2xl font-black text-purple-400 mt-1">{config.sensitivity}</p>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h3 className="font-bold text-base">Alert Rules & Debounce Configuration</h3>
              <div className="flex flex-wrap items-center gap-4 text-xs">
                <div>
                  <label className="block text-slate-400 mb-1">SVM Detection Sensitivity</label>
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
                    <option value="LOW">LOW (Fewer false alarms)</option>
                    <option value="MEDIUM">MEDIUM (Balanced)</option>
                    <option value="HIGH">HIGH (Maximum recall)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Duplicate Alert Grouping Window (Seconds)</label>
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
            </div>
          </div>
        )}

        {tab === "adm_devices" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
            <h2 className="text-xl font-bold mb-2">Device Inventory & Patient Pairing</h2>
            {devices.map((d) => (
              <div key={d.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm">
                    {d.id} <span className="text-xs text-slate-400">({d.firmware})</span>
                  </p>
                  <p className="text-xs text-slate-400">
                    Battery: {d.battery}% • Status: {d.status} • {d.worn_status}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span>Paired Patient:</span>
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
                    <option value="">-- Unpaired (Standby) --</option>
                    {patients.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "adm_users" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-xl font-bold">User Accounts & Role Assignments</h2>
            <div className="grid sm:grid-cols-4 gap-2">
              <input
                placeholder="Full Name"
                value={newUserForm.name}
                onChange={(e) => setNewUserForm({ ...newUserForm, name: e.target.value })}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <input
                placeholder="Email"
                value={newUserForm.email}
                onChange={(e) => setNewUserForm({ ...newUserForm, email: e.target.value })}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              />
              <select
                value={newUserForm.role}
                onChange={(e) => setNewUserForm({ ...newUserForm, role: e.target.value })}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-slate-800 text-xs"
              >
                <option value="CAREGIVER">CAREGIVER</option>
                <option value="DOCTOR">DOCTOR</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <button
                onClick={async () => {
                  if (!newUserForm.name || !newUserForm.email) return;
                  await fetch(`${API_BASE}/api/users`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(newUserForm),
                  });
                  setNewUserForm({ name: "", email: "", role: "CAREGIVER", assigned_patients: "Mrs. Lakshmi Devi" });
                  await syncData();
                }}
                className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
              >
                + Save User Account
              </button>
            </div>
            <div className="space-y-2">
              {usersList.map((u) => (
                <div key={u.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex justify-between text-xs">
                  <span>
                    <strong>{u.name}</strong> ({u.email})
                  </span>
                  <span className="text-cyan-400">
                    {u.role} • {u.assigned_patients}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>

      {/* ==================== CONTAINED DEMO SIMULATOR MODAL ==================== */}
      {showSimulator && currentPatient && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-slate-900 border border-slate-700 rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-base text-cyan-400">🧪 Wearable Demo Simulator</h3>
              <button onClick={() => setShowSimulator(false)} className="text-slate-400 hover:text-white text-sm">
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-400">
              Simulate 50Hz MPU6050 sensor windows for <strong>{currentPatient.name}</strong>. Consecutive falls within{" "}
              {config.cooldown_sec}s are automatically debounced and grouped.
            </p>
            <div className="space-y-2.5">
              <button
                disabled={simulating}
                onClick={async () => {
                  await triggerDemoFall(true);
                  setShowSimulator(false);
                }}
                className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 text-white font-bold text-xs"
              >
                {simulating ? "Sending Sensor Window..." : "🚨 Simulate Hard Fall Event"}
              </button>
              <button
                disabled={simulating}
                onClick={async () => {
                  await triggerDemoFall(false);
                  setShowSimulator(false);
                }}
                className="w-full py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 font-bold text-xs"
              >
                🚶 Simulate Normal Walk / Quick Sit (Non-Fall)
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================== PLAIN-LANGUAGE CLINICAL EVENT MODAL ==================== */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-slate-900 border border-slate-700 rounded-3xl p-6 space-y-4">
            <div className="flex justify-between items-center">
              <h3 className="font-bold text-base text-cyan-400">Clinical Incident Assessment</h3>
              <button onClick={() => setSelectedEvent(null)} className="text-slate-400 hover:text-white text-sm">
                ✕
              </button>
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
                <p className="text-slate-400">Grouped Sensor Triggers</p>
                <p className="font-bold text-emerald-400 mt-0.5">{selectedEvent.trigger_count}x (Debounced)</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}