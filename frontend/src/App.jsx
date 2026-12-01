import React, { useEffect, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

const DEMO_USERS = {
  "caregiver@demo.com": {
    pass: "care123",
    role: "CAREGIVER",
    name: "Ananya Rao",
    patient: "Mrs. Lakshmi Devi (76 yrs)",
  },
  "doctor@demo.com": {
    pass: "doc123",
    role: "DOCTOR",
    name: "Dr. R. Sharma",
    patient: "Mrs. Lakshmi Devi (ID: #EL-104)",
  },
  "admin@demo.com": {
    pass: "admin123",
    role: "ADMIN",
    name: "Muni Chandini",
    patient: "All Fleet Nodes",
  },
};

export default function App() {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem("fallguard_user");
      return saved ? JSON.parse(saved) : null;
    } catch {
      localStorage.removeItem("fallguard_user");
      return null;
    }
  });
  const [email, setEmail] = useState("caregiver@demo.com");
  const [password, setPassword] = useState("care123");
  const [rememberMe, setRememberMe] = useState(true);
  const [loginError, setLoginError] = useState("");

  const [tab, setTab] = useState("home");
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [showTechDrawer, setShowTechDrawer] = useState(true);

  // Backend Connection & Error States
  const [backendStatus, setBackendStatus] = useState("CONNECTING"); // CONNECTING | ONLINE | ERROR
  const [actionError, setActionError] = useState("");
  const [simulating, setSimulating] = useState(false);

  const [statusData, setStatusData] = useState({
    status: "SAFE",
    battery: 88,
    signal: "Strong (-54 dBm)",
    last_seen: new Date().toISOString(),
    sensitivity: "MEDIUM",
    latest_smv: 1.01,
    latest_confidence: 0.04,
    model_version: "v1.2-SVM-RBF (SisFall-50Hz)",
    waveform: Array(50).fill(1.0),
  });
  const [alerts, setAlerts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [newContact, setNewContact] = useState({ name: "", phone: "", relation: "Emergency" });
  const [historyFilter, setHistoryFilter] = useState("ALL");
  const [notifPrefs, setNotifPrefs] = useState({ push: true, sms: true, whatsapp: true });

  // Admin States
  const [devices, setDevices] = useState([
    { id: "ESP32-NODE-01", patient: "Mrs. Lakshmi Devi", fw: "v2.4.1-50Hz", status: "ONLINE", battery: 88 },
    { id: "ESP32-NODE-02", patient: "Mr. Venkat Rao", fw: "v2.4.1-50Hz", status: "ONLINE", battery: 74 },
    { id: "ESP32-NODE-03", patient: "Mrs. Padma Kumari", fw: "v2.3.9-50Hz", status: "OFFLINE", battery: 19 },
  ]);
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
      const [sRes, aRes, cRes] = await Promise.all([
        fetch(`${API_BASE}/api/status`),
        fetch(`${API_BASE}/api/alerts`),
        fetch(`${API_BASE}/api/contacts`),
      ]);
      if (!sRes.ok || !aRes.ok) throw new Error("Server waking up");
      setStatusData(await sRes.json());
      setAlerts(await aRes.json());
      if (cRes.ok) setContacts(await cRes.json());
      setBackendStatus("ONLINE");
    } catch {
      setBackendStatus((prev) => (prev === "ONLINE" ? "ERROR" : "CONNECTING"));
    }
  };

  useEffect(() => {
    if (!user) return;
    fetchAll();
    const timer = setInterval(fetchAll, 2500);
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
    setActionError("");
    try {
      const res = await fetch(`${API_BASE}/api/alerts/${id}/acknowledge`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to acknowledge alert");
      await fetchAll();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleResetSafe = async () => {
    setActionError("");
    try {
      const res = await fetch(`${API_BASE}/api/reset-status`, { method: "POST" });
      if (!res.ok) throw new Error("Failed to reset status");
      await fetchAll();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const runModelSimulation = async (type) => {
    setSimulating(true);
    setActionError("");
    try {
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
      const res = await fetch(`${API_BASE}/api/predict-window`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acc, gyro, battery: statusData.battery }),
      });
      if (!res.ok) throw new Error("AI inference request failed. Please retry.");
      await fetchAll();
    } catch (err) {
      setActionError(err.message || "Network error during simulation");
    } finally {
      setSimulating(false);
    }
  };

  const updateSensitivity = async (level) => {
    setActionError("");
    try {
      const res = await fetch(`${API_BASE}/api/settings`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sensitivity: level }),
      });
      if (!res.ok) throw new Error("Failed to update sensitivity");
      await fetchAll();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const handleAddContact = async () => {
    if (!newContact.name || !newContact.phone) return;
    setActionError("");
    try {
      const res = await fetch(`${API_BASE}/api/contacts`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newContact),
      });
      if (!res.ok) throw new Error("Could not save contact");
      setNewContact({ name: "", phone: "", relation: "Emergency" });
      await fetchAll();
    } catch (err) {
      setActionError(err.message);
    }
  };

  const triggerRetrain = async () => {
    setRetraining(true);
    setSysLogs((prev) => [`[${new Date().toLocaleTimeString()}] INFO: Retraining SVM RBF classifier on SisFall windows...`, ...prev]);
    try {
      const res = await fetch(`${API_BASE}/api/retrain`, { method: "POST" });
      if (!res.ok) throw new Error("Retrain failed");
      const data = await res.json();
      setSysLogs((prev) => [`[${new Date().toLocaleTimeString()}] SUCCESS: Deployed ${data.model_version}`, ...prev]);
      await fetchAll();
    } catch (err) {
      setSysLogs((prev) => [`[${new Date().toLocaleTimeString()}] ERROR: ${err.message}`, ...prev]);
    } finally {
      setRetraining(false);
    }
  };

  // ==================== LOGIN SCREEN ====================
  if (!user) {
    return (
      <div className="min-h-screen bg-[#060b16] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden">
        <div className="absolute -top-32 -left-32 w-96 h-96 bg-emerald-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-32 -right-32 w-96 h-96 bg-cyan-500/15 rounded-full blur-3xl pointer-events-none" />

        <div className="w-full max-w-md bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-3xl p-8 shadow-2xl relative z-10">
          <div className="text-center mb-6">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black text-2xl mb-3">
              FG
            </div>
            <h1 className="text-2xl font-extrabold bg-gradient-to-r from-emerald-400 to-cyan-400 bg-clip-text text-transparent">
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
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-cyan-500"
                required
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-sm focus:outline-none focus:border-cyan-500"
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
              <span className="text-emerald-400/80">SDG 3 • Capstone Demo</span>
            </div>

            {loginError && <p className="text-xs text-red-400 bg-red-950/40 p-2 rounded-lg">{loginError}</p>}

            <button
              type="submit"
              className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-slate-950 font-bold text-sm transition"
            >
              Sign In to Portal
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-slate-800">
            <p className="text-[11px] uppercase tracking-wider text-slate-400 text-center mb-3">
              Demo Logins (1-Click Presentation Access)
            </p>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => quickDemoLogin("caregiver@demo.com")}
                className="py-2.5 rounded-xl bg-slate-950 hover:bg-emerald-950/50 border border-slate-800 hover:border-emerald-500/50 text-xs font-semibold text-emerald-400 transition"
              >
                Caregiver
              </button>
              <button
                type="button"
                onClick={() => quickDemoLogin("doctor@demo.com")}
                className="py-2.5 rounded-xl bg-slate-950 hover:bg-cyan-950/50 border border-slate-800 hover:border-cyan-500/50 text-xs font-semibold text-cyan-400 transition"
              >
                Doctor
              </button>
              <button
                type="button"
                onClick={() => quickDemoLogin("admin@demo.com")}
                className="py-2.5 rounded-xl bg-slate-950 hover:bg-purple-950/50 border border-slate-800 hover:border-purple-500/50 text-xs font-semibold text-purple-400 transition"
              >
                Admin
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isFall = statusData.status === "FALL_DETECTED";
  const pendingAlert = alerts.find((a) => a.status === "PENDING");
  const currentActivity = isFall ? "Fall Impact Detected" : statusData.latest_smv > 1.25 ? "Walking" : "Resting";
  const riskScore = Math.min(94, 38 + alerts.length * 14);
  const primaryPhone = contacts[0]?.phone || "+91 98765 43210";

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
      {/* ==================== TOP NAVBAR (Mobile Scrollable) ==================== */}
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-900/90 backdrop-blur-xl px-4 md:px-8 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 font-black flex items-center justify-center">
              FG
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-bold text-base md:text-lg text-emerald-400">FallGuard AI</span>
                <span
                  className={`text-[10px] px-2 py-0.5 rounded-full border ${
                    backendStatus === "ONLINE"
                      ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/30"
                      : "bg-amber-500/10 text-amber-300 border-amber-500/30"
                  }`}
                >
                  {backendStatus === "ONLINE" ? "● Live" : "○ Waking Server..."}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 hidden sm:block">{user.patient}</p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="text-right hidden sm:block">
              <p className="text-xs font-semibold text-slate-200">{user.name}</p>
              <span className="text-[10px] uppercase px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                {user.role}
              </span>
            </div>
            <button
              onClick={handleLogout}
              className="px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-red-950/60 hover:text-red-300 border border-slate-700 text-xs font-semibold"
            >
              Logout
            </button>
          </div>
        </div>

        {/* Scrollable Nav Pills */}
        <nav className="max-w-6xl mx-auto mt-2.5 flex gap-2 overflow-x-auto pb-1">
          {navItems.map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3.5 py-1.5 rounded-xl text-xs md:text-sm font-medium whitespace-nowrap transition ${
                tab === key
                  ? "bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold"
                  : "bg-slate-800/80 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-6 space-y-5">
        {/* Render Cold-Start / Error Banner */}
        {backendStatus !== "ONLINE" && (
          <div className="rounded-2xl bg-amber-950/50 border border-amber-500/40 px-4 py-3 flex items-center justify-between gap-3 text-xs text-amber-200">
            <span>
              ⏳ Connecting to Render cloud backend ({API_BASE})... Free instances take ~25 seconds to wake up on first load.
            </span>
            <button onClick={fetchAll} className="px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold shrink-0">
              Retry Now
            </button>
          </div>
        )}

        {actionError && (
          <div className="rounded-2xl bg-red-950/60 border border-red-500/50 px-4 py-3 flex items-center justify-between text-xs text-red-200">
            <span>⚠️ {actionError}</span>
            <button onClick={() => setActionError("")} className="font-bold">
              ✕
            </button>
          </div>
        )}

        {/* ==================== CAREGIVER HOME (Clean Primary View + Collapsible Demo Drawer) ==================== */}
        {tab === "home" && (
          <>
            <div
              className={`rounded-3xl p-6 md:p-8 border-2 transition-all ${
                isFall
                  ? "bg-red-950/65 border-red-500 animate-pulse shadow-2xl shadow-red-500/20"
                  : "bg-emerald-950/25 border-emerald-500/50"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] uppercase tracking-widest px-3 py-1 rounded-full bg-slate-950/80 text-slate-300 border border-slate-800">
                    {currentActivity} • Battery {statusData.battery}%
                  </span>
                  <h2 className="text-3xl md:text-4xl font-black mt-3">
                    {isFall ? "🚨 FALL DETECTED!" : "✅ Safe – Monitoring Active"}
                  </h2>
                  <p className="text-xs md:text-sm text-slate-300 mt-2">
                    Last checked: {new Date(statusData.last_seen).toLocaleTimeString()} • Signal: {statusData.signal}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={`tel:${primaryPhone.replace(/\s+/g, "")}`}
                    className="px-5 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 text-white font-bold text-sm shadow-lg"
                  >
                    📞 Call Elderly ({primaryPhone})
                  </a>
                  {isFall && (
                    <button
                      onClick={() => (pendingAlert ? handleAcknowledge(pendingAlert.id) : handleResetSafe())}
                      className="px-5 py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold text-sm"
                    >
                      ✓ Acknowledge Alert
                    </button>
                  )}
                  <button
                    onClick={() => setTab("history")}
                    className="px-4 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 font-semibold text-sm"
                  >
                    View History
                  </button>
                </div>
              </div>
            </div>

            {/* Recent Alerts Card */}
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-bold text-sm">Recent Fall Alerts</h3>
                <button onClick={() => setTab("history")} className="text-xs text-cyan-400 hover:underline">
                  Full History →
                </button>
              </div>
              {alerts.length === 0 ? (
                <p className="text-xs text-slate-400 py-4 text-center">
                  No alerts loaded yet. Use the Demo & Technical panel below to simulate a fall event.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-3">
                  {alerts.slice(0, 4).map((a) => (
                    <div
                      key={a.id}
                      className="p-3.5 rounded-xl bg-slate-950/90 border border-slate-800 flex items-center justify-between"
                    >
                      <div>
                        <p className="text-xs font-bold">
                          {a.severity} Impact ({a.smv_peak}g)
                        </p>
                        <p className="text-[11px] text-slate-400">{new Date(a.timestamp).toLocaleString()}</p>
                      </div>
                      <span
                        className={`text-[10px] font-bold px-2.5 py-1 rounded-full ${
                          a.status === "PENDING" ? "bg-red-500/20 text-red-400" : "bg-emerald-500/20 text-emerald-400"
                        }`}
                      >
                        {a.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Collapsible Demo & Technical Telemetry Section */}
            <div className="bg-slate-900/50 border border-slate-800/80 rounded-2xl p-4">
              <button
                onClick={() => setShowTechDrawer(!showTechDrawer)}
                className="w-full flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-400"
              >
                <span>⚙️ Demo Simulator & Edge Telemetry (50Hz MPU6050)</span>
                <span>{showTechDrawer ? "Hide ▲" : "Show ▼"}</span>
              </button>

              {showTechDrawer && (
                <div className="mt-4 pt-4 border-t border-slate-800 grid lg:grid-cols-5 gap-4 items-center">
                  <div className="lg:col-span-3 bg-slate-950 border border-slate-800 rounded-xl p-3">
                    <div className="flex justify-between text-[11px] text-slate-400 mb-1">
                      <span>Acceleration Magnitude (SMV)</span>
                      <span className="text-cyan-400 font-mono">Peak: {statusData.latest_smv}g</span>
                    </div>
                    <svg viewBox="0 0 500 100" className="w-full h-24">
                      <line x1="0" y1="80" x2="500" y2="80" stroke="#1e293b" strokeDasharray="4" />
                      <polyline
                        fill="none"
                        stroke={isFall ? "#ef4444" : "#10b981"}
                        strokeWidth="2.5"
                        points={statusData.waveform
                          .map((val, idx) => `${idx * 10},${92 - Math.min(val, 4.2) * 20}`)
                          .join(" ")}
                      />
                    </svg>
                  </div>

                  <div className="lg:col-span-2 flex flex-col gap-2.5">
                    <p className="text-xs text-slate-400">
                      Send a 100-sample (2-sec @ 50Hz) motion window to the FastAPI SVM classifier:
                    </p>
                    <button
                      disabled={simulating}
                      onClick={() => runModelSimulation("NORMAL")}
                      className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-emerald-400 text-xs font-bold"
                    >
                      {simulating ? "Processing..." : "Simulate Quick Sit (Non-Fall ADL)"}
                    </button>
                    <button
                      disabled={simulating}
                      onClick={() => runModelSimulation("FALL")}
                      className="w-full py-2.5 rounded-xl bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white text-xs font-bold"
                    >
                      {simulating ? "Running SVM Model..." : "🚨 Simulate Hard Fall Event"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {/* ==================== ALERT HISTORY ==================== */}
        {tab === "history" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6">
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
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-4"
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
                      Peak Impact: <strong>{a.smv_peak}g</strong> • Tilt: <strong>{a.tilt_angle}°</strong> • AI Confidence:{" "}
                      <strong>{(a.confidence * 100).toFixed(1)}%</strong>
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <a
                      href={`tel:${primaryPhone.replace(/\s+/g, "")}`}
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

        {/* ==================== DEVICE STATUS ==================== */}
        {tab === "device" && (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Wearable Battery</p>
              <p className="text-3xl font-black text-emerald-400 mt-1">{statusData.battery}%</p>
              <p className="text-xs text-slate-400 mt-2">~15.5 hrs remaining</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Last Seen</p>
              <p className="text-lg font-bold mt-1">{new Date(statusData.last_seen).toLocaleTimeString()}</p>
              <p className="text-xs text-emerald-400 mt-2">50Hz stream active</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <p className="text-xs text-slate-400">Current Activity</p>
              <p className={`text-xl font-bold mt-1 ${isFall ? "text-red-400" : "text-cyan-400"}`}>{currentActivity}</p>
              <p className="text-xs text-slate-400 mt-2">{statusData.signal}</p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5 flex flex-col justify-between">
              <p className="text-xs text-slate-400">Buzzer & Alert Test</p>
              <button
                disabled={simulating}
                onClick={() => runModelSimulation("FALL")}
                className="mt-3 w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-bold text-xs"
              >
                🔔 Trigger Test Alarm
              </button>
            </div>
          </div>
        )}

        {/* ==================== DOCTOR PORTAL ==================== */}
        {tab === "doc_dash" && (
          <div className="space-y-6">
            <div className="grid md:grid-cols-3 gap-4">
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Patient Overview</p>
                <h3 className="text-lg font-bold mt-1">Mrs. Lakshmi Devi (76F)</h3>
                <p className="text-xs text-slate-400 mt-1">Postural hypotension • Lives independently</p>
              </div>
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Calculated Fall Risk Score</p>
                <p className="text-3xl font-black text-amber-400 mt-1">{riskScore} / 100</p>
                <p className="text-xs text-slate-400 mt-1">Moderate-High Geriatric Risk Index</p>
              </div>
              <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
                <p className="text-xs text-slate-400">Total Falls (30 Days)</p>
                <p className="text-3xl font-black text-cyan-400 mt-1">{alerts.length}</p>
                <p className="text-xs text-emerald-400 mt-1">Avg caregiver response: 18 sec</p>
              </div>
            </div>

            <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-5">
              <h3 className="font-bold text-sm mb-3">Recent High-Confidence Falls (Click row to inspect 2s window features)</h3>
              <div className="space-y-2">
                {alerts.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedEvent(a)}
                    className="w-full text-left p-3.5 rounded-xl bg-slate-950 hover:bg-slate-900 border border-slate-800 flex flex-wrap items-center justify-between gap-2 transition"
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
                <p className="text-xs text-slate-400">Month-over-month comparison: -25% nocturnal fall incidence</p>
              </div>
              <button
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs"
              >
                📄 Print / Save PDF Report
              </button>
            </div>
            <div className="grid md:grid-cols-2 gap-6">
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
                <h4 className="text-xs font-bold text-slate-300 mb-3">Weekly Fall Frequency Trend</h4>
                <svg viewBox="0 0 300 110" className="w-full h-32">
                  <polyline fill="none" stroke="#22d3ee" strokeWidth="3" points="20,30 90,55 160,40 230,75 280,85" />
                </svg>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2.5 text-xs">
                <h4 className="font-bold text-slate-300">Time-of-Day Risk Breakdown</h4>
                <p>🌅 Morning (06:00 – 12:00): <strong>45%</strong> (Orthostatic transition)</p>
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
                <button
                  key={a.id}
                  type="button"
                  onClick={() => setSelectedEvent(a)}
                  className="w-full text-left p-4 rounded-xl bg-slate-950 hover:border-cyan-500/60 border border-slate-800 flex justify-between items-center"
                >
                  <div>
                    <p className="text-sm font-bold">{new Date(a.timestamp).toLocaleString()}</p>
                    <p className="text-xs text-slate-400">
                      SMV: {a.smv_peak}g | Tilt: {a.tilt_angle}° | Confidence: {(a.confidence * 100).toFixed(1)}%
                    </p>
                  </div>
                  <span className="text-xs text-cyan-400 font-semibold">Inspect Window →</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* ==================== ADMIN PORTAL ==================== */}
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
              <p className="text-xs text-slate-400">Backend Status</p>
              <p className="text-3xl font-black text-emerald-400 mt-1">{backendStatus}</p>
              <p className="text-xs text-slate-400 mt-1">Render FastAPI + SQLite</p>
            </div>
          </div>
        )}

        {tab === "adm_devices" && (
          <div className="bg-slate-900/70 border border-slate-800 rounded-2xl p-6 space-y-3">
            <div className="flex items-center justify-between mb-2">
              <h2 className="text-xl font-bold">Wearable Fleet Management</h2>
              <span className="text-[11px] px-2.5 py-1 rounded bg-slate-800 text-slate-400">Fleet Simulation View</span>
            </div>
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
                <p className="text-xs text-cyan-400 mt-1">Active Classifier: {statusData.model_version}</p>
              </div>
              <button
                disabled={retraining}
                onClick={triggerRetrain}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 text-slate-950 font-bold text-xs"
              >
                {retraining ? "Retraining on Server..." : "⚡ Retrain SVM Model"}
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
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">User & Role Assignment</h2>
              <span className="text-[11px] px-2.5 py-1 rounded bg-slate-800 text-slate-400">Demo Session State</span>
            </div>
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
              <h3 className="text-sm font-bold mb-2">Fall Detection Sensitivity (Saved to Backend)</h3>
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
              <h3 className="text-sm font-bold mb-2">Emergency Contacts (Saved to SQLite)</h3>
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
                  onClick={handleAddContact}
                  className="px-4 py-2 rounded-xl bg-cyan-500 text-slate-950 font-bold text-xs"
                >
                  + Save Contact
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