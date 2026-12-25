// Background device monitor: polls the desktop agent for the real connection table, runs the detectors,
// records detections/alerts and (optionally) blocks hostile hosts in the OS firewall. Keeps running while you browse the app.
import { Tracker, isPublicIp } from "./monitor-core.js";
import { analyzeRecord, riskScore, model } from "./engine.js";
import { CATEGORY_INFO } from "./config.js";
import { history, alerts, prevention, shouldPrevent, firewallRule } from "./services.js";
import { enforceBlock, enforceUnblock } from "./enforce.js";
import { hasMonitor } from "./platform.js";
import { fmtTime, toast } from "./util.js";
import { log } from "./log.js";

const S = { running: false, busy: false, tracker: null, timer: null, summary: null, groups: [], feed: [], info: null, error: "", ticks: 0, startedAt: 0, lastSweep: 0, active: [] };
const subs = new Set(); const emit = () => subs.forEach((f) => f(S));
let getSettings = () => ({});

async function handleHit(h, settings) {
  const ml = h.record ? analyzeRecord(h.record) : null, agrees = !!ml && ml.category === h.category;
  const conf = Math.min(0.99, +(h.score + (agrees ? 0.05 : 0)).toFixed(2)), info = CATEGORY_INFO[h.category];
  const d = { category: h.category, category_name: info.name, is_attack: true, confidence: conf, severity: info.severity, risk_score: riskScore(h.category, conf),
    description: info.description, recommendation: info.recommendation, protocol: String(h.record?.protocol_type || "tcp").toUpperCase(), service: h.service || h.record?.service || "other" };
  const aiText = ml ? `${ml.category} (${(ml.confidence * 100).toFixed(0)}%)${agrees ? " ✓ agrees" : ""}` : "n/a";
  const detId = await history.record(d, "monitor", { ...(h.record || {}), _rule: h.rule, _evidence: h.evidence, _source_ip: h.ip, _ai_second_opinion: aiText });
  if (conf >= settings.confidence_threshold) await alerts.raise(d, detId);

  const entry = { time: fmtTime(), ip: h.ip, rule: h.rule, category: h.category, severity: d.severity, conf, evidence: h.evidence, ai: aiText, action: "ALERT_ONLY", note: "", enforced: false };
  const [act, action, reason] = shouldPrevent(h.category, d.severity, conf, settings);
  entry.note = reason;
  if (act && h.ip !== "this-device") {
    let res = null;
    if (settings.enforce_blocks && isPublicIp(h.ip)) res = await enforceBlock(h.ip);
    const enforced = !!res?.ok;
    entry.enforced = enforced; if (enforced) entry.action = action;
    entry.note = enforced ? `Blocked in the OS firewall for ${settings.block_minutes} min` : res ? `Not enforced: ${res.error}` : isPublicIp(h.ip) ? "Enforcement is turned off in Settings" : "LAN/private address — alert only (never auto-blocked)";
    await prevention.record({ attack_type: h.category, severity: d.severity, confidence: conf, source_ip: h.ip, target_service: d.service, action_taken: enforced ? action : "ALERT_ONLY",
      mitigation_rule: firewallRule(h.category, h.ip, d.service, "tcp", settings.firewall_format), notes: entry.note }, null, { quarantine: enforced, enforced, expiresMin: settings.block_minutes });
    if (res && !res.ok && !S.warnedEnforce) { S.warnedEnforce = true; toast(`Could not block ${h.ip}: ${res.error}`, "⚠️", 7000); }
  }
  S.feed.unshift(entry); S.feed = S.feed.slice(0, 100);
  toast(`${h.rule.replace("_", " ")} from ${h.ip} — ${d.severity}`, "🚨", 5000);
  log("WARN", `Monitor: ${h.rule} from ${h.ip} (${h.evidence})`);
}

async function sweepExpired() {
  const now = new Date(), p = (n) => String(n).padStart(2, "0"), nowStr = `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())} ${p(now.getHours())}:${p(now.getMinutes())}:${p(now.getSeconds())}`;
  for (const r of await prevention.quarantined()) if (r.status === "BLOCKED" && r.enforced && r.expires_at && r.expires_at <= nowStr) { await enforceUnblock(r.ip_address); await prevention.unquarantine(r.ip_address); log("INFO", `Block expired: ${r.ip_address}`); }
}

async function tick() {
  if (S.busy || !S.running) return; S.busy = true;
  try {
    const N = window.aipsNative, settings = getSettings();
    const [conns, drops] = await Promise.all([N.getConnections(), N.getDrops ? N.getDrops() : []]);
    const res = S.tracker.ingest(conns, drops, Date.now()); S.ticks++; S.error = "";
    S.summary = res.summary; S.active = res.activeHits;
    S.groups = res.groups.map((g) => { const ml = analyzeRecord(g.record); const rules = res.activeHits.filter((h) => h.ip === g.ip).map((h) => h.rule);
      return { ip: g.ip, n: g.conns.length || g.record.count, inbound: g.inbound, service: g.record.service, proto: g.record.protocol_type, kind: g.kind, ai: ml.category, aiConf: ml.confidence, rules }; })
      .sort((a, b) => b.rules.length - a.rules.length || b.n - a.n);
    for (const h of res.hits) await handleHit(h, settings);
    if (Date.now() - S.lastSweep > 30000) { S.lastSweep = Date.now(); await sweepExpired(); }
  } catch (e) { S.error = String(e.message || e); log("ERROR", `Monitor tick failed: ${S.error}`); }
  S.busy = false; emit();
}

export const monitor = {
  state: S, subscribe: (fn) => { subs.add(fn); return () => subs.delete(fn); },
  async start(settingsGetter) {
    if (!hasMonitor() || S.running) return S.running; getSettings = settingsGetter;
    const m = model(); S.tracker = new Tracker({ columns: m.columns, services: m.categories.service });
    try { S.info = await window.aipsNative.getInfo(); } catch { S.info = null; }
    S.running = true; S.startedAt = Date.now(); S.warnedEnforce = false;
    const every = Math.max(2, Math.min(15, +getSettings().monitor_interval_sec || 3)) * 1000;
    tick(); S.timer = setInterval(tick, every); log("INFO", "Device monitor started"); emit(); return true;
  },
  stop() { clearInterval(S.timer); S.running = false; log("INFO", "Device monitor stopped"); emit(); },
  restart() { if (S.running) { this.stop(); return this.start(getSettings); } },
};
