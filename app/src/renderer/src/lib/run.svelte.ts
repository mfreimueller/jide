import type { RunEndReason, RunEvent } from "../../../shared-types/api";
import { ConsoleTerm } from "./console-term";
import { DebugController } from "./debug.svelte";
import { eventLog } from "./event-log";
import type { LiveCompiler } from "./problems.svelte";
import type { EditorSession } from "./session.svelte";
import { t } from "./translate";

export type RunState = "idle" | "starting" | "running";

export const MSG_HAS_ERRORS = (): string => t("ui.run.hasErrors");
export const MSG_OUTPUT_LIMIT = (): string => t("ui.run.outputLimit");

export function endMessage(reason: RunEndReason, code: number | null): string {
  if (reason === "stopped") return t("ui.run.stopped");
  if (code === 0) return t("ui.run.ended");
  return t("ui.run.endedError", { code: code ?? "?" });
}

/** Ausführen / Stopp: starts the program through the main process and feeds the console. */
export class RunController {
  state = $state<RunState>("idle");
  readonly console: ConsoleTerm;
  /** objectBench: the bench JVM is running (Stopp ends it). */
  benchAlive = $state(false);
  /** Debugger state of the running program (M23). */
  readonly debug = new DebugController();

  private unsubscribe: () => void;
  private unsubscribeBench: () => void;
  private disposed = false;

  constructor(
    private readonly session: EditorSession,
    private readonly problems: LiveCompiler,
    private readonly exerciseId: string,
    private readonly mainFile: string | undefined,
    private readonly showTab: (tab: "Konsole" | "Probleme") => void
  ) {
    this.debug.bindExercise(exerciseId);
    session.onFileEdited = (path) => this.debug.fileEdited(path);
    this.console = new ConsoleTerm(
      () => session.files.map((f) => ({ path: f.path, lineCount: session.lineCount(f.path) })),
      (path, line) => session.openAt(path, line)
    );
    this.console.onInputLine((line) => window.jide.sendInput(line));
    this.unsubscribe = window.jide.onRunEvent((e) => this.onEvent(e));
    // The object bench writes its echo and output into this Konsole (main sends the lines; detached Konsoles get them via onOp).
    this.unsubscribeBench = window.jide.bench.onEvent((e) => {
      if (e.kind === "console") this.console.writeOps(e.ops);
      else if (e.state.exerciseId === this.exerciseId || !e.state.alive) this.benchAlive = e.state.alive && e.state.exerciseId === this.exerciseId;
    });
  }

  async start(): Promise<void> {
    if (this.state !== "idle" || this.mainFile === undefined) return;
    eventLog.add("Ausführen gedrückt");
    this.state = "starting";
    this.console.clear(); // each run starts with an empty console
    this.showTab("Konsole");
    try {
      await this.session.flush();
      const res = await window.jide.run(this.exerciseId, this.session.fileContents(), this.session.active);
      if (!res.ok) {
        this.console.writeError(res.message);
        this.state = "idle";
        return;
      }
      if (this.disposed) {
        if (res.started) window.jide.stopRun(); // left the exercise while it was starting
        return;
      }
      this.problems.setFromRun(res.diagnostics);
      if (res.started) this.debug.runStarted(res.runId, res.debug);
      if (!res.started) {
        this.console.writeError(MSG_HAS_ERRORS());
        this.showTab("Probleme");
        this.state = "idle";
      }
      // started: the "started" event switches to "running"
    } catch {
      this.console.writeError(t("ui.run.startFailed"));
      this.state = "idle";
    }
  }

  /** Ends the running program or, for an objectBench exercise, the bench JVM. */
  stop(): void {
    if (this.state === "running") window.jide.stopRun();
    else if (this.benchAlive) window.jide.bench.stop();
  }

  clear(): void {
    this.console.clear();
  }

  private onEvent(e: RunEvent): void {
    if (e.kind === "started") {
      this.state = "running";
      this.console.setRunning(true);
      this.console.writeSystem(t("ui.run.running", { file: this.mainFile ?? "" }));
      this.console.focus();
    } else if (e.kind === "output") {
      for (const c of e.chunks) this.console.writeOutput(c.stream, c.text);
    } else if (e.kind === "console") {
      this.console.writeOps(e.ops); // notes of the app, e.g. the debugger could not start (M23)
    } else {
      this.console.setRunning(false);
      this.debug.runEnded(e.runId);
      if (e.reason === "failed") this.console.writeError(e.message ?? t("ui.run.startFailed"));
      else if (e.reason === "output-limit") this.console.writeError(MSG_OUTPUT_LIMIT());
      else this.console.writeSystem(endMessage(e.reason, e.code));
      this.state = "idle";
    }
  }

  /** Leaving the exercise: kill a running program. */
  dispose(): void {
    this.disposed = true;
    this.unsubscribe();
    this.unsubscribeBench();
    this.debug.dispose();
    window.jide.stopRun();
    window.jide.bench.stop(true);
    this.console.dispose();
  }
}
