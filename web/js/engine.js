// Detection engine: runs the exported scikit-learn DecisionTree entirely in the browser.
// model.json = tree arrays + one-hot/StandardScaler layout. Comparisons emulate sklearn
// exactly (scaled value cast to float32), so predictions match the Python model 1:1.
import { CATEGORY_INFO } from "./config.js";

let M = null;
export function initModel(model) { M = model; return M; }
export const model = () => M;

function leafOf(rec) {
  let i = 0;
  const { left, right, feature, threshold, features } = M;
  while (left[i] !== -1) {
    const f = features[feature[i]];
    let goLeft;
    if (f.t === "c") goLeft = String(rec[f.col]) !== f.val;               // one-hot 0 -> left
    else {
      let v = Number(rec[f.col]); if (!Number.isFinite(v)) v = 0;
      goLeft = Math.fround((v - f.mean) / f.scale) <= threshold[i];
    }
    i = goLeft ? left[i] : right[i];
  }
  return i;
}

export function predict(rec) {
  const p = M.leaf[leafOf(rec)];
  let best = 0; for (let k = 1; k < p.length; k++) if (p[k] > p[best]) best = k;
  return { category: M.classes[best], confidence: p[best], probs: p };
}

export function riskScore(category, confidence) {
  return Math.round((CATEGORY_INFO[category].rank / 4) * confidence * 100);
}

export function globalImportances(topN = 15) {
  return Object.entries(M.importances).sort((a, b) => b[1] - a[1]).slice(0, topN);
}

export function analyzeRecord(rec) {
  const { category, confidence, probs } = predict(rec);
  const info = CATEGORY_INFO[category];
  return {
    category, category_name: info.name, is_attack: category !== "normal", confidence,
    severity: info.severity, risk_score: riskScore(category, confidence),
    description: info.description, recommendation: info.recommendation,
    class_probabilities: Object.fromEntries(M.classes.map((c, i) => [c, probs[i]])),
    top_features: globalImportances(8).map(([feature, importance]) => ({
      feature, importance, value: rec[feature] === undefined ? null : String(rec[feature]) })),
    protocol: String(rec.protocol_type ?? "-").toUpperCase(),
    service: String(rec.service ?? "-"),
  };
}

export function validateBatch(columns, featureNames = M.columns) {
  const ignorable = new Set(["label", "attack_category"]);
  const have = new Set(columns);
  const missing = featureNames.filter((c) => !have.has(c));
  const extra = columns.filter((c) => !featureNames.includes(c) && !ignorable.has(c));
  return { valid: missing.length === 0, expected: featureNames, missing, extra };
}

// Chunked so the UI thread can repaint (progress bar) while scoring large files.
export async function analyzeBatch(rows, onProgress, chunk = 500) {
  const out = [];
  for (let s = 0; s < rows.length; s += chunk) {
    for (const r of rows.slice(s, s + chunk)) {
      const { category, confidence } = predict(r);
      out.push({ prediction: category, confidence, severity: CATEGORY_INFO[category].severity,
        risk_score: riskScore(category, confidence), is_attack: category !== "normal" });
    }
    onProgress?.(Math.min(s + chunk, rows.length) / rows.length, `Scored ${Math.min(s + chunk, rows.length).toLocaleString()} / ${rows.length.toLocaleString()} records`);
    await new Promise((r) => setTimeout(r));
  }
  return out;
}
