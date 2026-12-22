const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("awaaz", {
  getConfig: () => ipcRenderer.invoke("get-config"),
  getLogs: () => ipcRenderer.invoke("get-logs"),
  saveConfig: (input) => ipcRenderer.invoke("save-config", input),
  testConnection: (opts) => ipcRenderer.invoke("test-connection", opts),
  runCommand: (text) => ipcRenderer.invoke("run-command", text),
  stopTask: () => ipcRenderer.invoke("stop-task"),
  hideBar: () => ipcRenderer.invoke("hide-bar"),
  openDashboard: () => ipcRenderer.invoke("open-dashboard"),
  onLog: (cb) => ipcRenderer.on("log", (_e, entry) => cb(entry)),
  onStatus: (cb) => ipcRenderer.on("status", (_e, status) => cb(status)),
  onWakeStatus: (cb) => ipcRenderer.on("wake-status", (_e, status) => cb(status)),
  onFocusInput: (cb) => ipcRenderer.on("focus-input", () => cb()),
});
