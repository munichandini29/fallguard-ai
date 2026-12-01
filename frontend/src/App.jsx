import React, { useEffect, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "http://localhost:8000";

export default function App() {
  const [tab, setTab] = useState("home");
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

  const fetchAll = async () => {
    try {
      const [sRes, aRes] = await Promise.all([
        fetch(`${API_BASE}/api/status`),
        fetch(`${API_BASE}/api/alerts`),
      ]);
      if (sRes.ok) setStatusData(await sRes.json());
      if (aRes.ok) setAlerts(await aRes.json());
    } catch (err) {
      console.error("Backend unreachable:", err);
    }
  };

  useEffect(() => {
    fetchAll();
    const timer = setInterval(fetchAll, 2000);
    return () => clearInterval(timer);
  }, []);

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

  const exportCSV = () => {
    const headers = "ID,Timestamp,Severity,Confidence,Peak_SMV_g,Tilt_Deg,Inactivity_Sec,Status\n";
    const rows = alerts
      .map(
        (a) =>
          `${a.id},${a.timestamp},${a.severity},${a.confidence},${a.smv_peak},${a.tilt_angle},${a.inactivity_sec},${a.status}`
      )
      .join("\n");
    const blob = new Blob([headers + rows], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "FallGuard_Clinical_Report.csv";
    link.click();
  };

  const pendingAlert = alerts.find((a) => a.status === "PENDING");
  const isFall = statusData.status === "FALL_DETECTED";

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 font-sans">
      <header className="border-b border-slate-800 bg-slate-900/90 px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-emerald-400">
            FallGuard AI <span className="text-xs font-normal text-slate-400 ml-2">SDG 3 • Elderly Care</span>
          </h1>
          <p className="text-xs text-slate-400">Wearable Node: ESP32-MPU6050 (50 Hz Edge Stream)</p>
        </div>
        <nav className="flex flex-wrap gap-2">
          {[
            ["home", "Caregiver Home"],
            ["history", "Alert History"],
            ["device", "Device Status"],
            ["doctor", "Doctor / Admin AI"],
            ["settings", "Settings"],
          ].map(([key, label]) => (
            <button
              key={key}
              onClick={() => setTab(key)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                tab === key
                  ? "bg-emerald-500 text-slate-950"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="max-w-5xl mx-auto p-6 space-y-6">
        {tab === "home" && (
          <>
            <div
              className={`rounded-2xl p-8 border-2 transition-all ${
                isFall
                  ? "bg-red-950/70 border-red-500 animate-pulse"
                  : "bg-emerald-950/30 border-emerald-500/60"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-xs uppercase tracking-wider px-2.5 py-1 rounded-full bg-slate-900/80 text-slate-300">
                    Live Wearable Status
                  </span>
                  <h2 className="text-3xl md:text-4xl font-extrabold mt-3">
                    {isFall ? "🚨 FALL DETECTED!" : "✅ Safe – Monitoring Active"}
                  </h2>
                  <p className="text-sm text-slate-300 mt-2">
                    Last updated: {new Date(statusData.last_seen).toLocaleTimeString()} • Peak SMV:{" "}
                    <strong>{statusData.latest_smv}g</strong>
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <a
                    href="tel:+919876543210"
                    className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 font-semibold text-sm"
                  >
                    📞 Call Elderly
                  </a>
                  {isFall && (
                    <button
                      onClick={() =>
                        pendingAlert ? handleAcknowledge(pendingAlert.id) : handleResetSafe()
                      }
                      className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-sm"
                    >
                      ✓ Acknowledge Alert
                    </button>
                  )}
                  <button
                    onClick={() => setTab("history")}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 font-semibold text-sm"
                  >
                    View History
                  </button>
                </div>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h3 className="font-semibold text-slate-200">End-to-End AI Pipeline Simulator</h3>
                <p className="text-xs text-slate-400">
                  Sends a 100-sample (2-sec @ 50Hz) MPU6050 window to the SVM classifier on FastAPI
                </p>
              </div>
              <div className="flex gap-3">
                <button
                  disabled={simulating}
                  onClick={() => runModelSimulation("NORMAL")}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-emerald-500/30 text-sm font-medium"
                >
                  Simulate Quick Sit (ADL)
                </button>
                <button
                  disabled={simulating}
                  onClick={() => runModelSimulation("FALL")}
                  className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold"
                >
                  Simulate Hard Fall Event
                </button>
              </div>
            </div>
          </>
        )}

        {tab === "history" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-xl font-bold">Fall Alert History</h2>
              <button
                onClick={exportCSV}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold"
              >
                ⬇ Export Clinical CSV
              </button>
            </div>
            <div className="space-y-3">
              {alerts.map((a) => (
                <div
                  key={a.id}
                  className="p-4 rounded-xl bg-slate-950 border border-slate-800 flex flex-wrap items-center justify-between gap-4"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2 py-0.5 rounded ${
                          a.status === "PENDING"
                            ? "bg-red-500/20 text-red-400"
                            : "bg-emerald-500/20 text-emerald-400"
                        }`}
                      >
                        {a.status}
                      </span>
                      <span className="text-sm font-semibold">
                        {new Date(a.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-xs text-slate-400 mt-1">
                      Peak Impact: <strong>{a.smv_peak}g</strong> • Tilt Change:{" "}
                      <strong>{a.tilt_angle}°</strong> • Post-fall Inactivity:{" "}
                      <strong>{a.inactivity_sec}s</strong> • AI Confidence:{" "}
                      <strong>{(a.confidence * 100).toFixed(1)}%</strong>
                    </p>
                  </div>
                  {a.status === "PENDING" && (
                    <button
                      onClick={() => handleAcknowledge(a.id)}
                      className="px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-xs font-bold"
                    >
                      Acknowledge
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "device" && (
          <div className="grid md:grid-cols-3 gap-4">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
              <p className="text-xs text-slate-400">Wearable Battery</p>
              <p className="text-3xl font-bold text-emerald-400 mt-1">{statusData.battery}%</p>
              <p className="text-xs text-slate-400 mt-2">~15.5 hours remaining</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
              <p className="text-xs text-slate-400">Connectivity & Sampling</p>
              <p className="text-xl font-bold mt-1">{statusData.signal}</p>
              <p className="text-xs text-slate-400 mt-2">MPU6050 @ 50 Hz • Wi-Fi Active</p>
            </div>
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 flex flex-col justify-between">
              <div>
                <p className="text-xs text-slate-400">Hardware Diagnostics</p>
                <p className="text-sm text-slate-300 mt-1">Verify buzzer & caregiver alert path</p>
              </div>
              <button
                onClick={() => runModelSimulation("FALL")}
                className="mt-4 w-full py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-sm"
              >
                🔔 Trigger Test Alarm
              </button>
            </div>
          </div>
        )}

        {tab === "doctor" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-xl font-bold">Real-Time Acceleration Magnitude (SMV)</h2>
                <p className="text-xs text-slate-400">
                  SVM RBF Classifier • Target Recall ≥ 95% • Latest Fall Probability:{" "}
                  <strong className="text-emerald-400">
                    {(statusData.latest_confidence * 100).toFixed(1)}%
                  </strong>
                </p>
              </div>
              <button
                onClick={exportCSV}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-semibold"
              >
                Export Patient Fall Log (CSV)
              </button>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-xl p-4">
              <svg viewBox="0 0 500 140" className="w-full h-40">
                <line x1="0" y1="110" x2="500" y2="110" stroke="#334155" strokeDasharray="4" />
                <polyline
                  fill="none"
                  stroke={isFall ? "#ef4444" : "#10b981"}
                  strokeWidth="2.5"
                  points={statusData.waveform
                    .map((val, idx) => `${idx * 10},${130 - Math.min(val, 4.2) * 28}`)
                    .join(" ")}
                />
              </svg>
              <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                <span>t - 1.0s</span>
                <span>Baseline: 1.0g | Fall Impact Threshold: &gt;2.6g</span>
                <span>Now</span>
              </div>
            </div>
          </div>
        )}

        {tab === "settings" && (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-5">
            <div>
              <h2 className="text-xl font-bold">Detection Sensitivity (AI Threshold)</h2>
              <p className="text-xs text-slate-400 mt-1">
                Adjusts SVM probability cutoff to balance false positives vs recall
              </p>
              <div className="flex gap-3 mt-3">
                {["LOW", "MEDIUM", "HIGH"].map((lvl) => (
                  <button
                    key={lvl}
                    onClick={() => updateSensitivity(lvl)}
                    className={`px-4 py-2 rounded-xl text-sm font-semibold border ${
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

            <div className="border-t border-slate-800 pt-4">
              <h3 className="font-semibold text-sm">Emergency Escalation Contacts</h3>
              <ul className="text-xs text-slate-400 mt-2 space-y-1">
                <li>• Primary Caregiver: +91 98765 43210 (Push + Simulated WhatsApp/SMS)</li>
                <li>• Geriatric Physician: Dr. R. Sharma (+91 91234 56789)</li>
              </ul>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}