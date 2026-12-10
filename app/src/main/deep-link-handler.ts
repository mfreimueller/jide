import { app, BrowserWindow, ipcMain } from "electron";
import type { AppNotice } from "../shared-types/api";
import { parseDeepLink, practiceInsecure } from "./deep-link";
import { runPreviewFlow } from "./preview-flow";
import { previewStore } from "./preview";
import { apiUrl, context } from "./context";
import { examMode } from "./exam-state";
import { runPracticeFlow } from "./practice-flow";
import { MSG_OFFLINE } from "./practice-import";

let mainWindow: BrowserWindow | undefined;
// Creates the main window when a link arrives while none is open (macOS keeps running without windows).
let openMainWindow: (() => void) | undefined;
// The renderer subscribes to notices once its App is mounted ("jide:app-ready"); links wait until then.
let rendererReady = false;
const pending: string[] = [];

// Notices for the first page that becomes ready after the start (shown once per start).
const startupNotices: AppNotice[] = [];

/** Queues a notice for the first main window page that signals "jide:app-ready". */
export function queueStartupNotice(notice: AppNotice): void {
  startupNotices.push(notice);
}

/** Shows a short message in the page (the App toast), never a native dialog. */
export function pushNotice(win: BrowserWindow, notice: AppNotice): void {
  if (!win.isDestroyed()) win.webContents.send("jide:notice", notice);
}

// Links are handled one after another, never in parallel.
let chain: Promise<void> = Promise.resolve();

async function runLink(raw: string, win: BrowserWindow): Promise<void> {
  const link = parseDeepLink(raw);
  if (link.kind === "preview") {
    // No sign-in, no context(): works in local JIDE_EXERCISES_DIR mode too and never touches the session.
    const out = await runPreviewFlow(link, { examMode: Boolean(examMode()), apiUrl, store: previewStore() });
    if (win.isDestroyed()) return;
    if (out.kind === "notice") pushNotice(win, out.notice);
    else win.webContents.send("jide:open-preview", out.info);
    return;
  }
  const ctx = context();
  const api = ctx.session?.api;
  const out = await runPracticeFlow(raw, {
    examMode: Boolean(examMode()),
    signedIn: Boolean(ctx.session?.store.get()),
    scratch: ctx.scratch,
    fetchHosts: () => (api ? api.practiceHosts() : Promise.resolve([])),
    onLoading: (notice) => pushNotice(win, notice),
    insecure: practiceInsecure()
  });
  if (win.isDestroyed()) return;
  if (out.kind === "notice") pushNotice(win, out.notice);
  else win.webContents.send("jide:open-exercise", out.id);
}

/**
 * Handles one link (links run one after another, never in parallel): see `runPracticeFlow` for the order.
 * The renderer then opens the exercise ("jide:open-exercise").
 */
export function dispatchDeepLink(raw: string, win: BrowserWindow): Promise<void> {
  chain = chain.then(() => runLink(raw, win)).catch(() => {
    if (!win.isDestroyed()) pushNotice(win, { kind: "error", text: MSG_OFFLINE() });
  });
  return chain;
}

/** Brings the main window to the front (restores it when minimized). */
export function focusMainWindow(): void {
  const win = mainWindow;
  if (!win || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

/** A link arrived (start argv, `second-instance`, `open-url`): handled now, or queued until the page is ready. */
export function receiveDeepLink(raw: string): void {
  if ((!mainWindow || mainWindow.isDestroyed()) && openMainWindow && app.isReady()) openMainWindow();
  focusMainWindow();
  if (mainWindow && !mainWindow.isDestroyed() && rendererReady) dispatchDeepLink(raw, mainWindow);
  else pending.push(raw);
}

/** How to open a new main window; set once the app is ready. */
export function setMainWindowOpener(open: () => void): void {
  openMainWindow = open;
}

/** The main window was created; its page signals readiness with "jide:app-ready". */
export function attachMainWindow(win: BrowserWindow): void {
  mainWindow = win;
  rendererReady = false;
  const contents = win.webContents;
  const onReady = (e: Electron.IpcMainEvent): void => {
    if (e.sender !== contents || win.isDestroyed()) return;
    rendererReady = true;
    for (const notice of startupNotices.splice(0)) pushNotice(win, notice);
    for (const raw of pending.splice(0)) dispatchDeepLink(raw, win);
  };
  ipcMain.on("jide:app-ready", onReady);
  win.on("closed", () => {
    ipcMain.removeListener("jide:app-ready", onReady);
    if (mainWindow === win) mainWindow = undefined;
  });
}

/** Top level, before `ready`: macOS delivers links through `open-url`, also while the app is starting. */
export function listenForOpenUrl(): void {
  app.on("open-url", (event, url) => {
    event.preventDefault();
    receiveDeepLink(url);
  });
}
