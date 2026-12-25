import { history, since, TIME_RANGES } from "../services.js";
import { CAT_COLORS, SEVERITIES } from "../config.js";
import { card, metric, esc, $, $$, table, sevPill, pill, select, field, download, toast, openModal, emptyState, pct, fmtInt } from "../util.js";
import { toCSV } from "../csv.js";
import { printReport, kpis, simpleTable } from "../report.js";
import { donut } from "../charts.js";

const F = { search: "", severity: "", verdict: "", range: "All time", sort: "timestamp", order: "desc" };

export default async function historyPage(root, ctx) {
  const { t, settings } = ctx;
  const st = await history.stats();
  if (!st.total) { root.innerHTML = emptyState("🗂️", t("empty.no_detections"), t("empty.hint_run"), `<button class="btn" id="seed">${t("btn.demo")}</button>`); $("#seed", root).onclick = async (e) => { e.target.disabled = true; await ctx.seed(); ctx.rerender(); }; return; }
  root.innerHTML = `<div class="grid cols-4">${metric(t("label.total"), fmtInt(st.total))}${metric(t("label.attacks"), fmtInt(st.attacks))}${metric("Critical", fmtInt(st.critical))}${metric(t("label.avg_conf"), pct(st.avg_confidence))}</div>
  ${card("", `<div class="row">${field("q", t("label.search"), F.search, 'placeholder="type, protocol, service…"')}${select("sev", [["", "All"], ...SEVERITIES], F.severity, t("label.severity"))}${select("ver", [["", "All"], "Attacks", "Normal"], F.verdict, t("label.verdict"))}${select("rng", Object.keys(TIME_RANGES), F.range, t("label.time_range"))}${select("srt", [["timestamp", "Time"], ["attack_type", "Type"], ["severity", "Severity"], ["confidence", "Confidence"], ["risk_score", "Risk"]], F.sort, t("label.sort_by"))}${select("ord", [["desc", "Descending"], ["asc", "Ascending"]], F.order, t("label.order"))}</div>`)}
  <div id="list"></div>`;
  ["q", "sev", "ver", "rng", "srt", "ord"].forEach((id) => $(`#${id}`, root).addEventListener("input", draw));
  const sevRank = Object.fromEntries(SEVERITIES.map((s, i) => [s, i]));

  async function draw() {
    Object.assign(F, { search: $("#q", root).value, severity: $("#sev", root).value, verdict: $("#ver", root).value, range: $("#rng", root).value, sort: $("#srt", root).value, order: $("#ord", root).value });
    let rows = await history.fetch({ search: F.search, severity: F.severity || null, verdict: F.verdict || null, since: since(F.range) });
    const key = F.sort === "severity" ? (r) => sevRank[r.severity] : (r) => r[F.sort];
    rows.sort((a, b) => (key(a) > key(b) ? 1 : key(a) < key(b) ? -1 : 0) * (F.order === "asc" ? 1 : -1));
    const L = $("#list", root);
    L.innerHTML = `<div class="row noprint"><span class="muted">${fmtInt(rows.length)} record(s)</span>
      <button class="btn sm ghost" id="e-csv">${t("btn.export_csv")}</button>${settings.pdf_reports_enabled ? `<button class="btn sm ghost" id="e-pdf">${t("btn.export_pdf")}</button>` : ""}<button class="btn sm danger" id="del-sel">Delete selected</button><button class="btn sm danger" id="del-all">${t("btn.clear_all")}</button></div>
      ${table([{ label: `<input type="checkbox" id="all">`, render: (r) => `<input type="checkbox" class="sel" value="${r.id}">` }, { key: "id", label: "ID" }, { key: "timestamp", label: "Time" }, { label: "Type", render: (r) => `<b style="color:${CAT_COLORS[r.attack_type]}">${esc(r.attack_type)}</b>` }, { label: "Severity", render: (r) => sevPill(r.severity) }, { label: "Conf.", render: (r) => pct(r.confidence, 0) }, { key: "risk_score", label: "Risk" }, { label: "Proto/Service", render: (r) => `${esc(r.protocol)}/${esc(r.service)}` }, { key: "source", label: "Source" }, { label: "", render: (r) => `<button class="btn sm ghost" data-id="${r.id}">${t("btn.details")}</button>` }], rows, { max: 300 })}`;
    $("#all", L).onchange = (e) => $$(".sel", L).forEach((c) => (c.checked = e.target.checked));
    $$("[data-id]", L).forEach((b) => (b.onclick = async () => { const r = await history.get(+b.dataset.id); openModal(`Detection #${r.id}`, `<div class="grid cols-2 keep1">${metric("Verdict", esc(r.attack_type))}${metric("Severity", sevPill(r.severity))}${metric("Confidence", pct(r.confidence))}${metric("Risk", r.risk_score)}</div><p class="muted">${esc(r.timestamp)} · ${esc(r.source)}</p>${r.details ? table([{ key: "k", label: "Feature" }, { key: "v", label: "Value" }], Object.entries(r.details).map(([k, v]) => ({ k, v })), { max: 60 }) : `<p class="muted">No packet record stored for this entry.</p>`}`); }));
    $("#e-csv", L).onclick = () => download("aips_detections.csv", toCSV(rows.map(({ details, ...r }) => r)), "text/csv");
    $("#e-pdf", L)?.addEventListener("click", () => printReport("Incident Forensics Report", kpis([["Detections", fmtInt(rows.length)], ["Attacks", fmtInt(rows.filter((r) => r.is_attack).length)], ["Critical", fmtInt(rows.filter((r) => r.severity === "Critical").length)]]) + `<h2>Detections</h2>` + simpleTable([{ label: "ID", get: (r) => r.id }, { label: "Time", get: (r) => r.timestamp }, { label: "Type", get: (r) => r.attack_type }, { label: "Severity", get: (r) => r.severity }, { label: "Conf.", get: (r) => pct(r.confidence, 0) }, { label: "Risk", get: (r) => r.risk_score }, { label: "Proto/Service", get: (r) => `${r.protocol}/${r.service}` }], rows.slice(0, 500))));
    $("#del-sel", L).onclick = async () => { const ids = $$(".sel:checked", L).map((c) => +c.value); if (!ids.length) return toast("Select rows first", "ℹ️"); await history.remove(ids); toast(`${ids.length} deleted`, "🗑️"); ctx.rerender(); };
    $("#del-all", L).onclick = async () => { if (!confirm("Delete ALL detection history on this device?")) return; await history.clear(); ctx.rerender(); };
  }
  draw();
}
