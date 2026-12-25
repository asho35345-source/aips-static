// Where is the app running? (website tab, installed PWA, Electron desktop app, Android app)
export const isElectron = () => !!window.aipsNative || /Electron\//i.test(navigator.userAgent);
export const isCapacitor = () => !!window.Capacitor?.isNativePlatform?.();
export const isStandalone = () => ["standalone", "fullscreen", "window-controls-overlay"].some((m) => matchMedia(`(display-mode: ${m})`).matches) || navigator.standalone === true;
/** Installed on the device in any form → the "install / download" page makes no sense there. */
export const isInstalledApp = () => isElectron() || isCapacitor() || isStandalone();
/** The desktop agent (connection table, firewall) is only present in the Electron app. */
export const hasMonitor = () => !!window.aipsNative?.getConnections;
