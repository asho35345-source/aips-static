// Live device monitoring core (pure functions, no DOM, no Node APIs → unit-testable).
// Input = the machine's real connection table (+ optionally firewall-dropped packets) supplied by the desktop agent.
// Output = per-remote-host NSL-KDD-style feature records (for the AI model) and rule-based detections.
//
// Honest scope: a connection table shows what is *connected right now*; it has no payloads and (on Windows)
// no byte counters. So rule detections are the trusted alerts, the AI verdict is a second opinion.

export const DEFAULT_THRESHOLDS = {
  windowSec: 30,            // sliding window for scan / flood evidence
  bruteWindowSec: 60,
  portScanPorts: 12,        // distinct local ports touched by one remote
  synFloodHalfOpen: 20,     // simultaneous half-open (SYN_RECV) connections from one remote
  connFlood: 150,           // simultaneous connections from one remote to a local listening port
  dropFlood: 120,           // firewall-dropped packets from one source inside the window
  bruteForceAttempts: 8,    // connection attempts to a remote-access port inside the window
  outboundScanHosts: 25,    // this PC opening half-open connections to this many different hosts
  cooldownSec: 300,         // don't repeat the same alert for the same source+rule
};

export const REMOTE_ACCESS_PORTS = new Set([21, 22, 23, 445, 1433, 3306, 3389, 5900, 5985]);
export const SUSPICIOUS_PORTS = new Set([4444, 31337, 12345, 1337]);   // Metasploit default, Back Orifice, NetBus, common backdoor

const SERVICE_BY_PORT = { 7: "echo", 9: "discard", 13: "daytime", 20: "ftp_data", 21: "ftp", 22: "ssh", 23: "telnet", 25: "smtp", 37: "time", 43: "whois", 53: "domain", 70: "gopher", 79: "finger", 80: "http", 109: "pop_2", 110: "pop_3", 111: "sunrpc", 113: "auth", 119: "nntp", 123: "ntp_u", 137: "netbios_ns", 138: "netbios_dgm", 139: "netbios_ssn", 143: "imap4", 179: "bgp", 389: "ldap", 443: "http_443", 512: "exec", 513: "login", 514: "shell", 515: "printer", 543: "klogin", 544: "kshell", 1433: "sql_net", 6000: "X11", 6667: "IRC", 8001: "http_8001" };
export function serviceFor(proto, port, valid) {
  let s = proto === "udp" && port === 53 ? "domain_u" : SERVICE_BY_PORT[port] || (port >= 1024 ? "private" : "other");
  return !valid || valid.has(s) ? s : "other";
}

/* ------------------------------- IP helpers ------------------------------- */
const v4 = (ip) => { const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip); return m ? m.slice(1).map(Number) : null; };
export const normalizeIp = (ip) => String(ip || "").replace(/^::ffff:/i, "").replace(/%.*$/, "").toLowerCase();
export const isUnspecified = (ip) => !ip || ip === "*" || ip === "0.0.0.0" || ip === "::" || ip === "[::]";
export function isLoopback(ip) { ip = normalizeIp(ip); const a = v4(ip); return a ? a[0] === 127 : ip === "::1"; }
export function isPrivate(ip) {
  ip = normalizeIp(ip); const a = v4(ip);
  if (a) return a[0] === 10 || (a[0] === 172 && a[1] >= 16 && a[1] <= 31) || (a[0] === 192 && a[1] === 168) || (a[0] === 169 && a[1] === 254) || (a[0] === 100 && a[1] >= 64 && a[1] <= 127);
  return ip.startsWith("fe80") || ip.startsWith("fc") || ip.startsWith("fd");
}
export function isPublicIp(ip) {
  ip = normalizeIp(ip); if (isUnspecified(ip) || isLoopback(ip) || isPrivate(ip)) return false;
  const a = v4(ip); if (a) return a[0] < 224 && a[0] !== 0;          // no multicast / reserved
  return !ip.startsWith("ff");
}

/* --------------------------- record construction --------------------------- */
const flagFor = (c) => (c.proto === "udp" ? "SF" : ({ SYN_SENT: "S0", SYN_RECV: "S0", SYN_RCVD: "S0", CLOSED: "SF" }[c.state] || "SF"));

export function blankRecord(columns) {
  const r = {}; for (const c of columns) r[c] = 0;
  r.protocol_type = "tcp"; r.service = "other"; r.flag = "SF"; return r;
}

function recordFor(columns, valid, conns) {
  const r = blankRecord(columns), n = conns.length;
  const protos = {}, svcs = {}, rports = {};
  let half = 0, estab = 0, dur = 0, bytesOut = 0, bytesIn = 0;
  for (const c of conns) {
    protos[c.proto] = (protos[c.proto] || 0) + 1;
    const s = serviceFor(c.proto, c.inbound ? c.lPort : c.rPort, valid); c._svc = s; svcs[s] = (svcs[s] || 0) + 1;
    rports[c.rPort] = (rports[c.rPort] || 0) + 1;
    if (flagFor(c) === "S0") half++; if (c.state === "ESTABLISHED") estab++;
    dur = Math.max(dur, c.age || 0); bytesOut += c.bytesOut || 0; bytesIn += c.bytesIn || 0;
  }
  const top = (o) => Object.entries(o).sort((a, b) => b[1] - a[1])[0];
  const [svc, svcN] = top(svcs), [, portN] = top(rports);
  r.protocol_type = top(protos)[0]; r.service = svc;
  r.flag = half / n > 0.5 ? "S0" : "SF";
  r.duration = Math.round(dur); r.src_bytes = bytesOut; r.dst_bytes = bytesIn; r.logged_in = estab ? 1 : 0;
  r.count = Math.min(511, n); r.srv_count = Math.min(511, svcN);
  r.serror_rate = r.srv_serror_rate = r.dst_host_serror_rate = r.dst_host_srv_serror_rate = +(half / n).toFixed(3);
  r.same_srv_rate = +(svcN / n).toFixed(3); r.diff_srv_rate = +(1 - svcN / n).toFixed(3);
  r.dst_host_count = Math.min(255, n); r.dst_host_srv_count = Math.min(255, svcN);
  r.dst_host_same_srv_rate = r.same_srv_rate; r.dst_host_diff_srv_rate = r.diff_srv_rate;
  r.dst_host_same_src_port_rate = +(portN / n).toFixed(3);
  return r;
}

function recordForDrops(columns, valid, ip, drops) {
  const r = blankRecord(columns), n = drops.length, ports = {};
  drops.forEach((d) => (ports[d.dPort] = (ports[d.dPort] || 0) + 1));
  const [topPort, topN] = Object.entries(ports).sort((a, b) => b[1] - a[1])[0];
  const proto = drops[0].proto === "udp" ? "udp" : drops[0].proto === "icmp" ? "icmp" : "tcp";
  r.protocol_type = proto; r.service = serviceFor(proto, +topPort, valid); r.flag = "REJ";
  r.count = Math.min(511, n); r.srv_count = Math.min(511, topN);
  r.rerror_rate = r.srv_rerror_rate = r.dst_host_rerror_rate = r.dst_host_srv_rerror_rate = 1;
  r.same_srv_rate = +(topN / n).toFixed(3); r.diff_srv_rate = +(1 - topN / n).toFixed(3);
  r.dst_host_count = Math.min(255, n); r.dst_host_srv_count = Math.min(255, topN);
  r.dst_host_same_srv_rate = r.same_srv_rate; r.dst_host_diff_srv_rate = r.diff_srv_rate;
  r.dst_host_same_src_port_rate = 0.5; return r;
}

/* ---------------------------------- tracker --------------------------------- */
const strength = (value, threshold) => Math.min(0.99, +(0.72 + 0.27 * Math.min(1, (value / threshold - 1) / 2)).toFixed(2));   // 0.72 at threshold → 0.99 at 3×

export class Tracker {
  constructor({ thresholds = {}, columns = [], services = null } = {}) {
    this.t = { ...DEFAULT_THRESHOLDS, ...thresholds }; this.columns = columns; this.valid = services ? new Set(services) : null;
    this.firstSeen = new Map(); this.events = []; this.drops = []; this.alerted = new Map();
  }

  /** conns: [{proto,lAddr,lPort,rAddr,rPort,state,pid?,bytesOut?,bytesIn?}]  drops: [{ts,proto,src,dst,sPort,dPort}] */
  ingest(conns, drops = [], now = Date.now()) {
    const listen = new Set();
    for (const c of conns) if (c.state === "LISTEN" || (c.proto === "udp" && isUnspecified(c.rAddr))) listen.add(c.lPort);

    const live = [];
    for (const c of conns) {
      if (c.state === "LISTEN" || isUnspecified(c.rAddr) || isLoopback(c.rAddr) || isLoopback(c.lAddr)) continue;
      const rAddr = normalizeIp(c.rAddr), key = `${c.proto}|${c.lAddr}:${c.lPort}|${rAddr}:${c.rPort}`;
      if (!this.firstSeen.has(key)) this.firstSeen.set(key, now);
      live.push({ ...c, rAddr, key, inbound: listen.has(c.lPort) && !listen.has(c.rPort), age: (now - this.firstSeen.get(key)) / 1000 });
    }
    const liveKeys = new Set(live.map((l) => l.key));
    for (const k of this.firstSeen.keys()) if (!liveKeys.has(k) && now - this.firstSeen.get(k) > 120e3) this.firstSeen.delete(k);

    for (const l of live) this.events.push({ t: now, key: l.key, ip: l.rAddr, lPort: l.lPort, state: l.state, inbound: l.inbound });
    const horizon = now - Math.max(this.t.windowSec, this.t.bruteWindowSec) * 1000;
    this.events = this.events.filter((e) => e.t >= horizon);
    for (const d of drops) this.drops.push({ ...d, src: normalizeIp(d.src), t: d.ts || now });
    this.drops = this.drops.filter((d) => d.t >= horizon);

    // ---- group by remote host ----
    const byIp = new Map(); for (const l of live) (byIp.get(l.rAddr) || byIp.set(l.rAddr, []).get(l.rAddr)).push(l);
    const groups = [...byIp.entries()].map(([ip, cs]) => ({ ip, conns: cs, inbound: cs.some((c) => c.inbound), record: recordFor(this.columns, this.valid, cs), kind: "connections" }));
    const dropsByIp = new Map(); for (const d of this.drops) (dropsByIp.get(d.src) || dropsByIp.set(d.src, []).get(d.src)).push(d);

    // ---- rules ----
    const hits = [], T = this.t, winStart = now - T.windowSec * 1000, bruteStart = now - T.bruteWindowSec * 1000;
    const add = (h) => hits.push({ protocol: "tcp", service: "other", ...h });

    for (const [ip, evs] of Object.entries(Object.groupBy ? Object.groupBy(this.events, (e) => e.ip) : groupBy(this.events, (e) => e.ip))) {
      if (isLoopback(ip)) continue;
      const inb = evs.filter((e) => e.inbound);
      const live_ = byIp.get(ip) || [];
      const half = live_.filter((c) => c.inbound && flagFor(c) === "S0").length;
      if (half >= T.synFloodHalfOpen) add({ ip, rule: "SYN_FLOOD", category: "DoS", score: strength(half, T.synFloodHalfOpen), evidence: `${half} half-open (SYN_RECV) connections from the same host`, service: "private", record: groups.find((g) => g.ip === ip)?.record });
      const inbNow = live_.filter((c) => c.inbound).length;
      if (inbNow >= T.connFlood) add({ ip, rule: "CONN_FLOOD", category: "DoS", score: strength(inbNow, T.connFlood), evidence: `${inbNow} simultaneous inbound connections from one host`, record: groups.find((g) => g.ip === ip)?.record });
      const scanPorts = new Set(inb.filter((e) => e.t >= winStart).map((e) => e.lPort));
      if (scanPorts.size >= T.portScanPorts) add({ ip, rule: "PORT_SCAN", category: "Probe", score: strength(scanPorts.size, T.portScanPorts), evidence: `touched ${scanPorts.size} different local ports in ${T.windowSec}s`, record: groups.find((g) => g.ip === ip)?.record });
      const brute = new Set(inb.filter((e) => e.t >= bruteStart && REMOTE_ACCESS_PORTS.has(e.lPort)).map((e) => e.key));
      if (brute.size >= T.bruteForceAttempts) { const p = [...new Set(inb.filter((e) => REMOTE_ACCESS_PORTS.has(e.lPort)).map((e) => e.lPort))]; add({ ip, rule: "BRUTE_FORCE", category: "R2L", score: strength(brute.size, T.bruteForceAttempts), evidence: `${brute.size} connection attempts to remote-access port(s) ${p.join(", ")} in ${T.bruteWindowSec}s`, service: serviceFor("tcp", p[0], this.valid), record: groups.find((g) => g.ip === ip)?.record }); }
    }
    // outbound: this PC fanning out half-open connections (scanner / worm behaviour)
    const outHalf = live.filter((c) => !c.inbound && flagFor(c) === "S0"), hosts = new Set(outHalf.map((c) => c.rAddr));
    if (hosts.size >= T.outboundScanHosts) add({ ip: "this-device", rule: "OUTBOUND_SCAN", category: "Probe", score: strength(hosts.size, T.outboundScanHosts), evidence: `this device has half-open connections to ${hosts.size} different hosts (possible infection)`, outbound: true });
    // suspicious ports (backdoor defaults) in an established session
    for (const c of live) if (c.state === "ESTABLISHED" && (SUSPICIOUS_PORTS.has(c.rPort) || (c.inbound && SUSPICIOUS_PORTS.has(c.lPort))) && isPublicIp(c.rAddr))
      add({ ip: c.rAddr, rule: "SUSPICIOUS_PORT", category: "R2L", score: 0.72, evidence: `established session on port ${c.inbound ? c.lPort : c.rPort}, a well-known backdoor/C2 default`, service: "private", record: groups.find((g) => g.ip === c.rAddr)?.record, outbound: !c.inbound });

    // ---- firewall-dropped packets (scans & floods that never reach a socket) ----
    for (const [ip, ds] of dropsByIp) {
      const recent = ds.filter((d) => d.t >= winStart); if (!recent.length) continue;
      const ports = new Set(recent.map((d) => d.dPort)), rec = recordForDrops(this.columns, this.valid, ip, recent);
      if (ports.size >= T.portScanPorts) add({ ip, rule: "PORT_SCAN", category: "Probe", score: strength(ports.size, T.portScanPorts), evidence: `firewall dropped probes to ${ports.size} different ports in ${T.windowSec}s`, record: rec, source: "firewall-log" });
      else if (recent.length >= T.dropFlood) add({ ip, rule: "DROP_FLOOD", category: "DoS", score: strength(recent.length, T.dropFlood), evidence: `firewall dropped ${recent.length} packets from this source in ${T.windowSec}s`, record: rec, source: "firewall-log" });
      groups.push({ ip, conns: [], record: rec, kind: "drops", inbound: true });
    }

    // dedupe (same ip+rule keeps the strongest) and apply cooldown
    const best = new Map(); for (const h of hits) { const k = `${h.ip}|${h.rule}`; if (!best.has(k) || best.get(k).score < h.score) best.set(k, h); }
    const fresh = [];
    for (const [k, h] of best) { const last = this.alerted.get(k); if (!last || now - last > T.cooldownSec * 1000) { this.alerted.set(k, now); fresh.push(h); } }

    const half = live.filter((c) => flagFor(c) === "S0").length;
    return {
      groups, hits: fresh, activeHits: [...best.values()],
      summary: { connections: live.length, hosts: byIp.size, inbound: live.filter((c) => c.inbound).length, outbound: live.filter((c) => !c.inbound).length, halfOpen: half, listening: listen.size, dropsInWindow: this.drops.filter((d) => d.t >= winStart).length },
    };
  }
}

function groupBy(arr, fn) { const o = {}; for (const x of arr) (o[fn(x)] ||= []).push(x); return o; }
