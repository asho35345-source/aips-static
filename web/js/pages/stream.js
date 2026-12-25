import { analyzeRecord, model } from "../engine.js";
import { randomSample, categories } from "../samples.js";
import { process } from "../workflow.js";
import { syntheticIp } from "../services.js";
import { Tracker } from "../monitor-core.js";
import { CAT_COLORS, CATEGORY_INFO } from "../config.js";
import { card, metric, esc, $, pill, sevPill, fmtTime, select, toast } from "../util.js";
import { donut } from "../charts.js";

const S = { feed: [], total: 0, attacks: 0, blocked: 0, byCat: {}, running: false, mode: "replay", hosts: 0, hits: 0 };   // survives navigation
let RT = null, prevKeys = new Set(), hitSeen = new Map();

const keyOf = (c) => `${c.proto}|${c.lAddr}:${c.lPort}|${c.rAddr}:${c.rPort}`;
const ipOf = (c) => String(c.rAddr || "").replace(/^::ffff:/i, "").replace(/%.*$/, "").toLowerCase();

export default async function stream(root, ctx) {
  const { t, settings } = ctx; let timer = null;
  root.innerHTML = `<div class="card"><div class="row">
      <button class="btn" id="go"></button><button class="btn ghost" id="step">${t("btn.next")}</button><button class="btn ghost" id="reset">${t("btn.reset_feed")}</button>
      ${select("mode", [["replay", "Sample replay (NSL-KDD)"], ["real", "This device (live)"]], S.mode, "Traffic source")}
      <label class="field"><span>Attack traffic mix: <b id="mixv">30</b>%</span><input type="range" id="mix" min="0" max="100" value="30"></label>
      <label class="field"><span>Packets per tick</span><input type="range" id="batch" min="1" max="5" value="1"></label>
      ${select("inject", [["", "Mixed (random attacks)"], ["DoS", "DoS only"], ["Probe", "Probe only"], ["R2L", "R2L only"], ["U2R", "U2R only"]], "", "Attack type")}</div>
    <div class="muted small">Mode: <b>${esc(settings.prevention_mode)}</b> · policy: <b>${esc(settings.auto_block_severity)}</b></div>
    <div class="muted small" id="hint"></div></div>
    <div class="grid cols-4" id="kpis"></div><div class="grid cols-32"><div><h3>📡 Live feed</h3><div class="feed" id="feed"></div></div><div id="dist"></div></div>`;
  const go = $("#go", root);
  const label = () => (go.textContent = S.running ? `⏸ ${t("btn.pause")}` : `▶ ${t("btn.start")}`);
  const isReal = () => ($("#mode", root)?.value || "replay") === "real";

  function paint() {
    const real = isReal();
    $("#hint", root).innerHTML = real
      ? "Reading this machine's real connection table. Detection and blocking stay on the <b>Monitor</b> page, so nothing is recorded twice here."
      : "Replaying records from the NSL-KDD test split — a demo of the decision engine, not your network.";
    $("#kpis", root).innerHTML = real
      ? metric("Connections inspected", S.total) + metric("Remote hosts", S.hosts) + metric("Rule hits", S.hits) + metric("AI verdict: attack", S.attacks)
      : metric("Packets inspected", S.total) + metric("Attacks detected", S.attacks) + metric("Auto-mitigated", S.blocked) + metric("Mitigation rate", S.attacks ? `${Math.round((S.blocked / S.attacks) * 100)}%` : "—");
    $("#feed", root).innerHTML = S.feed.length ? S.feed.map((f) => `<div class="feed-item ${f.blocked ? "blocked" : ""}"><div class="feed-top"><span><b style="color:${CAT_COLORS[f.cat]}">${esc(f.name)}</b> ${sevPill(f.sev)}</span><span class="muted small">${f.time} · ${esc(f.ip)} · ${esc(f.proto)}/${esc(f.service)} · ${(f.conf * 100).toFixed(0)}%</span></div><div class="small ${f.blocked ? "" : "muted"}">${f.blocked ? "🛡️ " : ""}${esc(f.reason)}</div></div>`).join("") : `<p class="muted">Press <b>Start</b> to ${real ? "read live traffic" : "replay traffic"}.</p>`;
    const items = Object.entries(S.byCat).map(([k, v]) => ({ label: k, value: v, color: CAT_COLORS[k] }));
    $("#dist", root).innerHTML = card("Traffic classes", items.length ? donut(items, { center: String(S.total), sub: real ? "connections" : "packets" }) : `<p class="muted">Waiting for ${real ? "connections" : "packets"}…</p>`);
  }

  const push = (row) => { S.feed.unshift(row); S.feed = S.feed.slice(0, 40); };

  async function tickReplay() {
    const n = +$("#batch", root).value, mix = +$("#mix", root).value / 100, inj = $("#inject", root).value;
    for (let i = 0; i < n; i++) {
      const attack = Math.random() < mix, smp = randomSample(attack ? (inj || null) : "normal");
      const d = analyzeRecord(smp.record), ip = syntheticIp(d.category);
      const r = await process(d, settings, { source: "stream", ip, details: smp.record });
      S.total++; S.byCat[d.category] = (S.byCat[d.category] || 0) + 1;
      if (d.is_attack) S.attacks++; if (r.decision?.act) S.blocked++;
      push({ time: fmtTime(), cat: d.category, name: CATEGORY_INFO[d.category].name, sev: d.severity, ip, proto: d.protocol, service: d.service, conf: d.confidence, blocked: !!r.decision?.act, reason: r.decision?.reason || "" });
    }
    paint();
  }

  async function tickReal() {
    const N = window.aipsNative;
    if (!N || !N.getConnections) { toast("Live mode needs the desktop app", "⚠️", 6000); stop(); return; }
    if (!RT) { const m = model(); RT = new Tracker({ columns: m.columns, services: m.categories.service }); }
    let conns = [], drops = [];
    try { conns = await N.getConnections(); if (N.getDrops) drops = await N.getDrops(); }
    catch (e) { toast(`Could not read connections: ${e.message || e}`, "⚠️", 6000); return; }
    const res = RT.ingest(conns, drops, Date.now());
    const freshIps = new Set(conns.filter((c) => !prevKeys.has(keyOf(c))).map(ipOf));
    prevKeys = new Set(conns.map(keyOf)); S.hosts = res.groups.length;
    for (const g of res.groups.filter((x) => freshIps.has(x.ip)).slice(0, 8)) {
      const d = analyzeRecord(g.record);
      S.total++; S.byCat[d.category] = (S.byCat[d.category] || 0) + 1;
      if (d.is_attack) S.attacks++;
      push({ time: fmtTime(), cat: d.category, name: CATEGORY_INFO[d.category].name, sev: d.severity, ip: g.ip, proto: String(g.record.protocol_type || "tcp").toUpperCase(), service: g.record.service, conf: d.confidence, blocked: false, reason: `real connection · ${g.conns.length} socket(s)${g.inbound ? " · inbound" : ""}` });
    }
    const now = Date.now();
    for (const h of res.activeHits) {
      const k = `${h.ip}|${h.rule}`; if (now - (hitSeen.get(k) || 0) < 60000) continue;
      hitSeen.set(k, now); S.hits++;
      push({ time: fmtTime(), cat: h.category, name: CATEGORY_INFO[h.category].name, sev: CATEGORY_INFO[h.category].severity, ip: h.ip, proto: "TCP", service: h.service || "other", conf: h.score, blocked: false, reason: `${h.rule} — ${h.evidence}` });
    }
    paint();
  }

  const stop = () => { clearInterval(timer); timer = null; S.running = false; label(); };
  const start = () => { S.running = true; label(); const f = isReal() ? tickReal : tickReplay; f(); timer = setInterval(f, 1000); };
  go.onclick = () => (S.running ? stop() : start());
  $("#step", root).onclick = () => (isReal() ? tickReal() : tickReplay());
  $("#reset", root).onclick = () => { Object.assign(S, { feed: [], total: 0, attacks: 0, blocked: 0, byCat: {}, hosts: 0, hits: 0 }); RT = null; prevKeys = new Set(); hitSeen = new Map(); paint(); };
  $("#mode", root).onchange = () => { stop(); Object.assign(S, { feed: [], total: 0, attacks: 0, blocked: 0, byCat: {}, hosts: 0, hits: 0 }); RT = null; prevKeys = new Set(); hitSeen = new Map(); S.mode = $("#mode", root).value; paint(); };
  $("#mix", root).oninput = (e) => ($("#mixv", root).textContent = e.target.value);
  S.running = false; label(); paint();
  return () => { clearInterval(timer); S.running = false; };      // page cleanup on navigation
}