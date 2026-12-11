import { contextBridge, ipcRenderer } from "electron";
import type { Lang } from "@jide/shared/i18n";
import type { JideApi } from "../shared-types/api";
import { isDetachablePanel, type DetachablePanel } from "../shared-types/panel-windows";

/** Subscribes to a main -> page channel with one payload; returns the unsubscribe function. */
function subscribe<T>(channel: string, handler: (payload: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, payload: T): void => handler(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

/** ?panel=<name> is set by main for the window of a detached panel; anything else is the main window. */
function panelOfThisWindow(): DetachablePanel | undefined {
  const p = new URLSearchParams(location.search).get("panel");
  return isDetachablePanel(p) ? p : undefined;
}

// Synchronous on purpose: the first paint of the page is already in the right language. The preload also keeps
// listening, so a change that arrives before the page has subscribed is not lost.
let language = ipcRenderer.sendSync("jide:language-get") as Lang;
ipcRenderer.on("jide:language", (_e, lang: Lang) => {
  language = lang;
});

const api: JideApi = {
  panels: {
    window: panelOfThisWindow(),
    enter: (title, id) => ipcRenderer.send("jide:panels-enter", title, id),
    leave: (id) => ipcRenderer.send("jide:panels-leave", id),
    detach: (panel) => ipcRenderer.invoke("jide:panels-detach", panel),
    dock: (panel) => ipcRenderer.send("jide:panels-dock", panel),
    focus: (panel) => ipcRenderer.send("jide:panels-focus", panel),
    focusMain: () => ipcRenderer.send("jide:panels-focus-main"),
    getDetached: () => ipcRenderer.invoke("jide:panels-get"),
    onChange: (handler) => subscribe("jide:panels-changed", handler),
    toOwner: (msg) => ipcRenderer.send("jide:panels-to-owner", msg),
    onFromWindow: (handler) => subscribe("jide:panels-from-window", handler),
    toWindows: (msg) => ipcRenderer.send("jide:panels-to-windows", msg),
    onFromOwner: (handler) => subscribe("jide:panels-from-owner", handler)
  },
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node
  },
  notifyEditorReady: () => ipcRenderer.send("jide:editor-ready"),
  listExercises: () => ipcRenderer.invoke("jide:list-exercises"),
  listScratch: () => ipcRenderer.invoke("jide:list-scratch"),
  openExercise: (id) => ipcRenderer.invoke("jide:open-exercise", id),
  listReferenceFiles: (openId) => ipcRenderer.invoke("jide:list-reference-files", openId),
  readReferenceFile: (exerciseId, path) => ipcRenderer.invoke("jide:read-reference-file", exerciseId, path),
  resolveNewerHandIn: (id, choice) => ipcRenderer.invoke("jide:resolve-newer-hand-in", id, choice),
  saveFile: (id, path, content) => ipcRenderer.invoke("jide:save-file", id, path, content),
  resetFile: (id, path) => ipcRenderer.invoke("jide:reset-file", id, path),
  scratchCreate: (title) => ipcRenderer.invoke("jide:scratch-create", title),
  scratchRename: (id, title) => ipcRenderer.invoke("jide:scratch-rename", id, title),
  scratchDelete: (id) => ipcRenderer.invoke("jide:scratch-delete", id),
  scratchAddClass: (id, name) => ipcRenderer.invoke("jide:scratch-add-class", id, name),
  scratchDeleteClass: (id, path) => ipcRenderer.invoke("jide:scratch-delete-class", id, path),
  scratchPickAssignment: (id, path) => ipcRenderer.invoke("jide:scratch-pick-assignment", id, path),
  scratchChooseAssignment: (id) => ipcRenderer.invoke("jide:scratch-choose-assignment", id),
  scratchImport: (kind) => ipcRenderer.invoke("jide:scratch-import", kind),
  scratchCopyExercise: (id, mode) => ipcRenderer.invoke("jide:scratch-copy-exercise", id, mode),
  saveProjectAs: (id) => ipcRenderer.invoke("jide:project-save", id),
  onSaveProjectRequest: (handler) => subscribe<void>("jide:save-project-request", () => handler()),
  scratchImportPath: (kind, path) => ipcRenderer.invoke("jide:scratch-import-path", kind, path),
  hiddenGet: () => ipcRenderer.invoke("jide:hidden-get"),
  hiddenSet: (id, mode) => ipcRenderer.invoke("jide:hidden-set", id, mode),
  getSession: () => ipcRenderer.invoke("jide:session"),
  startExam: (name) => ipcRenderer.invoke("jide:exam-start", name),
  getExamName: () => ipcRenderer.invoke("jide:exam-name"),
  examAutosave: (ids) => ipcRenderer.invoke("jide:exam-autosave", ids),
  onSaveStatus: (handler) => {
    const listener = (_e: Electron.IpcRendererEvent, s: Parameters<typeof handler>[0]): void => handler(s);
    ipcRenderer.on("jide:save-status", listener);
    return () => ipcRenderer.removeListener("jide:save-status", listener);
  },
  onCloseConfirm: (handler) => {
    const listener = (): void => handler();
    ipcRenderer.on("jide:confirm-close", listener);
    return () => ipcRenderer.removeListener("jide:confirm-close", listener);
  },
  answerClose: (leave) => ipcRenderer.send("jide:close-answer", leave),
  editorFontSize: () => ipcRenderer.invoke("jide:editor-font-size-get"),
  onEditorFontSize: (handler) => subscribe("jide:editor-font-size", handler),
  language: {
    get: () => language,
    onChange: (handler) => subscribe("jide:language", handler)
  },
  quit: () => ipcRenderer.send("jide:quit"),
  login: (code) => ipcRenderer.invoke("jide:login", code),
  onSessionExpired: (handler) => {
    const listener = (_e: Electron.IpcRendererEvent, message: string): void => handler(message);
    ipcRenderer.on("jide:session-expired", listener);
    return () => ipcRenderer.removeListener("jide:session-expired", listener);
  },
  onLoggedOut: (handler) => {
    const listener = (): void => handler();
    ipcRenderer.on("jide:logged-out", listener);
    return () => ipcRenderer.removeListener("jide:logged-out", listener);
  },
  onNotice: (handler) => subscribe("jide:notice", handler),
  onOpenExercise: (handler) => subscribe("jide:open-exercise", handler),
  onOpenPreview: (handler) => subscribe("jide:open-preview", handler),
  previewInfo: () => ipcRenderer.invoke("jide:preview-info"),
  previewSwitchMode: (mode) => ipcRenderer.invoke("jide:preview-switch-mode", mode),
  previewClose: () => ipcRenderer.invoke("jide:preview-close"),
  notifyAppReady: () => ipcRenderer.send("jide:app-ready"),
  handIn: (id, testSummary) => ipcRenderer.invoke("jide:hand-in", id, testSummary),
  compile: (id, files) => ipcRenderer.invoke("jide:compile", id, files),
  outline: (id, files) => ipcRenderer.invoke("jide:outline", id, files),
  classPositionsGet: (id) => ipcRenderer.invoke("jide:class-positions-get", id),
  classPositionsSet: (id, positions) => ipcRenderer.invoke("jide:class-positions-set", id, positions),
  run: (id, files, activeFile) => ipcRenderer.invoke("jide:run", id, files, activeFile),
  test: (id, files) => ipcRenderer.invoke("jide:test", id, files),
  reportEnv: (exerciseId) => ipcRenderer.invoke("jide:report-env", exerciseId),
  reportSave: (defaultName, text) => ipcRenderer.invoke("jide:report-save", defaultName, text),
  reportCopy: (text) => ipcRenderer.invoke("jide:report-copy", text),
  stopRun: () => ipcRenderer.send("jide:run-stop"),
  sendInput: (text) => ipcRenderer.send("jide:run-input", text),
  onRunEvent: (handler) => {
    const listener = (_e: Electron.IpcRendererEvent, ev: Parameters<typeof handler>[0]): void => handler(ev);
    ipcRenderer.on("jide:run-event", listener);
    return () => ipcRenderer.removeListener("jide:run-event", listener);
  },
  bench: {
    new: (req) => ipcRenderer.invoke("jide:bench-new", req),
    call: (req) => ipcRenderer.invoke("jide:bench-call", req),
    inspect: (ref) => ipcRenderer.invoke("jide:bench-inspect", ref),
    statics: (req) => ipcRenderer.invoke("jide:bench-statics", req),
    keep: (ref, name) => ipcRenderer.invoke("jide:bench-keep", ref, name),
    remove: (name) => ipcRenderer.invoke("jide:bench-remove", name),
    stop: (silent) => ipcRenderer.send("jide:bench-stop", silent === true),
    getState: () => ipcRenderer.invoke("jide:bench-state"),
    onEvent: (handler) => subscribe("jide:bench-event", handler)
  },
  debug: {
    breakpointsGet: (exerciseId) => ipcRenderer.invoke("jide:debug-breakpoints-get", exerciseId),
    breakpointsSet: (exerciseId, file, lines, live) => ipcRenderer.invoke("jide:debug-breakpoints-set", exerciseId, file, lines, live),
    control: (op) => ipcRenderer.send("jide:debug-control", op),
    variables: (frame) => ipcRenderer.invoke("jide:debug-variables", frame),
    expand: (ref, offset) => ipcRenderer.invoke("jide:debug-expand", ref, offset),
    onEvent: (handler) => subscribe("jide:debug-event", handler)
  },
  onFlushRequest: (handler) => {
    ipcRenderer.on("jide:flush-request", () => {
      void handler()
        .catch(() => undefined)
        .finally(() => ipcRenderer.send("jide:flush-done"));
    });
  }
};

contextBridge.exposeInMainWorld("jide", api);
