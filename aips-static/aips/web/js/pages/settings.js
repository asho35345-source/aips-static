import { THEMES, FIREWALL_FORMATS, DEFAULT_SETTINGS } from "../config.js";
import { card, esc, $, $$, select, radioGroup, wireRadios, toast, download, pill, table, pct } from "../util.js";
import { readLog, clearLog } from "../log.js";
import * as db from "../store.js";

export default async function settingsPage(root, ctx) {
  const { t, data } = ctx, s = { ...ctx.settings }, mt = data.metrics;
  const sw = (id, label, on) => `<label class="switch"><input type="checkbox" id="${id}" ${on ? "checked" : ""}> ${label}</label>`;
  root.innerHTML = `${card(t("settings.appearance"), `<div class="field"><span>${t("label.language")}</span></div>${radioGroup("language", [["en", "English"], ["ar", "العربية"]], s.language)}
      <div class="row">${select("theme", THEMES, s.theme, t("label.theme"))}</div>${sw("reduce_motion", t("label.reduce_motion"), s.reduce_motion)}`)}
    ${card(t("settings.policy"), `<div class="field"><span>IPS mode</span></div>${radioGroup("prevention_mode", [["Active Prevention", "🛡️ Active Prevention"], ["Passive Monitoring", "👁️ Passive Monitoring"]], s.prevention_mode)}
      <div class="field"><span>Auto-block policy</span></div>${radioGroup("auto_block_severity", [["All Attacks", "All attacks"], ["High & Critical", "High & Critical"], ["Critical Only", "Critical only"]], s.auto_block_severity)}
      <label class="field"><span>${t("label.threshold")}: <b id="thv">${s.confidence_threshold}</b></span><input type="range" id="confidence_threshold" min="0" max="1" step="0.05" value="${s.confidence_threshold}"></label>
      <div class="row">${select("firewall_format", Object.entries(FIREWALL_FORMATS), s.firewall_format, "Default firewall rule format")}</div>${sw("auto_quarantine_enabled", "Auto-quarantine blocked IPs", s.auto_quarantine_enabled)}`)}
    ${card(t("settings.network"), `${sw("require_internet", "Require an internet connection (show a “no internet” screen while offline)", s.require_internet)}`)}
    ${card(t("settings.monitor"), `<p class="muted small">Desktop app only (Windows / Linux / macOS). Browsers and phones cannot see the device's connections.</p>${sw("monitor_autostart", "Start watching this device automatically", s.monitor_autostart)}${sw("enforce_blocks", "Block attackers in the OS firewall (needs administrator rights)", s.enforce_blocks)}
      <div class="row">${select("monitor_interval_sec", [2, 3, 5, 10].map((n) => [n, `${n} s`]), s.monitor_interval_sec, "Check interval")}${select("block_minutes", [15, 60, 240, 1440].map((n) => [n, n >= 60 ? `${n / 60} h` : `${n} min`]), s.block_minutes, "Auto-unblock after")}</div>`)}
    ${card("Reports & logging", `${sw("pdf_reports_enabled", "Enable PDF reports", s.pdf_reports_enabled)}${sw("excel_export_enabled", "Enable Excel export", s.excel_export_enabled)}${sw("logging_enabled", "Write on-device application log", s.logging_enabled)}
      <details class="exp"><summary>📜 View log (last 200 lines)</summary><div><div class="console" id="log">${readLog().map(esc).join("<br>") || "Log is empty."}</div><button class="btn sm ghost" id="clog" style="margin-top:8px">Clear log</button></div></details>`)}
    <div class="row"><button class="btn" id="save">💾 ${t("btn.save")}</button><button class="btn ghost" id="reset">↺ ${t("btn.reset")}</button></div>
    ${card("🧠 Detection model", `<p>Active model: <b>${esc(mt.best_model)}</b> ${pill("RUNS IN BROWSER", "green")}</p><p class="muted small">The model is exported to <code>data/model.json</code> and executed locally — nothing is uploaded. Trained ${esc(mt.trained_at)} · accuracy ${pct(mt.models[mt.best_model].accuracy)} · F1 ${pct(mt.models[mt.best_model].f1)}.</p>`)}
    ${card(t("settings.data"), `<p class="muted small">Incidents, alerts and IPS actions live in this browser/app (${db.isPersistent() ? pill("IndexedDB · persistent", "green") : pill("memory only · will be lost on close", "amber")}).</p>
      <div class="row"><button class="btn ghost" id="bk">⬇ Export backup (.json)</button><label class="btn ghost">⬆ Import backup<input type="file" id="rs" accept=".json,application/json" hidden></label><button class="btn ghost" id="demo">🎲 ${t("btn.demo")}</button><button class="btn danger" id="wipe">🗑 Delete all data</button></div>`)}`;

  wireRadios(root, (n, v) => { s[n] = v; });
  $$("select", root).forEach((el) => el.addEventListener("input", () => (s[el.id] = isNaN(el.value) ? el.value : +el.value)));
  $$("input[type=checkbox]", root).forEach((el) => el.addEventListener("change", () => (s[el.id] = el.checked)));
  $("#confidence_threshold", root).addEventListener("input", (e) => { s.confidence_threshold = +e.target.value; $("#thv", root).textContent = e.target.value; });
  $("#save", root).onclick = () => { ctx.applySettings(s); toast(t("settings.saved"), "✅"); ctx.rerender(); };
  $("#reset", root).onclick = () => { ctx.applySettings({ ...DEFAULT_SETTINGS }); toast("Defaults restored", "↺"); ctx.rerender(); };
  $("#clog", root).onclick = () => { clearLog(); $("#log", root).textContent = "Log is empty."; };
  $("#bk", root).onclick = async () => download(`aips-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ app: "aips", version: 1, data: await db.dump() }), "application/json");
  $("#rs", root).onchange = async (e) => { try { const j = JSON.parse(await e.target.files[0].text()); if (j.app !== "aips") throw 0; await db.restore(j.data); toast("Backup restored", "✅"); } catch { toast("Not a valid AIPS backup file", "⚠️"); } };
  $("#demo", root).onclick = async (e) => { e.target.disabled = true; await ctx.seed(); toast("Demo data generated", "🎲"); e.target.disabled = false; };
  $("#wipe", root).onclick = async () => { if (confirm("Delete ALL incidents, alerts and IPS actions on this device?")) { await db.wipe(); toast("All data deleted", "🗑"); } };
}
