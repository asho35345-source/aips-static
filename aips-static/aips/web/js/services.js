// Business logic on top of the store: detection history, SOC alerts, active prevention (IPS).
import * as db from "./store.js";
import { fmtDate } from "./util.js";
import { log } from "./log.js";

const now = () => fmtDate(new Date());
const like = (v, q) => String(v ?? "").toLowerCase().includes(q.toLowerCase());
const desc = (a, b) => b.id - a.id;

export const TIME_RANGES = { "All time": null, "Last hour": 3600e3, "Last 24 hours": 86400e3, "Last 7 days": 7 * 86400e3, "Last 30 days": 30 * 86400e3 };
export const since = (label) => (TIME_RANGES[label] == null ? null : fmtDate(new Date(Date.now() - TIME_RANGES[label])));

/* ------------------------------ detection history ------------------------------ */
export const history = {
  async record(d, source = "live", details = null, ts = null) {
    const id = await db.add("detections", {
      timestamp: ts || now(), attack_type: d.category, is_attack: d.is_attack ? 1 : 0, confidence: +d.confidence,
      severity: d.severity, risk_score: +d.risk_score, protocol: d.protocol ?? null, service: d.service ?? null, source, details });
    log("INFO", `Detection recorded: ${d.category} (${(d.confidence * 100).toFixed(1)}%)`);
    return id;
  },
  async fetch({ search = "", severity = null, verdict = null, since: s = null, limit = 2000 } = {}) {
    let rows = await db.all("detections");
    if (search) rows = rows.filter((r) => [r.attack_type, r.severity, r.protocol, r.service].some((v) => like(v, search)));
    if (severity) rows = rows.filter((r) => r.severity === severity);
    if (verdict === "Attacks") rows = rows.filter((r) => r.is_attack === 1);
    if (verdict === "Normal") rows = rows.filter((r) => r.is_attack === 0);
    if (s) rows = rows.filter((r) => r.timestamp >= s);
    return rows.sort(desc).slice(0, limit);
  },
  get: (id) => db.get("detections", id),
  remove: (ids) => db.delMany("detections", ids),
  clear: () => db.clear("detections"),
  async stats() {
    const rows = await db.all("detections");
    if (!rows.length) return { total: 0, attacks: 0, normal: 0, critical: 0, avg_confidence: null, by_type: {}, by_severity: {} };
    const count = (arr, k) => arr.reduce((m, r) => ((m[r[k]] = (m[r[k]] || 0) + 1), m), {});
    const attacks = rows.filter((r) => r.is_attack);
    return { total: rows.length, attacks: attacks.length, normal: rows.length - attacks.length,
      critical: rows.filter((r) => r.severity === "Critical").length,
      avg_confidence: rows.reduce((a, r) => a + r.confidence, 0) / rows.length,
      by_type: count(attacks, "attack_type"), by_severity: count(rows, "severity") };
  },
  async hourly(hours = 24) {
    const rows = await db.all("detections"), cutoff = new Date(); cutoff.setMinutes(0, 0, 0); cutoff.setHours(cutoff.getHours() - hours);
    const cutStr = fmtDate(cutoff), buckets = new Map();
    for (const r of rows) {
      if (r.timestamp < cutStr) continue;
      const k = r.timestamp.slice(0, 13) + ":00"; const b = buckets.get(k) || { time: k, Attacks: 0, Normal: 0 };
      r.is_attack ? b.Attacks++ : b.Normal++; buckets.set(k, b);
    }
    return [...buckets.values()].sort((a, b) => a.time.localeCompare(b.time));
  },
};

/* ------------------------------------ alerts ----------------------------------- */
export const STATUSES = ["New", "Investigating", "Resolved"];
export const alerts = {
  async raise(d, detectionId = null, ts = null) {
    const id = await db.add("alerts", { created_at: ts || now(), detection_id: detectionId, attack_type: d.category, severity: d.severity,
      confidence: +d.confidence, risk_score: +d.risk_score, protocol: d.protocol ?? null, service: d.service ?? null, status: "New" });
    await db.add("alert_events", { alert_id: id, timestamp: ts || now(), event: `Alert raised — ${d.category} classified with ${(d.confidence * 100).toFixed(1)}% confidence` });
    log("WARN", `Alert #${id} raised: ${d.category} (${d.severity})`);
    return id;
  },
  async fetch({ search = "", severity = null, status = null, since: s = null, limit = 1000 } = {}) {
    let rows = await db.all("alerts");
    if (search) rows = rows.filter((r) => [r.attack_type, r.protocol, r.service].some((v) => like(v, search)));
    if (severity) rows = rows.filter((r) => r.severity === severity);
    if (status) rows = rows.filter((r) => r.status === status);
    if (s) rows = rows.filter((r) => r.created_at >= s);
    return rows.sort(desc).slice(0, limit);
  },
  async setStatus(id, status) {
    const a = await db.get("alerts", id); if (!a) return;
    await db.put("alerts", { ...a, status });
    await db.add("alert_events", { alert_id: id, timestamp: now(), event: `Status changed to ${status}` });
    log("INFO", `Alert #${id} status -> ${status}`);
  },
  async remove(id) {
    const ev = (await db.all("alert_events")).filter((e) => e.alert_id === id);
    await db.delMany("alert_events", ev.map((e) => e.id)); await db.del("alerts", id);
  },
  async timeline(id) { return (await db.all("alert_events")).filter((e) => e.alert_id === id).sort((a, b) => a.id - b.id); },
  async stats() {
    const rows = await db.all("alerts"), count = (k) => rows.reduce((m, r) => ((m[r[k]] = (m[r[k]] || 0) + 1), m), {});
    return { total: rows.length, open: rows.filter((r) => r.status !== "Resolved").length, by_severity: count("severity"), by_status: count("status") };
  },
};

/* ---------------------------- active prevention (IPS) --------------------------- */
export function shouldPrevent(category, severity, confidence, s) {
  if (category === "normal") return [false, "ALLOW", "Normal baseline traffic passed"];
  if ((s.prevention_mode || "Active Prevention") !== "Active Prevention") return [false, "ALERT_ONLY", "Passive monitoring mode enabled (no active drops)"];
  const th = s.confidence_threshold ?? 0.5;
  if (confidence < th) return [false, "PASS_LOW_CONF", `Confidence ${confidence.toFixed(2)} is below alert threshold ${th.toFixed(2)}`];
  const pol = s.auto_block_severity || "High & Critical";
  if (pol === "Critical Only" && severity !== "Critical") return [false, "ALERT_ONLY", `Policy is Critical Only, but severity is ${severity}`];
  if (pol === "High & Critical" && !["High", "Critical"].includes(severity)) return [false, "ALERT_ONLY", `Policy requires High or Critical, severity is ${severity}`];
  const map = {
    DoS: ["DROP_AND_RATE_LIMIT", "Automated DoS mitigation: connection dropped & source throttled"],
    U2R: ["QUARANTINE_IMMEDIATELY", "Privilege escalation attempt: host isolated and session killed"],
    R2L: ["BLOCK_AND_REVOKE", "Unauthorized remote access detected: source IP blocked & auth tokens revoked"],
    Probe: ["DROP_AND_WATCHLIST", "Port scanning detected: probes dropped and source placed on perimeter watchlist"],
  };
  const [action, reason] = map[category] || ["BLOCK_IP", `Malicious ${category} traffic blocked by AI Prevention Engine`];
  return [true, action, reason];
}

const PORTS = { http: 80, https: 443, ssh: 22, ftp: 21, smtp: 25, telnet: 23, dns: 53, finger: 79, pop_3: 110, imap4: 143 };
const hash = (s) => { let h = 0; for (const c of s) h = (Math.imul(31, h) + c.charCodeAt(0)) | 0; return Math.abs(h); };
export function firewallRule(attack, ip = "192.168.1.150", service = "http", protocol = "tcp", fmt = "iptables") {
  const proto = (protocol || "tcp").toLowerCase(), port = PORTS[(service || "").toLowerCase()] ?? 80;
  const d = new Date(), tag = `AIPS_BLOCK_${String(attack).toUpperCase()}_${String(d.getHours()).padStart(2, "0")}${String(d.getMinutes()).padStart(2, "0")}${String(d.getSeconds()).padStart(2, "0")}`;
  switch (fmt) {
    case "iptables": return `# Linux iptables Rule (AI Prevention System)\niptables -A INPUT -p ${proto} -s ${ip} --dport ${port} -j DROP -m comment --comment "${tag}"\niptables -I FORWARD -s ${ip} -j DROP`;
    case "ufw": return `# Ubuntu / Debian UFW Rule\nufw deny from ${ip} to any port ${port} proto ${proto} comment "${tag}"\nufw reload`;
    case "windows_firewall": return `# Windows Defender Firewall (Run in PowerShell / CMD as Admin)\nnetsh advfirewall firewall add rule name="${tag}" dir=in action=block remoteip=${ip} protocol=${proto} localport=${port} enable=yes`;
    case "suricata": return `# Suricata / Snort IPS Rule\ndrop ${proto} ${ip} any -> any ${port} (msg:"AIPS Auto-Prevention: ${attack} blocked"; sid:${1000000 + (hash(ip + attack) % 900000)}; rev:1; classtype:attempted-admin;)`;
    case "cisco_acl": return `! Cisco IOS Extended Access Control List\nip access-list extended AIPS_PREVENTION_ACL\n deny ${proto} host ${ip} any eq ${port} log-input\n permit ip any any`;
    case "nftables": return `# Linux modern nftables rule\nnft add rule inet filter input ip saddr ${ip} ${proto} dport ${port} drop comment "${tag}"`;
    default: return `# Block ${ip} (${attack})`;
  }
}

const plusDays = (n) => fmtDate(new Date(Date.now() + n * 86400e3));
const plusMinutes = (n) => fmtDate(new Date(Date.now() + n * 60e3));
export const prevention = {
  async record(a, ts = null, opts = {}) {
    const id = await db.add("prevention_actions", { timestamp: ts || now(), attack_type: a.attack_type, severity: a.severity, confidence: a.confidence,
      source_ip: a.source_ip, target_service: a.target_service, action_taken: a.action_taken, mitigation_rule: a.mitigation_rule, status: "ACTIVE", notes: a.notes || "" });
    const quarantine = opts.quarantine ?? (["Critical", "High"].includes(a.severity) || a.action_taken.includes("QUARANTINE") || a.action_taken.includes("BLOCK"));
    if (quarantine)
      await upsertIp({ ip_address: a.source_ip, threat_category: a.attack_type, severity: a.severity, expires_at: opts.expiresMin ? plusMinutes(opts.expiresMin) : plusDays(1),
        enforced: !!opts.enforced, notes: `Blocked by ${a.action_taken} (${a.attack_type})` });
    log("INFO", `Prevention action executed: ${a.action_taken} on ${a.source_ip} (${a.attack_type})`);
    return id;
  },
  async list(limit = 50) { return (await db.all("prevention_actions")).sort(desc).slice(0, limit); },
  async quarantined() { return (await db.all("quarantined_ips")).sort(desc); },
  async unquarantine(ip) {
    for (const r of await db.all("quarantined_ips")) if (r.ip_address === ip) await db.put("quarantined_ips", { ...r, status: "UNBLOCKED" });
    for (const r of await db.all("prevention_actions")) if (r.source_ip === ip) await db.put("prevention_actions", { ...r, status: "RESOLVED" });
  },
  manual: (ip, threat, severity, notes, enforced = false) => upsertIp({ ip_address: ip, threat_category: threat, severity, expires_at: plusDays(7), enforced, notes }),
  async stats() {
    const acts = await db.all("prevention_actions"), ips = await db.all("quarantined_ips");
    return { total_actions: acts.length, active_blocks: ips.filter((r) => r.status === "BLOCKED").length,
      critical_blocks: acts.filter((r) => r.severity === "Critical").length, dos_blocks: acts.filter((r) => r.attack_type === "DoS").length,
      r2l_u2r_blocks: acts.filter((r) => ["R2L", "U2R"].includes(r.attack_type)).length };
  },
};
async function upsertIp(o) {
  const ex = (await db.all("quarantined_ips")).find((r) => r.ip_address === o.ip_address);
  if (ex) return db.put("quarantined_ips", { ...ex, threat_category: o.threat_category, severity: o.severity, status: "BLOCKED", notes: o.notes, enforced: !!o.enforced, expires_at: o.expires_at ?? ex.expires_at });
  return db.add("quarantined_ips", { ...o, blocked_at: now(), status: "BLOCKED" });
}

export function syntheticIp(cat) {
  const r = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a;
  if (cat === "normal") return `192.168.1.${r(10, 80)}`;
  if (cat === "DoS") return `185.${r(10, 250)}.${r(1, 254)}.${r(1, 254)}`;
  if (cat === "Probe") return `45.${r(10, 250)}.${r(1, 254)}.${r(1, 254)}`;
  if (cat === "R2L") return `103.${r(10, 250)}.${r(1, 254)}.${r(1, 254)}`;
  return `192.168.1.${r(100, 150)}`;
}
