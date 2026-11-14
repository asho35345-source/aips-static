// Optional on-device application log (ring buffer in localStorage), shown in Settings.
const KEY = "aips.log"; let enabled = true;
export const setLogging = (on) => { enabled = !!on; };
export function log(level, msg) {
  if (!enabled) return;
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) || "[]");
    arr.push(`${new Date().toISOString().replace("T", " ").slice(0, 19)} ${level} ${msg}`);
    localStorage.setItem(KEY, JSON.stringify(arr.slice(-300)));
  } catch { /* storage unavailable */ }
}
export const readLog = (n = 200) => { try { return JSON.parse(localStorage.getItem(KEY) || "[]").slice(-n); } catch { return []; } };
export const clearLog = () => { try { localStorage.removeItem(KEY); } catch { /* ignore */ } };
