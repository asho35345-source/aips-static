import { DEFAULT_SETTINGS } from "./config.js";
const KEY = "aips.settings";
let mem = null;
export function loadSettings() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); if (s && typeof s === "object") return { ...DEFAULT_SETTINGS, ...Object.fromEntries(Object.keys(DEFAULT_SETTINGS).filter((k) => k in s).map((k) => [k, s[k]])) }; } catch { /* fall through */ }
  return { ...DEFAULT_SETTINGS, ...(mem || {}) };
}
export function saveSettings(s) { mem = { ...s }; try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* private mode */ } }
export function resetSettings() { mem = null; try { localStorage.removeItem(KEY); } catch { /* ignore */ } return { ...DEFAULT_SETTINGS }; }
