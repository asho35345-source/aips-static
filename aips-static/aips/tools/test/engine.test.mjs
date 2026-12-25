// Verifies the JS engine reproduces the original scikit-learn predictions (600-row fixture generated from the Python model).
import { readFileSync } from "node:fs";
import { initModel, predict } from "../../web/js/engine.js";
import { parseCSV } from "../../web/js/csv.js";

initModel(JSON.parse(readFileSync(new URL("../../web/data/model.json", import.meta.url))));
const { rows } = parseCSV(readFileSync(new URL("./fixtures/test_600.csv", import.meta.url), "utf8"));
const ref = JSON.parse(readFileSync(new URL("./fixtures/expected_600.json", import.meta.url), "utf8"));
let bad = 0, confBad = 0;
rows.forEach((r, i) => {
  const p = predict(r);
  if (p.category !== ref.pred[i]) bad++;
  if (Math.abs(p.confidence - ref.conf[i]) > 1e-4) confBad++;
});
console.log(`rows=${rows.length} class mismatches=${bad} confidence mismatches=${confBad}`);
process.exit(bad || confBad ? 1 : 0);
