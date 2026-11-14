import { analyzeRecord } from "../engine.js";
import { randomSample, categories } from "../samples.js";
import { process } from "../workflow.js";
import { syntheticIp } from "../services.js";
import { CAT_COLORS, CATEGORY_INFO } from "../config.js";
import { card, metric, esc, $, pill, sevPill, fmtTime, select, toast } from "../util.js";
import { donut } from "../charts.js";

const S = { feed: [], total: 0, attacks: 0, blocked: 0, byCat: {}, running: false };   // survives navigation

export default async function stream(root, ctx) {
  const { t, settings } = ctx; let timer = null;
  root.innerHTML = `<div class="card"><div class="row">
      <button class="btn" id="go"></button><button class="btn ghost" id="step">${t("btn.next")}</button><button class="btn ghost" id="reset">${t("btn.reset_feed")}</button>
      <label class="field"><span>Attack traffic mix: <b id="mixv">30</b>%</span><input type="range" id="mix" min="0" max="100" value="30"></label>
      <label class="field"><span>Packets per tick</span><input type="range" id="batch" min="1" max="5" value="1"></label>
      ${select("inject", [["", "Mixed (random attacks)"], ["DoS", "DoS only"], ["Probe", "Probe only"], ["R2L", "R2L only"], ["U2R", "U2R only"]], "", "Attack type")}</div>
    <div class="muted small">Mode: <b>${esc(settings.prevention_mode)}</b> · policy: <b>${esc(settings.auto_block_severity)}</b></div></div>
    <div class="grid cols-4" id="kpis"></div><div class="grid cols-32"><div><h3>📡 Live feed</h3><div class="feed" id="feed"></div></div><div id="dist"></div></div>`;
  const go = $("#go", root); const label = () => (go.textContent = S.running ? `⏸ ${t("btn.pause")}` : `▶ ${t("btn.start")}`);

  function paint() {
    $("#kpis", root).innerHTML = metric("Packets inspected", S.total) + metric("Attacks detected", S.attacks) + metric("Auto-mitigated", S.blocked) + metric("Mitigation rate", S.attacks ? `${Math.round((S.blocked / S.attacks) * 100)}%` : "—");
    $("#feed", root).innerHTML = S.feed.length ? S.feed.map((f) => `<div class="feed-item ${f.blocked ? "blocked" : ""}"><div class="feed-top"><span><b style="color:${CAT_COLORS[f.cat]}">${esc(f.name)}</b> ${sevPill(f.sev)}</span><span class="muted small">${f.time} · ${esc(f.ip)} · ${esc(f.proto)}/${esc(f.service)} · ${(f.conf * 100).toFixed(0)}%</span></div><div class="small ${f.blocked ? "" : "muted"}">${f.blocked ? "🛡️ " : ""}${esc(f.reason)}</div></div>`).join("") : `<p class="muted">Press <b>Start Live Stream</b> to replay traffic.</p>`;
    const items = Object.entries(S.byCat).map(([k, v]) => ({ label: k, value: v, color: CAT_COLORS[k] }));
    $("#dist", root).innerHTML = card("Traffic classes", items.length ? donut(items, { center: String(S.total), sub: "packets" }) : `<p class="muted">Waiting for packets…</p>`);
  }

  async function tick() {
    const n = +$("#batch", root).value, mix = +$("#mix", root).value / 100, inj = $("#inject", root).value;
    for (let i = 0; i < n; i++) {
      const attack = Math.random() < mix, smp = randomSample(attack ? (inj || null) : "normal");
      const d = analyzeRecord(smp.record), ip = syntheticIp(d.category);
      const r = await process(d, settings, { source: "stream", ip, details: smp.record });
      S.total++; S.byCat[d.category] = (S.byCat[d.category] || 0) + 1;
      if (d.is_attack) S.attacks++; if (r.decision?.act) S.blocked++;
      S.feed.unshift({ time: fmtTime(), cat: d.category, name: CATEGORY_INFO[d.category].name, sev: d.severity, ip, proto: d.protocol, service: d.service, conf: d.confidence, blocked: !!r.decision?.act, reason: r.decision?.reason || "" });
    }
    S.feed = S.feed.slice(0, 40); paint();
  }
  const stop = () => { clearInterval(timer); timer = null; S.running = false; label(); };
  const start = () => { S.running = true; label(); tick(); timer = setInterval(tick, 1000); };
  go.onclick = () => (S.running ? stop() : start());
  $("#step", root).onclick = tick;
  $("#reset", root).onclick = () => { Object.assign(S, { feed: [], total: 0, attacks: 0, blocked: 0, byCat: {} }); paint(); };
  $("#mix", root).oninput = (e) => ($("#mixv", root).textContent = e.target.value);
  S.running = false; label(); paint();
  return () => { clearInterval(timer); S.running = false; };      // page cleanup on navigation
}
