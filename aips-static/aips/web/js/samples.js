// Sample connection records (from the NSL-KDD test split) used by the live stream, demos and "random sample" mode.
let pool = null, byCat = {}, medians = null;
export function initSamples(s) {
  pool = s; byCat = {};
  s.rows.forEach((row, i) => (byCat[s.categories[i]] ||= []).push(i));
  const num = s.columns.map((c, j) => [c, j]).filter(([, j]) => typeof s.rows[0][j] === "number");
  medians = {};
  for (const [c, j] of num) { const v = s.rows.map((r) => r[j]).sort((a, b) => a - b); medians[c] = v[Math.floor(v.length / 2)]; }
}
export const columns = () => pool.columns;
export const categories = () => Object.keys(byCat);
export const medianRecord = () => ({ ...medians });
export function recordAt(i) {
  return { record: Object.fromEntries(pool.columns.map((c, j) => [c, pool.rows[i][j]])), label: pool.labels[i], category: pool.categories[i] };
}
export function randomSample(category = null) {
  const idx = category ? byCat[category] : null;
  const i = idx ? idx[Math.floor(Math.random() * idx.length)] : Math.floor(Math.random() * pool.rows.length);
  return recordAt(i);
}
export const allRows = (n = Infinity) => pool.rows.slice(0, n).map((_, i) => recordAt(i).record);
