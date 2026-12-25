// Scenario tests for the live-monitoring core: realistic connection tables → expected detections / no false alarms.
import { readFileSync } from "node:fs";
import { Tracker } from "../../web/js/monitor-core.js";
import { initModel, analyzeRecord } from "../../web/js/engine.js";

const model = JSON.parse(readFileSync(new URL("../../web/data/model.json", import.meta.url)));
initModel(model);
const mk = () => new Tracker({ columns: model.columns, services: model.categories.service });
let fails = 0; const ok = (c, m) => { console.log(c ? "  ✓" : "  ✗", m); if (!c) fails++; };

const conn = (o) => ({ proto: "tcp", lAddr: "192.168.1.20", lPort: 50000, rAddr: "142.250.1.1", rPort: 443, state: "ESTABLISHED", ...o });
const LISTEN = [22, 80, 445, 3389].map((p) => ({ proto: "tcp", lAddr: "0.0.0.0", lPort: p, rAddr: "0.0.0.0", rPort: 0, state: "LISTEN" }));

console.log("— normal day-to-day browsing");
{
  const t = mk(); let rows = [...LISTEN];
  for (let h = 0; h < 8; h++) for (let k = 0; k < 4; k++) rows.push(conn({ rAddr: `151.101.${h}.1`, lPort: 50000 + h * 10 + k, rPort: 443 }));
  rows.push(conn({ rAddr: "8.8.8.8", proto: "udp", rPort: 53, lPort: 51111, state: "" }));
  const r = t.ingest(rows, [], 1e6);
  ok(r.hits.length === 0, `no detections (${r.summary.connections} conns, ${r.summary.hosts} hosts)`);
  const verdicts = r.groups.map((g) => analyzeRecord(g.record).category);
  console.log("   (AI second opinion on normal groups:", [...new Set(verdicts)].join(", "), ")");
}

console.log("— SYN flood against a listening port");
{
  const t = mk(); const rows = [...LISTEN];
  for (let i = 0; i < 60; i++) rows.push(conn({ lAddr: "192.168.1.20", lPort: 80, rAddr: "203.0.113.50", rPort: 20000 + i, state: "SYN_RECV" }));
  const r = t.ingest(rows, [], 1e6);
  const h = r.hits.find((x) => x.rule === "SYN_FLOOD");
  ok(!!h && h.category === "DoS" && h.score > 0.9, `SYN_FLOOD detected: ${h?.evidence} (score ${h?.score})`);
  console.log("   AI second opinion:", analyzeRecord(h.record).category);
  const r2 = t.ingest(rows, [], 1e6 + 3000); ok(r2.hits.length === 0 && r2.activeHits.length > 0, "cooldown: not re-alerted 3s later, still listed as active");
}

console.log("— brute force on RDP + SSH");
{
  const t = mk(); let hit = null;
  for (let i = 0; i < 6; i++) {
    const rows = [...LISTEN]; for (let k = 0; k < 3; k++) rows.push(conn({ lPort: k % 2 ? 22 : 3389, rAddr: "198.51.100.7", rPort: 40000 + i * 10 + k, state: "ESTABLISHED" }));
    const r = t.ingest(rows, [], 1e6 + i * 3000); hit = hit || r.hits.find((x) => x.rule === "BRUTE_FORCE");
  }
  ok(!!hit && hit.category === "R2L", `BRUTE_FORCE detected: ${hit?.evidence}`);
}

console.log("— port scan seen through the firewall log");
{
  const t = mk(); const drops = []; for (let p = 1; p <= 40; p++) drops.push({ ts: 1e6, proto: "tcp", src: "192.0.2.99", dst: "192.168.1.20", sPort: 55555, dPort: p * 7 });
  const r = t.ingest([...LISTEN], drops, 1e6 + 1000); const h = r.hits.find((x) => x.rule === "PORT_SCAN");
  ok(!!h && h.category === "Probe", `PORT_SCAN detected: ${h?.evidence}`); console.log("   AI second opinion:", analyzeRecord(h.record).category);
}

console.log("— suspicious backdoor port, loopback ignored, outbound fan-out");
{
  const t = mk(); const rows = [...LISTEN, conn({ rAddr: "185.100.1.1", rPort: 4444 }), conn({ rAddr: "127.0.0.1", lAddr: "127.0.0.1", rPort: 5432 })];
  for (let i = 0; i < 30; i++) rows.push(conn({ rAddr: `45.9.${i}.1`, rPort: 445, state: "SYN_SENT", lPort: 52000 + i }));
  const r = t.ingest(rows, [], 1e6);
  ok(r.hits.some((h) => h.rule === "SUSPICIOUS_PORT"), "SUSPICIOUS_PORT (4444) flagged"); ok(r.hits.some((h) => h.rule === "OUTBOUND_SCAN"), "OUTBOUND_SCAN flagged");
  ok(!r.groups.some((g) => g.ip === "127.0.0.1"), "loopback traffic ignored");
}
process.exit(fails ? 1 : 0);
