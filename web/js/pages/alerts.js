import { alerts, since, TIME_RANGES, STATUSES } from "../services.js";
import { SEVERITY_COLORS, SEVERITIES } from "../config.js";
import { card, metric, esc, $, $$, table, sevPill, statusPill, select, field, download, toast, openModal, emptyState, pct, fmtInt } from "../util.js";
import { toCSV } from "../csv.js";
import { bars } from "../charts.js";

const F = { search: "", severity: "", status: "", range: "All time" };

export default async function alertsPage(root, ctx) {
  const { t } = ctx, st = await alerts.stats();
  if (!st.total) { root.innerHTML = emptyState("🔔", "No alerts yet", "Alerts are raised when the AI flags an attack above your confidence threshold.", `<button class="btn" id="seed">${t("btn.demo")}</button>`); $("#seed", root).onclick = async (e) => { e.target.disabled = true; await ctx.seed(); ctx.rerender(); }; return; }
  root.innerHTML = `<div class="grid cols-4">${metric("Total alerts", fmtInt(st.total))}${metric("Open", fmtInt(st.open))}${metric("New", fmtInt(st.by_status.New || 0))}${metric("Resolved", fmtInt(st.by_status.Resolved || 0))}</div>
    ${card("Alerts by severity", bars(SEVERITIES.filter((s) => st.by_severity[s]).map((s) => ({ label: s, value: st.by_severity[s], color: SEVERITY_COLORS[s] })), { height: 190 }))}
    ${card("", `<div class="row">${field("q", t("label.search"), F.search)}${select("sev", [["", "All"], ...SEVERITIES.slice(1)], F.severity, t("label.severity"))}${select("sta", [["", "All"], ...STATUSES], F.status, t("label.status"))}${select("rng", Object.keys(TIME_RANGES), F.range, t("label.time_range"))}</div>`)}<div id="list"></div>`;
  ["q", "sev", "sta", "rng"].forEach((id) => $(`#${id}`, root).addEventListener("input", draw));

  async function draw() {
    Object.assign(F, { search: $("#q", root).value, severity: $("#sev", root).value, status: $("#sta", root).value, range: $("#rng", root).value });
    const rows = await alerts.fetch({ search: F.search, severity: F.severity || null, status: F.status || null, since: since(F.range) });
    const L = $("#list", root);
    L.innerHTML = `<div class="row noprint"><span class="muted">${fmtInt(rows.length)} alert(s)</span><button class="btn sm ghost" id="e">${t("btn.export_csv")}</button></div>${table([{ key: "id", label: "ID" }, { key: "created_at", label: "Raised" }, { key: "attack_type", label: "Type" }, { label: "Severity", render: (r) => sevPill(r.severity) }, { label: "Conf.", render: (r) => pct(r.confidence, 0) }, { key: "risk_score", label: "Risk" }, { label: "Status", render: (r) => statusPill(r.status) }, { label: "", render: (r) => `<button class="btn sm ghost" data-id="${r.id}">${t("btn.details")}</button>` }], rows, { max: 200 })}`;
    $("#e", L).onclick = () => download("aips_alerts.csv", toCSV(rows), "text/csv");
    $$("[data-id]", L).forEach((b) => (b.onclick = () => detail(+b.dataset.id)));
  }
  async function detail(id) {
    const [a] = (await alerts.fetch({})).filter((x) => x.id === id); const tl = await alerts.timeline(id);
    openModal(`Alert #${id} — ${esc(a.attack_type)}`, `<div class="grid cols-2 keep1">${metric("Severity", sevPill(a.severity))}${metric("Status", statusPill(a.status))}${metric("Confidence", pct(a.confidence))}${metric("Risk", a.risk_score)}</div>
      <p class="muted">${esc(a.created_at)} · ${esc(a.protocol)}/${esc(a.service)}</p><h4>Timeline</h4><ul class="steps">${tl.map((e) => `<li><b>${esc(e.timestamp)}</b> — ${esc(e.event)}</li>`).join("")}</ul>
      <div class="row" style="margin-top:14px"><button class="btn ghost" data-s="Investigating">${t("btn.investigate")}</button><button class="btn" data-s="Resolved">${t("btn.resolve")}</button><button class="btn danger" id="rm">${t("btn.delete")}</button></div>`, (dlg, close) => {
      $$("[data-s]", dlg).forEach((b) => (b.onclick = async () => { await alerts.setStatus(id, b.dataset.s); toast(`Alert #${id} → ${b.dataset.s}`, "✅"); close(); ctx.rerender(); }));
      $("#rm", dlg).onclick = async () => { await alerts.remove(id); close(); ctx.rerender(); };
    });
  }
  draw();
}
