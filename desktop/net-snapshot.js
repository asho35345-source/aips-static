// Desktop agent (runs in Electron's main process): reads the REAL connection table and firewall log.
// Parsers are pure and unit-tested (tools/test/desktop.test.mjs); the commands only run on the matching OS.
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const net = require("node:net");
const os = require("node:os");
const path = require("node:path");

const run = (cmd, args, opts = {}) => new Promise((resolve) =>
  execFile(cmd, args, { windowsHide: true, maxBuffer: 32 * 1024 * 1024, timeout: 15000, ...opts }, (err, stdout, stderr) => resolve({ ok: !err, code: err?.code ?? 0, stdout: String(stdout || ""), stderr: String(stderr || err?.message || "") })));

/* ------------------------------ parsers (pure) ------------------------------ */
const WIN_STATE = { 1: "CLOSED", 2: "LISTEN", 3: "SYN_SENT", 4: "SYN_RECV", 5: "ESTABLISHED", 6: "FIN_WAIT_1", 7: "FIN_WAIT_2", 8: "CLOSE_WAIT", 9: "CLOSING", 10: "LAST_ACK", 11: "TIME_WAIT", 12: "DELETE_TCB", 100: "BOUND",
  closed: "CLOSED", listen: "LISTEN", synsent: "SYN_SENT", synreceived: "SYN_RECV", established: "ESTABLISHED", finwait1: "FIN_WAIT_1", finwait2: "FIN_WAIT_2", closewait: "CLOSE_WAIT", closing: "CLOSING", lastack: "LAST_ACK", timewait: "TIME_WAIT", deletetcb: "DELETE_TCB", bound: "BOUND" };

/** `Get-NetTCPConnection | ConvertTo-Json` (+ UDP endpoints) → connections */
function parseWindowsJson(text, proto) {
  if (!text.trim()) return [];
  let data = JSON.parse(text); if (!Array.isArray(data)) data = [data];
  return data.map((r) => ({ proto, lAddr: String(r.LocalAddress), lPort: +r.LocalPort, rAddr: r.RemoteAddress == null ? "*" : String(r.RemoteAddress), rPort: +(r.RemotePort || 0),
    state: proto === "tcp" ? WIN_STATE[String(r.State).toLowerCase()] || WIN_STATE[r.State] || "UNKNOWN" : "", pid: r.OwningProcess }));
}

const splitHostPort = (s) => { s = s.trim(); const i = s.lastIndexOf(":"); if (i < 0) return [s, 0]; return [s.slice(0, i).replace(/^\[|\]$/g, "").replace(/%.*$/, ""), s.slice(i + 1) === "*" ? 0 : +s.slice(i + 1)]; };
const NETSTAT_STATE = { LISTENING: "LISTEN", ESTABLISHED: "ESTABLISHED", SYN_SENT: "SYN_SENT", SYN_RECEIVED: "SYN_RECV", SYN_RECV: "SYN_RECV", TIME_WAIT: "TIME_WAIT", CLOSE_WAIT: "CLOSE_WAIT", FIN_WAIT_1: "FIN_WAIT_1", FIN_WAIT_2: "FIN_WAIT_2", LAST_ACK: "LAST_ACK", CLOSING: "CLOSING", CLOSED: "CLOSED" };

/** Windows `netstat -ano` (English state names) — fallback when PowerShell is unavailable */
function parseWindowsNetstat(text) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().split(/\s+/);
    if (m[0] === "TCP" && m.length >= 5) { const [la, lp] = splitHostPort(m[1]), [ra, rp] = splitHostPort(m[2]); out.push({ proto: "tcp", lAddr: la, lPort: lp, rAddr: ra, rPort: rp, state: NETSTAT_STATE[m[3]] || "UNKNOWN", pid: +m[4] }); }
    else if (m[0] === "UDP" && m.length >= 4) { const [la, lp] = splitHostPort(m[1]); out.push({ proto: "udp", lAddr: la, lPort: lp, rAddr: "*", rPort: 0, state: "", pid: +m[m.length - 1] }); }
  }
  return out;
}

/** macOS `netstat -an -p tcp|udp` — addresses are host.port */
function parseMacNetstat(text) {
  const out = [], hp = (s) => { const i = s.lastIndexOf("."); return s === "*.*" ? ["*", 0] : [s.slice(0, i), s.slice(i + 1) === "*" ? 0 : +s.slice(i + 1)]; };
  for (const line of text.split("\n")) {
    const m = line.trim().split(/\s+/); if (!/^(tcp|udp)/.test(m[0] || "") || m.length < 5) continue;
    const proto = m[0].startsWith("tcp") ? "tcp" : "udp", [la, lp] = hp(m[3]), [ra, rp] = hp(m[4]);
    out.push({ proto, lAddr: la, lPort: lp, rAddr: ra, rPort: rp, state: proto === "tcp" ? NETSTAT_STATE[m[5]] || (m[5] === "LISTEN" ? "LISTEN" : "UNKNOWN") : "" });
  }
  return out;
}

const LINUX_STATE = { "01": "ESTABLISHED", "02": "SYN_SENT", "03": "SYN_RECV", "04": "FIN_WAIT_1", "05": "FIN_WAIT_2", "06": "TIME_WAIT", "07": "CLOSED", "08": "CLOSE_WAIT", "09": "LAST_ACK", "0A": "LISTEN", "0B": "CLOSING" };
function hexIp(h) {
  if (h.length === 8) return [3, 2, 1, 0].map((i) => parseInt(h.substr(i * 2, 2), 16)).join(".");            // IPv4, little-endian word
  const words = []; for (let i = 0; i < 4; i++) { const w = h.substr(i * 8, 8); words.push(w.match(/../g).reverse().join("")); }   // IPv6: 4 little-endian words
  const full = words.join(""), groups = full.match(/.{4}/g).map((g) => g.replace(/^0+(?=.)/, ""));
  if (/^00000000000000000000ffff/i.test(full)) return [0, 1, 2, 3].map((i) => parseInt(words[3].substr(i * 2, 2), 16)).join(".");   // ::ffff:a.b.c.d
  return net.isIPv6(groups.join(":")) ? groups.join(":").replace(/(^|:)0(:0)+(:|$)/, "::") : groups.join(":");
}
/** /proc/net/tcp, tcp6, udp, udp6 */
function parseProcNet(text, proto) {
  const out = [];
  for (const line of text.split("\n").slice(1)) {
    const f = line.trim().split(/\s+/); if (f.length < 4 || !f[1]?.includes(":")) continue;
    const [lh, lp] = f[1].split(":"), [rh, rp] = f[2].split(":");
    out.push({ proto, lAddr: hexIp(lh), lPort: parseInt(lp, 16), rAddr: parseInt(rp, 16) === 0 && /^0+$/.test(rh) ? "*" : hexIp(rh), rPort: parseInt(rp, 16), state: proto === "tcp" ? LINUX_STATE[f[3]] || "UNKNOWN" : "" });
  }
  return out;
}

/** Windows Firewall log: only inbound DROP lines are interesting (scans, floods, blocked attempts) */
function parseFirewallLog(text, now = Date.now()) {
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line || line[0] === "#") continue;
    const f = line.split(" "); if (f.length < 8 || f[2] !== "DROP") continue;
    if (f[16] && f[16] !== "RECEIVE") continue;
    const proto = f[3].toLowerCase(); if (!["tcp", "udp", "icmp"].includes(proto)) continue;
    out.push({ ts: now, proto, src: f[4], dst: f[5], sPort: +f[6] || 0, dPort: +f[7] || 0 });
  }
  return out;
}

/* ----------------------------- safety helpers ------------------------------- */
function isSafeToBlock(ip) {
  if (net.isIP(ip) === 0) return false;
  const v4 = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (v4) { const [a, b] = [+v4[1], +v4[2]]; return !(a === 0 || a === 10 || a === 127 || a >= 224 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127)); }
  const l = ip.toLowerCase(); return !(l === "::" || l === "::1" || l.startsWith("fe80") || l.startsWith("fc") || l.startsWith("fd") || l.startsWith("ff"));
}

/* ------------------------------ live commands ------------------------------- */
const PS = "powershell.exe";
async function getConnections() {
  if (process.platform === "win32") {
    const ps = await run(PS, ["-NoProfile", "-NonInteractive", "-Command",
      "[Console]::OutputEncoding=[Text.Encoding]::UTF8; $t=Get-NetTCPConnection -ErrorAction SilentlyContinue | Select-Object LocalAddress,LocalPort,RemoteAddress,RemotePort,@{n='State';e={[string]$_.State}},OwningProcess; $u=Get-NetUDPEndpoint -ErrorAction SilentlyContinue | Select-Object LocalAddress,LocalPort,OwningProcess; @{tcp=@($t);udp=@($u)} | ConvertTo-Json -Depth 3 -Compress"]);
    if (ps.ok && ps.stdout.trim()) { try { const j = JSON.parse(ps.stdout); return [...parseWindowsJson(JSON.stringify(j.tcp ?? []), "tcp"), ...parseWindowsJson(JSON.stringify(j.udp ?? []), "udp")]; } catch { /* fall back */ } }
    const ns = await run("netstat.exe", ["-ano"]); return ns.ok ? parseWindowsNetstat(ns.stdout) : [];
  }
  if (process.platform === "linux") {
    const rd = (f) => { try { return fs.readFileSync(f, "utf8"); } catch { return ""; } };
    return [...parseProcNet(rd("/proc/net/tcp"), "tcp"), ...parseProcNet(rd("/proc/net/tcp6"), "tcp"), ...parseProcNet(rd("/proc/net/udp"), "udp"), ...parseProcNet(rd("/proc/net/udp6"), "udp")];
  }
  if (process.platform === "darwin") { const [t, u] = await Promise.all([run("netstat", ["-an", "-p", "tcp"]), run("netstat", ["-an", "-p", "udp"])]); return [...parseMacNetstat(t.stdout), ...parseMacNetstat(u.stdout)]; }
  return [];
}

const FW_LOG = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "LogFiles", "Firewall", "pfirewall.log");
let fwPos = null;
async function getDrops() {
  if (process.platform !== "win32") return [];
  try {
    const st = fs.statSync(FW_LOG); if (fwPos === null || st.size < fwPos) fwPos = Math.max(0, st.size - 64 * 1024);
    if (st.size === fwPos) return [];
    const fd = fs.openSync(FW_LOG, "r"), len = Math.min(st.size - fwPos, 2 * 1024 * 1024), buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, fwPos); fs.closeSync(fd); fwPos += len;
    return parseFirewallLog(buf.toString("utf8"));
  } catch { return []; }          // log not enabled / no permission
}

async function isAdmin() {
  if (process.platform === "win32") return (await run("net.exe", ["session"])).ok;
  return typeof process.getuid === "function" && process.getuid() === 0;
}

const RULE = (ip, dir) => `AIPS-${dir}-${ip.replace(/[^0-9a-fA-F.:]/g, "_")}`;
async function blockIp(ip) {
  if (!isSafeToBlock(ip)) return { ok: false, error: "refusing to block a private/loopback/invalid address" };
  if (process.platform === "win32") {
    const a = await run("netsh.exe", ["advfirewall", "firewall", "add", "rule", `name=${RULE(ip, "IN")}`, "dir=in", "action=block", `remoteip=${ip}`, "enable=yes", "profile=any"]);
    const b = await run("netsh.exe", ["advfirewall", "firewall", "add", "rule", `name=${RULE(ip, "OUT")}`, "dir=out", "action=block", `remoteip=${ip}`, "enable=yes", "profile=any"]);
    return a.ok && b.ok ? { ok: true } : { ok: false, error: /requested operation requires elevation|Access is denied/i.test(a.stdout + a.stderr) ? "administrator rights required" : (a.stderr || a.stdout).trim().slice(0, 200) };
  }
  if (process.platform === "linux") {
    if (typeof process.getuid === "function" && process.getuid() !== 0) return { ok: false, error: "root rights required" };
    const ipt = net.isIPv6(ip) ? "ip6tables" : "iptables";
    const a = await run(ipt, ["-I", "INPUT", "-s", ip, "-m", "comment", "--comment", "AIPS", "-j", "DROP"]);
    const b = await run(ipt, ["-I", "OUTPUT", "-d", ip, "-m", "comment", "--comment", "AIPS", "-j", "DROP"]);
    return a.ok && b.ok ? { ok: true } : { ok: false, error: (a.stderr || b.stderr).trim().slice(0, 200) };
  }
  return { ok: false, error: "blocking is not supported on this OS yet" };
}
async function unblockIp(ip) {
  if (net.isIP(ip) === 0) return { ok: false, error: "invalid address" };
  if (process.platform === "win32") {
    await run("netsh.exe", ["advfirewall", "firewall", "delete", "rule", `name=${RULE(ip, "IN")}`]); await run("netsh.exe", ["advfirewall", "firewall", "delete", "rule", `name=${RULE(ip, "OUT")}`]); return { ok: true };
  }
  if (process.platform === "linux") {
    const ipt = net.isIPv6(ip) ? "ip6tables" : "iptables";
    await run(ipt, ["-D", "INPUT", "-s", ip, "-m", "comment", "--comment", "AIPS", "-j", "DROP"]); await run(ipt, ["-D", "OUTPUT", "-d", ip, "-m", "comment", "--comment", "AIPS", "-j", "DROP"]); return { ok: true };
  }
  return { ok: false, error: "not supported" };
}
async function enableFirewallLog() {
  if (process.platform !== "win32") return { ok: false, error: "Windows only" };
  const r = await run("netsh.exe", ["advfirewall", "set", "allprofiles", "logging", "droppedconnections", "enable"]);
  await run("netsh.exe", ["advfirewall", "set", "allprofiles", "logging", "maxfilesize", "16384"]);
  return r.ok ? { ok: true } : { ok: false, error: /elevation|denied/i.test(r.stdout + r.stderr) ? "administrator rights required" : (r.stderr || r.stdout).trim().slice(0, 200) };
}
async function getInfo() { return { platform: process.platform, release: os.release(), hostname: os.hostname(), isAdmin: await isAdmin() }; }

module.exports = { getConnections, getDrops, blockIp, unblockIp, enableFirewallLog, getInfo, isSafeToBlock,
  _parsers: { parseWindowsJson, parseWindowsNetstat, parseMacNetstat, parseProcNet, parseFirewallLog, hexIp } };
