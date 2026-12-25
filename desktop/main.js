// Electron shell: serves the bundled static site from a private app:// origin (so fetch(), IndexedDB
// and relative URLs behave exactly like on the web) and shows it in a native window. Fully offline.
const { app, BrowserWindow, protocol, net, shell, Menu, ipcMain } = require("electron");
const agent = require("./net-snapshot");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const WEB = path.join(__dirname, "app-web");
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true } }]);

if (!app.requestSingleInstanceLock()) app.quit();

function createWindow() {
  const win = new BrowserWindow({
    width: 1360, height: 860, minWidth: 420, minHeight: 600, backgroundColor: "#090d18", title: "AI Prevention System",
    icon: path.join(__dirname, "build", "icon.png"), autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, preload: path.join(__dirname, "preload.js") },
  });
  Menu.setApplicationMenu(null);
  win.loadURL("app://aips/index.html");
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: "deny" }; });
  win.webContents.on("will-navigate", (e, url) => { if (!url.startsWith("app://")) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
}

// Only our own bundled pages may talk to the agent.
const trusted = (e) => e.senderFrame?.url?.startsWith("app://aips/");
const handle = (ch, fn) => ipcMain.handle(ch, (e, ...a) => (trusted(e) ? fn(...a) : Promise.reject(new Error("untrusted sender"))));
handle("aips:connections", () => agent.getConnections());
handle("aips:drops", () => agent.getDrops());
handle("aips:info", () => agent.getInfo());
handle("aips:block", (ip) => agent.blockIp(ip));
handle("aips:unblock", (ip) => agent.unblockIp(ip));
handle("aips:fwlog", () => agent.enableFirewallLog());

app.whenReady().then(() => {
  protocol.handle("app", (req) => {
    let p = decodeURIComponent(new URL(req.url).pathname); if (p === "/" || p === "") p = "/index.html";
    const file = path.normalize(path.join(WEB, p));
    if (!file.startsWith(WEB)) return new Response("Forbidden", { status: 403 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  app.on("activate", () => BrowserWindow.getAllWindows().length === 0 && createWindow());
});
app.on("second-instance", () => { const [w] = BrowserWindow.getAllWindows(); if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
app.on("window-all-closed", () => process.platform !== "darwin" && app.quit());
