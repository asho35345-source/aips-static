import { history, alerts, prevention, since } from "../services.js";
import { globalImportances } from "../engine.js";
import { CAT_COLORS, SEVERITY_COLORS, CATEGORY_INFO } from "../config.js";
import { area, donut, bars, heatmap, xy, hbars } from "../charts.js";
import { card, metric, statusCard, pill, emptyState, table, pct, fmtInt, esc, $ } from "../util.js";

// Threat level reflects the LAST 24 HOURS (a lifetime ratio would stay "critical" forever).
function threatLevel(st, recent) {
  if (!st.total) return ["NO DATA", "blue"];
  const crit = recent.filter((r) => r.severity === "Critical").length;
  if (crit >= 3) return ["CRITICAL", "red"];
  if (crit > 0 || recent.filter((r) => r.severity === "High").length >= 3) return ["HIGH", "red"];
  if (recent.length > 0) return ["ELEVATED", "amber"];
  return ["LOW", "green"];
}

export default async function dashboard(root, ctx) {
  const { t, settings, data } = ctx, mt = data.metrics, best = mt.models[mt.best_model];
  const [st, al, pv, hourly, recent] = await Promise.all([history.stats(), alerts.stats(), prevention.stats(), history.hourly(24), history.fetch({ verdict: "Attacks", since: since("Last 24 hours") })]);
  const [lvl, lvlKind] = threatLevel(st, recent);

  let html = `<div class="grid cols-5">
    ${statusCard(t("label.threat_level"), pill(lvl, lvlKind))}
    ${statusCard(t("label.ips_mode"), pill(settings.prevention_mode === "Active Prevention" ? "ACTIVE" : "PASSIVE", settings.prevention_mode === "Active Prevention" ? "green" : "amber"))}
    ${statusCard(t("label.open_alerts"), pill(String(al.open), al.open ? "red" : "green"))}
    ${statusCard(t("label.quarantined"), pill(String(pv.active_blocks), pv.active_blocks ? "amber" : "green"))}
    ${statusCard("AI Engine", pill("ONLINE", "green"))}</div>
  <div class="grid cols-6">
    ${metric(t("label.total"), fmtInt(st.total))}${metric(t("label.attacks"), fmtInt(st.attacks))}${metric(t("label.normal"), fmtInt(st.normal))}
    ${metric(t("label.drops"), fmtInt(pv.total_actions))}${metric(t("label.avg_conf"), st.avg_confidence == null ? "—" : pct(st.avg_confidence))}${metric(t("label.accuracy"), pct(best.accuracy))}</div>`;

  if (!st.total) {
    html += emptyState("🛰️", t("empty.no_detections"), t("empty.hint_run"), `<button class="btn" id="seed">${t("btn.demo")}</button>`);
  } else {
    const typeItems = Object.entries(st.by_type).map(([k, v]) => ({ label: k, value: v, color: CAT_COLORS[k] }));
    const sevItems = ["None", "Low", "Medium", "High", "Critical"].filter((s) => st.by_severity[s]).map((s) => ({ label: s, value: st.by_severity[s], color: SEVERITY_COLORS[s] }));
    html += `<div class="grid cols-21">
      ${card("⏱ Detections over time (last 24h)", hourly.length ? area({ labels: hourly.map((h) => h.time.slice(11, 16)), series: [{ name: "Attacks", color: "#ef4444", values: hourly.map((h) => h.Attacks) }, { name: "Normal", color: "#22c55e", values: hourly.map((h) => h.Normal) }] }) : `<p class="muted">No detections in the last 24 hours.</p>`)}
      ${card("🎯 Attack distribution", typeItems.length ? donut(typeItems, { center: String(st.attacks), sub: "attacks" }) : `<p class="muted">No attacks recorded.</p>`)}</div>
    <div class="grid cols-2">${card("⚠️ Severity mix", bars(sevItems))}
      ${card("🧠 Top features driving decisions", hbars(globalImportances(10).map(([f, v]) => ({ label: f, value: v, text: v.toFixed(3) }))))}</div>`;
  }

  const cm = best.confusion_matrix;
  html += `<h3>🤖 Model performance — ${esc(mt.best_model)}</h3>
    <div class="grid cols-5">${metric("Accuracy", pct(best.accuracy))}${metric("Precision", pct(best.precision))}${metric("Recall", pct(best.recall))}${metric("F1-score", pct(best.f1))}${metric("ROC-AUC", best.roc_auc.toFixed(3))}</div>
    <div class="grid cols-2">${card("Confusion matrix (test set)", heatmap(cm, best.classes))}
      ${card("ROC curve (micro-average)", xy({ series: [{ name: `AUC ${best.roc_auc.toFixed(3)}`, color: "#4fd1c5", x: best.roc_fpr, y: best.roc_tpr }], xTitle: "False positive rate", yTitle: "True positive rate", diagonal: true }))}</div>
    ${card("Algorithm benchmark", table([{ key: "name", label: "Model" }, { label: "Accuracy", render: (r) => pct(r.accuracy) }, { label: "F1", render: (r) => pct(r.f1) }, { label: "ROC-AUC", render: (r) => r.roc_auc.toFixed(3) }, { label: "Train time", render: (r) => `${r.train_seconds}s` }, { label: "", render: (r) => (r.name === mt.best_model ? pill("ACTIVE", "green") : "") }],
      Object.entries(mt.models).map(([name, m]) => ({ name, ...m })).sort((a, b) => b.f1 - a.f1)) + `<div class="muted small">Trained ${esc(mt.trained_at)} on ${fmtInt(mt.train_rows)} rows · evaluated on ${fmtInt(mt.test_rows)} unseen rows.</div>`)}`;
  root.innerHTML = html;
  $("#seed", root)?.addEventListener("click", async (e) => { e.target.disabled = true; await ctx.seed(); ctx.rerender(); });
}
