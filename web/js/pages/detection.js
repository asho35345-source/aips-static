import { analyzeRecord, model } from "../engine.js";
import { randomSample, medianRecord } from "../samples.js";
import { process } from "../workflow.js";
import { CAT_COLORS, CATEGORY_INFO } from "../config.js";
import { card, metric, esc, $, sevPill, pill, radioGroup, wireRadios, select, field, copyText, toast, table } from "../util.js";
import { hbars } from "../charts.js";

const NUM_FIELDS = ["duration", "src_bytes", "dst_bytes", "count", "srv_count", "serror_rate", "same_srv_rate", "dst_host_count", "wrong_fragment", "urgent", "hot", "num_failed_logins", "num_compromised", "root_shell", "su_attempted", "logged_in"];

export default async function detection(root, ctx) {
  const { t, settings } = ctx, M = model(), med = medianRecord(); let mode = "random", current = null;
  root.innerHTML = `${card("", `${radioGroup("mode", [["random", "🎲 Capture a connection"], ["manual", "✍️ Manual entry"]], mode)}
    <div id="src"></div><div class="row"><button class="btn" id="run">${t("btn.analyze")}</button></div>`)}<div id="result"></div>`;

  const drawSource = () => {
    $("#src", root).innerHTML = mode === "random"
      ? `<p class="muted">Draws a real connection record from the NSL-KDD test split and runs it through the model.</p><div class="row">${select("want", [["", "Any traffic"], ["normal", "Normal only"], ["DoS", "DoS"], ["Probe", "Probe"], ["R2L", "R2L"], ["U2R", "U2R"]], "", "Traffic to draw")}</div>`
      : `<div class="grid cols-3">${select("f-protocol_type", M.categories.protocol_type, "tcp", "protocol_type")}${select("f-service", M.categories.service, "http", "service")}${select("f-flag", M.categories.flag, "SF", "flag")}</div>
         <div class="grid cols-4">${NUM_FIELDS.map((f) => field(`f-${f}`, f, med[f] ?? 0, 'type="number" step="any"')).join("")}</div><p class="muted small">All other features default to the dataset median.</p>`;
  };
  drawSource(); wireRadios(root, (n, v) => { if (n === "mode") { mode = v; drawSource(); } });

  $("#run", root).onclick = async () => {
    let rec, truth = null;
    if (mode === "random") { const s = randomSample($("#want", root).value || null); rec = s.record; truth = s.label; }
    else {
      rec = { ...med, protocol_type: $("#f-protocol_type", root).value, service: $("#f-service", root).value, flag: $("#f-flag", root).value };
      NUM_FIELDS.forEach((f) => (rec[f] = Number($(`#f-${f}`, root).value) || 0));
    }
    const d = analyzeRecord(rec), r = await process(d, settings, { source: "dpi", details: rec });
    current = { d, rec, truth, r }; show();
  };

  function show() {
    const { d, rec, truth, r } = current, col = CAT_COLORS[d.category];
    const cls = d.is_attack ? (["Critical", "High"].includes(d.severity) ? "bad" : "warn") : "ok";
    const probs = Object.entries(d.class_probabilities).sort((a, b) => b[1] - a[1]).map(([k, v]) => ({ label: k, value: v, text: `${(v * 100).toFixed(1)}%`, color: CAT_COLORS[k] }));
    const feats = d.top_features.map((f) => ({ label: `${f.feature} = ${f.value ?? "—"}`, value: f.importance, text: f.importance.toFixed(3) }));
    const dec = r.decision;
    $("#result", root).innerHTML = `<div class="banner ${cls}">${d.is_attack ? "🚨 Threat detected" : "✅ Benign traffic"} — ${esc(d.category_name)}</div>
      <div class="grid cols-4">${metric("Verdict", esc(d.category))}${metric("Severity", sevPill(d.severity))}${metric("Confidence", `${(d.confidence * 100).toFixed(1)}%`)}${metric("Risk score", `${d.risk_score}/100`)}</div>
      <div class="grid cols-2">${card("🧠 Why? (top global features, with this record's values)", hbars(feats))}${card("📊 Class probabilities", hbars(probs, { max: 1 }))}</div>
      ${card("📝 Analysis", `<p>${esc(d.description)}</p><p><b>Recommended response:</b> ${esc(d.recommendation)}</p>${r.alertId ? `<p>${pill(`ALERT #${r.alertId} RAISED`, "red")}</p>` : ""}`)}
      ${dec ? card("🛡️ Active prevention", `<p>${dec.act ? pill(dec.action, "red") : pill(dec.action, "blue")} <span class="muted">${esc(dec.reason)}</span></p>${dec.act ? `<p class="muted small">Source IP ${esc(dec.ip)} quarantined.</p><div class="codebox"><button class="btn sm ghost" id="cp">${t("btn.copy")}</button><pre class="code" id="rule">${esc(dec.rule)}</pre></div>` : ""}`) : ""}
      <details class="exp"><summary>🔬 Inspect raw record${truth ? ` · dataset label: ${esc(truth)}` : ""}</summary><div>${table([{ key: "k", label: "Feature" }, { key: "v", label: "Value" }], Object.entries(rec).map(([k, v]) => ({ k, v })), { max: 60 })}</div></details>`;
    $("#cp", root)?.addEventListener("click", () => copyText($("#rule", root).textContent));
    $("#result", root).scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
