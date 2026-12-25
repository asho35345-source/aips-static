// Real blocking on this device — only possible in the desktop app (talks to the OS firewall through the agent).
const N = () => window.aipsNative;
export const canEnforce = () => !!N()?.blockIp;
export async function enforceBlock(ip) { if (!canEnforce()) return { ok: false, error: "not available in this app" }; try { return await N().blockIp(ip); } catch (e) { return { ok: false, error: String(e.message || e) }; } }
export async function enforceUnblock(ip) { if (!canEnforce()) return { ok: false, error: "not available" }; try { return await N().unblockIp(ip); } catch (e) { return { ok: false, error: String(e.message || e) }; } }
