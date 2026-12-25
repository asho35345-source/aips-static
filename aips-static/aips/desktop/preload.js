// Exposes a tiny, fixed API to the web app (contextIsolation stays ON). The page can read the connection
// table and ask for blocks; it never gets Node, the file system or arbitrary commands.
const { contextBridge, ipcRenderer } = require("electron");
const call = (ch, ...a) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld("aipsNative", {
  platform: process.platform,
  getConnections: () => call("aips:connections"),
  getDrops: () => call("aips:drops"),
  getInfo: () => call("aips:info"),
  blockIp: (ip) => call("aips:block", String(ip)),
  unblockIp: (ip) => call("aips:unblock", String(ip)),
  enableFirewallLog: () => call("aips:fwlog"),
});
