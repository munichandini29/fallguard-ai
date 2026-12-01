import React, { useEffect, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

const DEMO_USERS = {
  "caregiver@demo.com": {
    pass: "care123",
    role: "CAREGIVER",
    name: "Ananya Rao",
    title: "Primary Family Caregiver",
    patient: "Mrs. Lakshmi Devi (76 yrs)",
  },
  "doctor@demo.com": {
    pass: "doc123",
    role: "DOCTOR",
    name: "Dr. R. Sharma",
    title: "Geriatric Specialist",
    patient: "Mrs. Lakshmi Devi (ID: #EL-104)",
  },
  "admin@demo.com": {
    pass: "admin123",
    role: "ADMIN",
    name: "Muni Chandini",
    title: "System & ML Maintainer",
    patient: "All Fleet Nodes",
  },
};

export default function App() {
  // Auth State
  const [user, setUser] = useState(() => {
    const saved = localStorage.getItem("fallguard_user");
    return saved ? JSON.parse(saved) : null;
  });
  const [email, setEmail] = useState("caregiver@demo.com");
  const [password, setPassword] = useState("care123");
  const [rememberMe, setRememberMe] = useState(true);
  const [loginError, setLoginError] = useState("");

  // Navigation & Modal State
  const [tab, setTab] = useState("home");
  const [selectedEvent, setSelectedEvent] = useState(null);

  // Live Backend Telemetry
  const [statusData, setStatusData] = useState({
    status: "SAFE",
    battery: 88,
    signal: "Strong (-54 dBm)",
    last_seen: new Date().toISOString(),
    sensitivity: "MEDIUM",
    latest_smv: 1.01,
    latest_confidence: 0.04,
    waveform: Array(50).fill(1.0),
  });
  const [alerts, setAlerts] = useState([]);
  const [simulating, setSimulating] = useState(false);

  // Caregiver Filters & Preferences
  const [historyFilter, setHistoryFilter] = useState("ALL"); // ALL | TODAY | 7DAYS
  const [notifPrefs, setNotifPrefs] = useState({ push: true, sms: true, whatsapp: true });
  const [contacts, setContacts] = useState([
    { id: 1, name: "Ananya Rao (Daughter)", phone: "+91 98765 43210", relation: "Primary" },
    { id: 2, name: "Dr. R. Sharma", phone: "+91 91234 56789", relation: "Geriatrician" },
  ]);
  const [newContact, setNewContact] = useState({ name: "", phone: "", relation: "Emergency" });

  // Admin Management States
  const [devices, setDevices] = useState([
    { id: "ESP32-NODE-01", patient: "Mrs. Lakshmi Devi", fw: "v2.4.1-50Hz", status: "ONLINE", battery: 88 },
    { id: "ESP32-NODE-02", patient: "Mr. Venkat Rao", fw: "v2.4.1-50Hz", status: "ONLINE", battery: 74 },
    { id: "ESP32-NODE-03", patient: "Mrs. Padma Kumari", fw: "v2.3.9-50Hz", status: "OFFLINE", battery: 19 },
  ]);
  const [modelVersion, setModelVersion] = useState("v1.2-SVM-RBF (SisFall-50Hz)");
  const [retraining, setRetraining] = useState(false);
  const [sysLogs, setSysLogs] = useState([
    "[20:12:04] INFO: FastAPI inference engine active (Latency avg: 42ms)",
    "[20:15:30] INFO: ESP32-NODE-01 heartbeat received (50Hz stream stable)",
    "[20:18:11] INFO: SVM classifier threshold verified at MEDIUM (0.60)",
  ]);
  const [managedUsers, setManagedUsers] = useState([
    { id: 1, name: "Ananya Rao", email: "caregiver@demo.com", role: "CAREGIVER", assigned: "Mrs. Lakshmi Devi" },
    { id: 2, name: "Dr. R. Sharma", email: "doctor@demo.com", role: "DOCTOR", assigned: "Ward A (3 Patients)" },
  ]);
  const [newUserForm, setNewUserForm] = useState({ name: "", email: "", role: "CAREGIVER", assigned: "Mrs. Lakshmi Devi" });

  const fetchAll = async () => {
    try {
      const [sRes, aRes] = await Promise.all([
        fetch(`${API_BASE}/api/status`),
        fetch(`${API_BASE}/api/alerts`),
      ]);
      if (sRes.ok) setStatusData(await sRes.json());
      if (aRes.ok) setAlerts(await aRes.json());
    } catch (err) {
      console.error("Telemetry sync error:", err);
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchAll();
    const timer = setInterval(fetchAll, 2000);
    return () => clearInterval(timer);
  }, [user]);

  const handleLogin = (e) => {
    e.preventDefault();
    const account = DEMO_USERS[email.trim().toLowerCase()];
    if (!account || account.pass !== password) {
      setLoginError("Invalid credentials. Use one of the Demo Login buttons below.");
      return;
    }
    const sessionUser = { email: email.trim().toLowerCase(), ...account };
    setUser(sessionUser);
    setLoginError("");
    setTab(account.role === "CAREGIVER" ? "home" : account.role === "DOCTOR" ? "doc_dash" : "adm_dash");
    if (rememberMe) localStorage.setItem("fallguard_user", JSON.stringify(sessionUser));
  };

  const quickDemoLogin = (demoEmail) => {
    const account = DEMO_USERS[demoEmail];
    const sessionUser = { email: demoEmail, ...account };
    setEmail(demoEmail);
    setPassword(account.pass);
    setUser(sessionUser);
    setLoginError("");
    setTab(account.role === "CAREGIVER" ? "home" : account.role === "DOCTOR" ? "doc_dash" : "adm_dash");
    if (rememberMe) localStorage.setItem("fallguard_user", JSON.stringify(sessionUser));
  };

  const handleLogout = () => {
    setUser(null);
    localStorage.removeItem("fallguard_user");
  };

  const handleAcknowledge = async (id) => {
    await fetch(`${API_BASE}/api/alerts/${id}/acknowledge`, { method: "POST" });
    fetchAll();
  };

  const handleResetSafe = async () => {
    await fetch(`${API_BASE}/api/reset-status`, { method: "POST" });
    fetchAll();
  };

  const runModelSimulation = async (type) => {
    setSimulating(true);
    const acc = [];
    const gyro = [];
    for (let i = 0; i < 100; i++) {
      if (type === "FALL") {
        if (i < 35) {
          acc.push([0.05, 0.04, 1.0]);
          gyro.push([2, 3, 1]);
        } else if (i < 45) {
          acc.push([0.1, 0.1, 0.35]);
          gyro.push([45, 60, 30]);
        } else if (i < 53) {
          acc.push([3.55, 1.2, 2.4]);
          gyro.push([240, 190, 150]);
        } else {
          acc.push([0.98, 0.05, 0.04]);
          gyro.push([1, 1, 0]);
        }
      } else {
        const spike = i >= 40 && i <= 52 ? 1.75 : 1.02;
        acc.push([0.08, 0.06, spike]);
        gyro.push([15, 20, 10]);
      }
    }
    await fetch(`${API_BASE}/api/predict-window`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acc, gyro, battery: statusData.battery }),
    });
    await fetchAll();
    setSimulating(false);
  };

  const updateSensitivity = async (level) => {
    await fetch(`${API_BASE}/api/settings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sensitivity: level }),
    });
    fetchAll();
  };

  const triggerRetrain = () => {
    setRetraining(true);
    setSysLogs((prev) => [`[${new Date().toLocaleTimeString()}] INFO: Retraining SVM RBF classifier on updated SisFall windows...`, ...prev]);
    setTimeout(() => {
      setModelVersion("v1.3-SVM-RBF (Retrained • Recall 97.8%)");
      setSysLogs((prev) => [`[${new Date().toLocaleTimeString()}] SUCCESS: Model v1.3 deployed (FPR: 1.6%, Recall: 97.8%)`, ...prev]);
      setRetraining(false);
    }, 1500);
  };

  // ==================== 1. LOGIN SCREEN ====================
  if (!user) {
    return (
      <div className="min-h-screen bg-[#060b16] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden">
        {/* Subtle AI Background Glows */}
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="w-full max-w-md bg-slate-900/75 backdrop-blur-xl border border-slate-800/90 rounded-3xl p-8 shadow-2xl relative z-10">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black text-2xl shadow-lg shadow-emerald-500/20 mb-3">
              FG
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
              FallGuard AI
            </h1>
            <p className="text-xs text-slate-400 mt-1">Intelligent Fall Detection for Elderly Care</p>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Email / Username</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-sm focus:outline-none focus:border-cyan-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800 text-sm focus:outline-none focus:border-cyan-500"
                required
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="accent-emerald-500"
                />
                Remember me
              </label>
              <span className="text-emerald-400/80">SDG 3 • Edge AI v1.2</span>
            </div>

            {loginError && <p className="text-xs text-red-400 bg-red-950/40 p-2 rounded-lg">{loginError}</p>}

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-sm shadow-lg shadow-cyan-500/20 transition"
            >
              Sign In to Portal
            </button>
          </form>

          {/* Demo Logins Section */}
          <div className="mt-6 pt-5 border-t border-slate-800/80">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 text-center mb-3">
              Demo Logins (1-Click Presentation Access)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => quickDemoLogin("caregiver@demo.com")}
                className="py-2 px-2 rounded-xl bg-slate-950 hover:bg-emerald-950/50 border border-slate-800 hover:border-emerald-500/50 text-xs font-semibold text-emerald-400 transition"
              >
                Caregiver
              </button>
              <button
                type="button"
                onClick={() => quickDemoLogin("doctor@demo.com")}
                className="py-2 px-2 rounded-xl bg-slate-950 hover:bg-cyan-950/50 border border-slate-800 hover:border-cyan-500/50 text-xs font-semibold text-cyan-400 transition"
              >
                Doctor
              </button>
              <button
                type="button"
                onClick={() => quickDemoLogin("admin@demo.com")}
                className="py-2 px-2 rounded-xl bg-slate-950 hover:bg-purple-950/50 border border-slate-800 hover:border-purple-500/50 text-xs font-semibold text-purple-400 transition"
              >
                Admin
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== SHARED METRICS & HELPERS ====================
  const isFall = statusData.status === "FALL_DETECTED";
  const pendingAlert = alerts.find((a) => a.status === "PENDING");
  const currentActivity = isFall ? "Fall Impact Detected" : statusData.latest_smv > 1.25 ? "Walking" : "Resting";
  const riskScore = Math.min(94, 38 + alerts.length * 14);

  const filteredAlerts = alerts.filter((a) => {
    if (historyFilter === "ALL") return true;
    const diffDays = (Date.now() - new Date(a.timestamp).getTime()) / (1000 * 3600 * 24);
    return historyFilter === "TODAY" ? diffDays <= 1 : diffDays <= 7;
  });

  const navItems =
    user.role === "CAREGIVER"
      ? [
          ["home", "Caregiver Home"],
          ["history", "Alert History"],
          ["device", "Device Status"],
          ["settings", "Settings"],
        ]
      : user.role === "DOCTOR"
      ? [
          ["doc_dash", "Doctor Dashboard"],
          ["doc_analytics", "Patient Analytics"],
          ["doc_history", "Alert History"],
          ["settings", "Settings"],
        ]
      : [
          ["adm_dash", "Admin Dashboard"],
          ["adm_devices", "Device Management"],
          ["adm_model", "Model & Logs"],
          ["adm_users", "User Management"],
          ["settings", "Settings"],
        ];

  return (
    <div className="min-h-screen bg-[#060b16] text-slate-100 font-sans">
      {/* ==================== TOP NAVBAR ==================== */}
      <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-slate-900/80 backdrop-blur-xl px-4 md:px-8 py-3.5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black flex items-center justify-center">
            FG
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-bold text-lg text-emerald-400">FallGuard AI</span>
              <span className="flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping" />
                Live 50Hz
              </span>
            </div>
            <p className="text-[11px] text-slate-400">{user.patient}</p>
          </div>
        </div>

        <nav className="flex flex-wrap items-center gap-1.5">
          {navItems.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-xl text-xs md:text-sm font-medium transition ${
                tab === key
                  ? "bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold"
                  : "bg-slate-800/70 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-3">
          <div className="text-right hidden sm:block">
            <p className="text-xs font-semibold text-slate-200">{user.name}</p>
            <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
              {user.role}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-red-950/60 hover:text-red-300 border border-slate-700 text-xs font-semibold transition"
          >
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
        {/* ==================== A. CAREGIVER SCREENS ==================== */}
        {tab === "home" && (
          <>
            {/* Status Hero Card */}
            <div
              className={`rounded-3xl p-6 md:p-8 border-2 backdrop-blur-xl transition-all ${
                isFall
                  ? "bg-red-950/65 border-red-500 animate-pulse shadow-2xl shadow-red-500/20"
                  : "bg-emerald-950/25 border-emerald-500/50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] uppercase tracking-widest px-3 py-1 rounded-full bg-slate-950/80 text-slate-300 border border-slate-800">
                    Live Wearable Status • {currentActivity}
                  </span>
                  <h2 className="text-3xl md:text-4xl font-black mt-3">
                    {isFall ? "🚨 FALL DETECTED!" : "✅ Safe – Monitoring Active"}
                  </h2>
                  <p className="text-xs md:text-sm text-slate-300 mt-2">
                    Last updated: {new Date(statusData.last_seen).toLocaleTimeString()} • Peak SMV:{" "}
                    <strong className="text-white">{statusData.latest_smv}g</strong> • Battery:{" "}
                    <strong className="text-emerald-400">{statusData.battery}%</strong> ({statusData.signal})
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <a
                    href="tel:+919876543210"
                    className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:opacity-90 text-white font-bold text-sm shadow-lg"
                  >
                    📞 Call Elderly
                  </a>
                  {isFall && (
                    <button
                      onClick={() => (pendingAlert ? handleAcknowledge(pendingAlert.id) : handleResetSafe())}
                      className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm"
                    >
                      ✓ Acknowledge
                    </button>
                  )}
                  <button
                    onClick={() => setTab("history")}
                    className="px-4 py-2.5 rounded-xl bg-slate-900/90 hover:bg-slate-800 border border-slate-700 font-semibold text-sm"
                  >
                    View History
                  </button>
                </div>
              </div>
            </div>

            {/* Live Motion Chart + Recent Alerts Grid */}
            <div className="grid lg:grid-cols-5 gap-6">
              <div className="lg:col-span-3 bg-slate-900/70 backdrop-blur-xl border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h3 className="font-bold text-sm">Live Motion Waveform (SMV in g)</h3>
                    <p className="text-xs text-slate-400">Real-time 50Hz MPU6050 acceleration magnitude</p>
                  </div>
                  <span className="text-xs font-mono text-cyan-400">SMV: {statusData.latest_smv}g</span>
                </div>
                <div className="bg-slate-950/90 border border-slate-800/80 rounded-xl p-3">
                  <svg viewBox="0 0 500 130" className="w-full h-36">
                    <line x1="0" y1="100" x2="500" y2="100" stroke="#1e293b" strokeDasharray="4" />
                    <polyline
                      fill="none"
                      stroke={isFall ? "#ef4444" : "#10b981"}
                      strokeWidth="2.5"
                      points={statusData.waveform
                        .map((val, idx) => `${idx * 10},${120 - Math.min(val, 4.2) * 26}`)
                        .join(" ")}
                    />
                  </svg>
                </div>

                {/* AI Pipeline Simulator */}
                <div className="mt-4 pt-4 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-slate-400">End-to-End AI Test:</span>
                  <div className="flex gap-2">
                    <button
                      disabled={simulating}
                      onClick={() => runModelSimulation("NORMAL")}
                      className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 text-xs font-semibold"
                    >
                      Simulate Quick Sit (ADL)
                    </button>
                    <button
                      disabled={simulating}
                      onClick={() => runModelSimulation("FALL")}
                      className="px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold"
                    >
                      Simulate Hard Fall
                    </button>
                  </div>
                </div>
              </div>

              {/* Recent 4 Alerts */}
              <div className="lg:col-span-2 bg-slate-900/70 backdrop-blur-xl border border-slate-800 rounded-2xl p-5">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-bold text-sm">Recent Alerts</h3>
                  <button onClick={() => setTab("history")} className="text-xs text-cyan-400 hover:underline">
                    See all
                  </button>
                </div>
                <div className="space-y-2.5">
                  {alerts.slice(0, 4).map((a) => (
                    <div key={a.id} className="p-3 rounded-xl bg-slate-950/90 border border-slate-800/80 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold">
                          {a.severity} • {a.smv_peak}g
                        </p>
                        <p className="text-[11px] text-slate-400">{new Date(a.timestamp).toLocaleString()}</p>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                          a.status === "PENDING" ? "bg-red-500/20 text-red-400" : "bg-emerald-500/20 text-emerald-400"
                        }`}
                      >
                        {a.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        {tab === "history" && (
          <div className="bg-slate-900/70 backdrop-blur-xl border border-slate-800 rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
              <h2 className="text-xl font-bold">Fall Alert History</h2>
              <div className="flex gap-2">
                {[
                  ["TODAY", "Today"],
                  ["7DAYS", "Last 7 Days"],
                  ["ALL", "All"],
                ].map(([fKey, fLabel]) => (
                  <button
                    key={fKey}
                    onClick={() => setHistoryFilter(fKey)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold ${
                      historyFilter === fKey ? "bg-cyan-500 text-slate-950" : "bg-slate-800 text-slate-300"
                    }`}
                  >
                    {fLabel}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-3">
              {filteredAlerts.map((a) => (
                <div
                  key={a.id}
                  className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded ${
                          a.status === "PENDING" ? "bg-red-500/20 text-red-400" : "bg-emerald-500/20 text-emerald-400"
                        }`}
                      >
                        {a.status}
                      </span>
                      <span className="text-sm font-bold">{new Date(a.timestamp).toLocaleString()}</span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Peak Impact: <strong>{a.smv_peak}g</strong> • Tilt: <strong>{a.tilt_angle}°</strong> • Inactivity:{" "}
                      <strong>{a.inactivity_sec}s</strong> • AI Confidence:{" "}
                      <strong>{(a.confidence * 100).toFixed(1)}%</strong>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href="tel:+919876543210"
                      className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-xs font-bold"
                    >
                      📞 Call Now
                    </a>
                    {a.status === "PENDING" && (
                      <button
                        onClick={() => handleAcknowledge(a.id)}
                        className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold"
                      >
                        ✓ Acknowledge
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "device" && (
          <div className="grid md:grid-cols-4 gap-4">
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Wearable Battery</p>
              <p className="text-3xl font-black text-emerald-400 mt-1">{statusData.battery}%</p>
              <p className="text-xs text-slate-400 mt-2">~15.5 hrs remaining</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Last Seen</p>
              <p className="text-lg font-bold mt-1">{new Date(statusData.last_seen).toLocaleTimeString()}</p>
              <p className="text-xs text-emerald-400 mt-2">Heartbeat active</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Current Activity</p>
              <p className={`text-xl font-bold mt-1 ${isFall ? "text-red-400" : "text-cyan-400"}`}>{currentActivity}</p>
              <p className="text-xs text-slate-400 mt-2">{statusData.signal}</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
              <p className="text-xs text-slate-400">Buzzer & Alert Test</p>
              <button
                onClick={() => runModelSimulation("FALL")}
                className="mt-3 w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-bold text-xs"
              >
                🔔 Trigger Test Alarm
              </button>
            </div>
          </div>
        )}

        {/* ==================== B. DOCTOR / HEALTHCARE SCREENS ==================== */}
        {tab === "doc_dash" && (
          <div className="space-y-6">
            <div className="grid md:grid-cols-3 gap-4">
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Patient Overview</p>
                <h3 className="text-lg font-bold mt-1">Mrs. Lakshmi Devi (76F)</h3>
                <p className="text-xs text-slate-400 mt-1">History: Mild postural hypotension • Lives alone</p>
              </div>
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Calculated Fall Risk Score</p>
                <p className="text-3xl font-black text-amber-400 mt-1">{riskScore} / 100</p>
                <p className="text-xs text-slate-400 mt-1">Moderate-High Geriatric Risk Index</p>
              </div>
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Total Falls (Last 30 Days)</p>
                <p className="text-3xl font-black text-cyan-400 mt-1">{alerts.length}</p>
                <p className="text-xs text-emerald-400 mt-1">Avg caregiver response: 18 sec</p>
              </div>
            </div>

            {/* Severity Distribution */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <h3 className="font-bold text-sm mb-3">Fall Severity Distribution</h3>
              <div className="space-y-2.5 text-xs">
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Critical Impact (&gt;3.2g + &gt;80° Tilt)</span>
                    <span className="text-red-400 font-bold">60%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-red-500 w-[60%]" />
                  </div>
                </div>
                <div>
                  <div className="flex justify-between mb-1">
                    <span>Moderate Impact (2.6g – 3.2g)</span>
                    <span className="text-amber-400 font-bold">40%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-800 overflow-hidden">
                    <div className="h-full bg-amber-400 w-[40%]" />
                  </div>
                </div>
              </div>
            </div>

            {/* Recent High-Confidence Falls (Click for 2-sec Window Details) */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <h3 className="font-bold text-sm mb-3">Recent High-Confidence Falls (Click row to inspect 2s window features)</h3>
              <div className="space-y-2">
                {alerts.map((a) => (
                  <button
                    key={a.id}
                    onClick={() => setSelectedEvent(a)}
                    className="w-full text-left p-3.5 rounded-xl bg-slate-950/90 hover:bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2 transition"
                  >
                    <div>
                      <span className="text-xs font-bold text-cyan-400">Event #{a.id}</span> •{" "}
                      <span className="text-xs">{new Date(a.timestamp).toLocaleString()}</span>
                    </div>
                    <div className="text-xs text-slate-300">
                      SMV: <strong>{a.smv_peak}g</strong> • Tilt: <strong>{a.tilt_angle}°</strong> • Confidence:{" "}
                      <strong className="text-emerald-400">{(a.confidence * 100).toFixed(1)}%</strong>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === "doc_analytics" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">Clinical Gait & Fall Analytics</h2>
                <p className="text-xs text-slate-400">Comparison vs Previous Month: -25% nocturnal fall incidence</p>
              </div>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs"
              >
                📄 Export Clinical Report (PDF)
              </button>
            </div>

            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4">
                <h4 className="text-xs font-bold text-slate-300 mb-3">Weekly Fall Frequency Trend</h4>
                <svg viewBox="0 0 300 110" className="w-full h-32">
                  <polyline fill="none" stroke="#22d3ee" strokeWidth="3" points="20,30 90,55 160,40 230,75 280,85" />
                </svg>
                <div className="flex justify-between text-[10px] text-slate-500">
                  <span>Week 1</span>
                  <span>Week 2</span>
                  <span>Week 3</span>
                  <span>Current</span>
                </div>
              </div>

              <div className="bg-slate-950/90 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                <h4 className="font-bold text-slate-300">Time-of-Day Risk Distribution</h4>
                <p>🌅 Morning (06:00 – 12:00): <strong>45%</strong> (Highest – orthostatic transition)</p>
                <p>☀️ Afternoon (12:00 – 18:00): <strong>15%</strong></p>
                <p>🌙 Night (18:00 – 06:00): <strong>40%</strong> (Washroom mobility)</p>
              </div>
            </div>
          </div>
        )}

        {tab === "doc_history" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6">
            <h2 className="text-xl font-bold mb-1">Clinical Fall Log (Read-Only)</h2>
            <p className="text-xs text-slate-400 mb-4">Select any event to inspect extracted 2-second feature vector</p>
            <div className="space-y-2.5">
              {alerts.map((a) => (
                <div
                  key={a.id}
                  onClick={() => setSelectedEvent(a)}
                  className="cursor-pointer p-4 rounded-xl bg-slate-950 hover:border-cyan-500/60 border border-slate-800 flex justify-between items-center"
                >
                  <div>
                    <p className="text-sm font-bold">{new Date(a.timestamp).toLocaleString()}</p>
                    <p className="text-xs text-slate-400">
                      SMV: {a.smv_peak}g | Tilt: {a.tilt_angle}° | Confidence: {(a.confidence * 100).toFixed(1)}%
                    </p>
                  </div>
                  <span className="text-xs text-cyan-400 font-semibold">Inspect Window →</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== C. ADMIN / SYSTEM SCREENS ==================== */}
        {tab === "adm_dash" && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Devices Online / Offline</p>
              <p className="text-3xl font-black text-emerald-400 mt-1">2 / 1</p>
              <p className="text-xs text-slate-400 mt-1">3 Total ESP32 Wearables</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Total Alerts Logged</p>
              <p className="text-3xl font-black text-cyan-400 mt-1">{alerts.length}</p>
              <p className="text-xs text-slate-400 mt-1">End-to-end latency: 1.4s</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">AI Model Accuracy</p>
              <p className="text-2xl font-black text-purple-400 mt-1">97.4% Recall</p>
              <p className="text-xs text-slate-400 mt-1">False Positive Rate: 1.8%</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">System Uptime</p>
              <p className="text-3xl font-black text-emerald-400 mt-1">99.94%</p>
              <p className="text-xs text-slate-400 mt-1">Render FastAPI + SQLite</p>
            </div>
          </div>
        )}

        {tab === "adm_devices" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-3">
            <h2 className="text-xl font-bold mb-2">Wearable Fleet Management</h2>
            {devices.map((d) => (
              <div key={d.id} className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-sm">
                    {d.id} <span className="text-xs text-slate-400">({d.fw})</span>
                  </p>
                  <p className="text-xs text-slate-400">Assigned: {d.patient} • Battery: {d.battery}%</p>
                </div>
                <div className="flex items-center gap-2">
                  <span
                    className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                      d.status === "ONLINE" ? "bg-emerald-500/20 text-emerald-400" : "bg-red-500/20 text-red-400"
                    }`}
                  >
                    {d.status}
                  </span>
                  <button
                    onClick={() =>
                      setDevices((prev) =>
                        prev.map((item) => (item.id === d.id ? { ...item, status: "ONLINE" } : item))
                      )
                    }
                    className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
                  >
                    ↻ Force Restart
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}

        {tab === "adm_model" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">AI Model & Inference Logs</h2>
                <p className="text-xs text-cyan-400 mt-1">Active Classifier: {modelVersion}</p>
              </div>
              <button
                disabled={retraining}
                onClick={triggerRetrain}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs"
              >
                {retraining ? "Retraining SVM..." : "⚡ Retrain Classifier Model"}
              </button>
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 font-mono text-xs text-slate-300 space-y-1.5">
              {sysLogs.map((log, i) => (
                <p key={i}>{log}</p>
              ))}
            </div>
          </div>
        )}

        {tab === "adm_users" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-5">
            <h2 className="text-xl font-bold">User & Role Assignment</h2>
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
              </select>
              <button
                onClick={() => {
                  if (!newUserForm.name || !newUserForm.email) return;
                  setManagedUsers([...managedUsers, { id: Date.now(), ...newUserForm }]);
                  setNewUserForm({ name: "", email: "", role: "CAREGIVER", assigned: "Mrs. Lakshmi Devi" });
                }}
                className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
              >
                + Add User
              </button>
            </div>
            <div className="space-y-2">
              {managedUsers.map((u) => (
                <div key={u.id} className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 flex justify-between text-xs">
                  <span>
                    <strong>{u.name}</strong> ({u.email})
                  </span>
                  <span className="text-cyan-400">
                    {u.role} → {u.assigned}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ==================== SHARED SETTINGS SCREEN ==================== */}
        {tab === "settings" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-6">
            <div>
              <h2 className="text-xl font-bold">Profile & AI Sensitivity Settings</h2>
              <p className="text-xs text-slate-400 mt-1">
                Logged in as <strong>{user.name}</strong> ({user.email})
              </p>
            </div>

            <div>
              <h3 className="text-sm font-bold mb-2">Fall Detection Sensitivity (SVM Threshold)</h3>
              <div className="flex gap-2">
                {["LOW", "MEDIUM", "HIGH"].map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => updateSensitivity(lvl)}
                    className={`px-4 py-2 rounded-xl text-xs font-bold border ${
                      statusData.sensitivity === lvl
                        ? "bg-emerald-500 text-slate-950 border-emerald-400"
                        : "bg-slate-950 text-slate-300 border-slate-800"
                    }`}
                  >
                    {lvl}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold mb-2">Alert Notification Channels</h3>
              <div className="flex flex-wrap gap-4 text-xs">
                {["push", "sms", "whatsapp"].map((ch) => (
                  <label key={ch} className="flex items-center gap-2 cursor-pointer uppercase">
                    <input
                      type="checkbox"
                      checked={notifPrefs[ch]}
                      onChange={() => setNotifPrefs({ ...notifPrefs, [ch]: !notifPrefs[ch] })}
                      className="accent-cyan-500"
                    />
                    {ch}
                  </label>
                ))}
              </div>
            </div>

            <div>
              <h3 className="text-sm font-bold mb-2">Emergency Contacts</h3>
              <div className="space-y-2 mb-3">
                {contacts.map((c) => (
                  <div key={c.id} className="p-3 rounded-xl bg-slate-950 border border-slate-800 flex justify-between text-xs">
                    <span>
                      <strong>{c.name}</strong> • {c.phone}
                    </span>
                    <span className="text-emerald-400">{c.relation}</span>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <input
                  placeholder="Contact Name"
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
                  onClick={() => {
                    if (!newContact.name || !newContact.phone) return;
                    setContacts([...contacts, { id: Date.now(), ...newContact }]);
                    setNewContact({ name: "", phone: "", relation: "Emergency" });
                  }}
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
                >
                  + Add Contact
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ==================== DOCTOR 2-SECOND WINDOW EVENT MODAL ==================== */}
      {selectedEvent && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="max-w-lg w-full bg-slate-900 border border-slate-700 rounded-3xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-cyan-400">2-Second Feature Window (#{selectedEvent.id})</h3>
              <button onClick={() => setSelectedEvent(null)} className="text-slate-400 hover:text-white text-sm">
                ✕ Close
              </button>
            </div>
            <p className="text-xs text-slate-400">Timestamp: {new Date(selectedEvent.timestamp).toLocaleString()}</p>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-slate-400">Peak SMV (Impact)</p>
                <p className="text-lg font-bold text-red-400">{selectedEvent.smv_peak} g</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-slate-400">Orientation Tilt Change</p>
                <p className="text-lg font-bold text-amber-400">{selectedEvent.tilt_angle}°</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-slate-400">SVM Model Confidence</p>
                <p className="text-lg font-bold text-emerald-400">{(selectedEvent.confidence * 100).toFixed(1)}%</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <p className="text-slate-400">Post-Fall Inactivity</p>
                <p className="text-lg font-bold text-cyan-400">{selectedEvent.inactivity_sec} sec</p>
              </div>
            </div>
            <p className="text-xs text-slate-300 bg-slate-950 p-3 rounded-xl border border-slate-800">
              <strong>Trigger Summary:</strong> Free-fall dip followed by &gt;2.6g vertical-to-horizontal acceleration spike and sustained horizontal posture triggered the SVM RBF fall boundary.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}