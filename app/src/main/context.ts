import { join } from "node:path";
import { app, BrowserWindow } from "electron";
import { ApiClient, SESSION_EXPIRED_MESSAGE } from "./api-client";
import { currentLang } from "./i18n";
import { HandInLog } from "./handin-log";
import { OnlineSource } from "./online-source";
import { ExamSource } from "./exam-source";
import { examMode, examStudentName } from "./exam-state";
import { broadcastSaveStatus } from "./save-status";
import { PackageCache } from "./package-cache";
import { SessionStore } from "./session-store";
import { CompositeSource } from "./composite-source";
import { ScratchStore } from "./scratch";
import { accountKey, HiddenStore } from "./hidden-store";
import { ClassPositionStore } from "./class-positions-store";
import { BreakpointStore } from "./breakpoint-store";
import { LocalSource, type ExerciseSource } from "./source";

// Set by electron-vite `define` (see electron.vite.config.ts).
declare const __JIDE_API_URL__: string | undefined;

const DEFAULT_API_URL = "http://localhost:3000";

/**
 * API base URL: fixed at build time. Only an unpackaged app (dev, e2e) may override it at runtime,
 * so an installed app can never be redirected through its environment.
 */
export function apiUrl(): string {
  const override = process.env["JIDE_API_URL"];
  if (!app.isPackaged && override) return override;
  return (typeof __JIDE_API_URL__ === "string" && __JIDE_API_URL__) || DEFAULT_API_URL;
}

export interface MainContext {
  source: ExerciseSource;
  handIns: HandInLog;
  /** Online mode only. */
  session?: { store: SessionStore; api: ApiClient };
  /** Scratch programs (online and local mode, never in exam mode). */
  scratch?: ScratchStore;
  /** Which exercises the student hid or showed by hand (online and local mode, never in exam mode). */
  hidden?: HiddenStore;
  /** Positions of the class boxes of the diagram (objectBench exercises); same scope as `hidden`. */
  positions?: ClassPositionStore;
  /** Breakpoints of the debugger (M23). Always present; in exam mode kept in memory only. */
  breakpoints: BreakpointStore;
}

let ctx: MainContext | undefined;

/**
 * Chooses the exercise source: `exercises/` of the exam folder in exam mode, a local folder if
 * JIDE_EXERCISES_DIR is set, otherwise the backend.
 */
export function context(): MainContext {
  if (ctx) return ctx;
  const userData = app.getPath("userData");
  const exam = examMode();
  // Exam mode: hand-in times come from the hand-in drive (ExamSource.prepareWorkspace), never from an earlier run.
  const handIns = new HandInLog(exam ? null : join(userData, "handins.json"));
  // Breakpoints: only on this laptop, never in a hand-in; exam mode keeps them in memory (userData is a temp folder there).
  const breakpointsFile = exam ? null : join(userData, "breakpoints.json");
  if (exam?.config) {
    const source = new ExamSource(exam.exercisesDir, {
      handInPath: exam.config.handInPath,
      getName: examStudentName,
      onReport: broadcastSaveStatus
    });
    ctx = { source, handIns, breakpoints: new BreakpointStore(null, () => "exam") };
    return ctx;
  }
  const dir = exam ? exam.exercisesDir : process.env["JIDE_EXERCISES_DIR"];
  if (dir) {
    // Exam mode with a broken exam.json has no config: still no Scratch there.
    if (exam) {
      ctx = { source: new LocalSource(dir), handIns, breakpoints: new BreakpointStore(null, () => "exam") };
      return ctx;
    }
    const scratch = new ScratchStore(join(userData, "scratch"));
    const hidden = new HiddenStore(join(userData, "hidden.json"), () => accountKey(apiUrl(), undefined));
    const positions = new ClassPositionStore(join(userData, "class-positions.json"), () => accountKey(apiUrl(), undefined));
    const breakpoints = new BreakpointStore(breakpointsFile, () => accountKey(apiUrl(), undefined));
    ctx = { source: new CompositeSource(new LocalSource(dir), scratch), handIns, scratch, hidden, positions, breakpoints };
    return ctx;
  }
  const store = new SessionStore(join(userData, "session.json"));
  const api = new ApiClient({
    baseUrl: apiUrl(),
    getCode: () => store.get()?.code,
    getLang: currentLang,
    onUnauthorized: () => {
      store.clear();
      for (const w of BrowserWindow.getAllWindows()) {
        if (!w.isDestroyed()) w.webContents.send("jide:session-expired", SESSION_EXPIRED_MESSAGE());
      }
    }
  });
  const scratch = new ScratchStore(join(userData, "scratch"));
  const source = new CompositeSource(new OnlineSource(api, new PackageCache(join(userData, "cache"))), scratch);
  const hidden = new HiddenStore(join(userData, "hidden.json"), () => accountKey(apiUrl(), store.get()?.code));
  const positions = new ClassPositionStore(join(userData, "class-positions.json"), () => accountKey(apiUrl(), store.get()?.code));
  const breakpoints = new BreakpointStore(breakpointsFile, () => accountKey(apiUrl(), store.get()?.code));
  ctx = { source, handIns, session: { store, api }, scratch, hidden, positions, breakpoints };
  return ctx;
}
