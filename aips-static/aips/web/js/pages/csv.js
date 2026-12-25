import { parseCSV, toCSV } from "../csv.js";
import { validateBatch, analyzeBatch, model } from "../engine.js";
import { allRows } from "../samples.js";
import { process } from "../workflow.js";
import { analyzeRecord } from "../engine.js";
import { makeXlsx } from "../xlsx.js";
import { printReport, kpis, simpleTable } from "../report.js";
import { ATTACK_TO_CATEGORY, CAT_COLORS } from "../config.js";
import { card, metric, esc, $, table, sevPill, download, toast, pct, fmtInt, pill, select } from "../util.js";
import { donut, histogram } from "../charts.js";

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
let KEEP = null;   // last parsed file survives re-render

export default async function csvPage(root, ctx) {
  const { t, settings } = ctx; let file = KEEP, results = null;
  root.innerHTML = `${card("", `<label class="drop" id="drop"><input type="file" id="file" accept=".csv,text/csv" hidden>📂 <b>Drop a CSV here</b> or tap to choose a file<div class="muted small">41 NSL-KDD feature columns (a <code>label</code> column is optional and enables accuracy scoring)</div></label>
    <div class="row" style="margin-top:12px"><button class="btn ghost" id="sample">Use built-in sample (800 records)</button></div>`)}<div id="body"></div>`;

  const load = async (f) => { const text = await f.text(); file = { name: f.name, ...parseCSV(text) }; KEEP = file; results = null; render(); };
  const drop = $("#drop", root);
  $("#file", root).onchange = (e) => e.target.files[0] && load(e.target.files[0]);
  ["dragover", "dragenter"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("over"); }));
  ["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove("over"); }));
  drop.addEventListener("drop", (e) => e.dataTransfer.files[0] && load(e.dataTransfer.files[0]));
  $("#sample", root).onclick = () => { const rows = allRows(800); file = { name: "built-in-sample.csv", columns: Object.keys(rows[0]), rows }; KEEP = file; results = null; render(); };

  function render() {
    const body = $("#body", root); if (!file) { body.innerHTML = ""; return; }
    const v = validateBatch(file.columns), M = model();
    let mapUi = "";
    if (!v.valid) {
      const avail = file.columns;
      mapUi = card("🧩 Column mapping", `<p class="muted">Missing ${v.missing.length} required column(s). Map them to your file's columns (auto-matched where names are similar) or leave as <i>fill with 0</i>.</p><div class="grid cols-3">${v.missing.map((m) => {
        const guess = avail.find((a) => norm(a) === norm(m)) ?? ""; return select(`map-${m}`, [["", "— fill with 0 —"], ...avail], guess, m); }).join("")}</div>`);
    }
    body.innerHTML = `<div class="grid cols-4">${metric("File", esc(file.name))}${metric("Records", fmtInt(file.rows.length))}${metric("Columns", file.columns.length)}${metric("Validation", v.valid ? pill("PASSED", "green") : pill(`${v.missing.length} MISSING`, "amber"))}</div>
      ${mapUi}<details class="exp"><summary>👀 Preview first 10 rows</summary><div>${table(file.columns.slice(0, 12).map((c) => ({ key: c, label: esc(c) })), file.rows.slice(0, 10))}</div></details>
      <div class="row"><button class="btn" id="go">${t("btn.analyze_all")}</button></div>
      <div class="progress" id="pg" hidden><i></i></div><div class="muted small" id="pgt"></div><div id="out"></div>`;
    $("#go", root).onclick = run;
  }

  async function run() {
    const v = validateBatch(file.columns);
    const mapping = {}; v.missing.forEach((m) => (mapping[m] = $(`#map-${CSS.escape(m)}`, root)?.value || ""));
    const rows = file.rows.map((r) => { if (v.valid) return r; const o = { ...r }; for (const m of v.missing) o[m] = mapping[m] ? r[mapping[m]] : 0; return o; });
    const pg = $("#pg", root); pg.hidden = false; $("#go", root).disabled = true;
    const preds = await analyzeBatch(rows, (p, msg) => { $("i", pg).style.width = `${p * 100}%`; $("#pgt", root).textContent = msg; });
    results = file.rows.map((r, i) => ({ ...r, ...preds[i] }));
    $("#go", root).disabled = false; pg.hidden = true; $("#pgt", root).textContent = ""; showResults();
  }

  function showResults() {
    const n = results.length, att = results.filter((r) => r.is_attack), hi = results.filter((r) => ["High", "Critical"].includes(r.severity));
    const by = {}; results.forEach((r) => (by[r.prediction] = (by[r.prediction] || 0) + 1));
    let acc = "";
    if (file.columns.includes("label")) {
      const ok = results.filter((r) => (ATTACK_TO_CATEGORY[r.label] ?? (M0().classes.includes(r.label) ? r.label : r.label === "normal" ? "normal" : null)) === r.prediction).length;
      acc = metric("Accuracy vs label", pct(ok / n));
    }
    $("#out", root).innerHTML = `<div class="grid cols-5">${metric("Scanned", fmtInt(n))}${metric("Attacks", fmtInt(att.length))}${metric("Attack rate", pct(att.length / n))}${metric("High / Critical", fmtInt(hi.length))}${acc || metric("Avg confidence", pct(results.reduce((a, r) => a + r.confidence, 0) / n))}</div>
      <div class="grid cols-2">${card("Predicted classes", donut(Object.entries(by).map(([k, v]) => ({ label: k, value: v, color: CAT_COLORS[k] })), { center: fmtInt(n), sub: "records" }))}${card("Confidence distribution", histogram(results.map((r) => r.confidence), { bins: 20, min: 0, max: 1 }))}</div>
      <div class="row noprint"><button class="btn ghost" id="x-csv">${t("btn.export_csv")}</button>${settings.excel_export_enabled ? `<button class="btn ghost" id="x-xls">${t("btn.export_excel")}</button>` : ""}${settings.pdf_reports_enabled ? `<button class="btn ghost" id="x-pdf">${t("btn.export_pdf")}</button>` : ""}<button class="btn" id="log">🛡️ Log attacks & apply mitigation</button></div>
      ${table([{ label: "#", render: (r) => results.indexOf(r) + 1 }, { label: "Prediction", render: (r) => `<b style="color:${CAT_COLORS[r.prediction]}">${esc(r.prediction)}</b>` }, { label: "Confidence", render: (r) => pct(r.confidence) }, { label: "Severity", render: (r) => sevPill(r.severity) }, { label: "Risk", render: (r) => r.risk_score }, { key: "protocol_type", label: "Proto" }, { key: "service", label: "Service" }], results, { max: 200 })}`;
    const cols = [...file.columns, "prediction", "confidence", "severity", "risk_score"];
    $("#x-csv", root).onclick = () => download("aips_batch_results.csv", toCSV(results, cols), "text/csv");
    $("#x-xls", root)?.addEventListener("click", () => download("aips_batch_results.xlsx", makeXlsx([{ name: "Summary", rows: [["Metric", "Value"], ["Records", n], ["Attacks", att.length], ["Attack rate", +(att.length / n).toFixed(4)], ...Object.entries(by).map(([k, v]) => [`Predicted ${k}`, v])] }, { name: "Results", rows: [cols, ...results.slice(0, 50000).map((r) => cols.map((c) => r[c]))] }])));
    $("#x-pdf", root)?.addEventListener("click", () => printReport("Batch Analysis Report", kpis([["Records", fmtInt(n)], ["Attacks", fmtInt(att.length)], ["Attack rate", pct(att.length / n)], ["High/Critical", fmtInt(hi.length)]]) + `<h2>Predicted classes</h2>` + simpleTable([{ label: "Class", get: (r) => r[0] }, { label: "Records", get: (r) => r[1] }, { label: "Share", get: (r) => pct(r[1] / n) }], Object.entries(by)) + `<h2>Top 100 highest-risk records</h2>` + simpleTable([{ label: "#", get: (r) => r.i }, { label: "Class", get: (r) => r.prediction }, { label: "Severity", get: (r) => r.severity }, { label: "Risk", get: (r) => r.risk_score }, { label: "Conf.", get: (r) => pct(r.confidence) }, { label: "Proto/Service", get: (r) => `${r.protocol_type ?? ""}/${r.service ?? ""}` }], results.map((r, i) => ({ ...r, i: i + 1 })).sort((a, b) => b.risk_score - a.risk_score).slice(0, 100))));
    $("#log", root).onclick = async (e) => {
      e.target.disabled = true; const list = att.slice(0, 300); let blocked = 0;
      for (const r of list) { const d = analyzeRecord(r); const out = await process(d, settings, { source: "csv", details: null }); if (out.decision?.act) blocked++; }
      toast(`Logged ${list.length} attacks · ${blocked} mitigated`, "🛡️"); e.target.disabled = false;
    };
  }
  const M0 = () => model();
  if (file) render();
}
