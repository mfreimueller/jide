import type { Diagnostic } from "../shared-types/api";
import { objectNameError } from "../shared-types/bench-names";
import type {
  BenchCallRequest,
  BenchCallResult,
  BenchEvent,
  BenchExceptionInfo,
  BenchFail,
  BenchField,
  BenchFiles,
  BenchInspectResult,
  BenchNewRequest,
  BenchNewResult,
  BenchObject,
  BenchResult,
  BenchState,
  BenchValue
} from "../shared-types/bench";
import type { ConsoleOp } from "../shared-types/panel-messages";
import {
  MSG_BENCH_CODE_CHANGED,
  MSG_BENCH_EXITED,
  MSG_BENCH_OUTPUT_LIMIT,
  MSG_BENCH_STOPPED,
  echoCall,
  echoNew,
  exceptionLine,
  exceptionWhere,
  resultNew,
  resultValue
} from "./bench-echo";
import type { AgentLink, AgentResponse, LinkHooks } from "./bench-link";
import { OutputBatcher } from "./output";

export const MSG_PROGRAM_RUNNING = "Es läuft bereits ein Programm.";
export const MSG_BENCH_BUSY =
  "Der Objektbank-Prozess ist gerade beschäftigt. Bitte warte, bis der laufende Aufruf fertig ist (oder klicke auf Stopp).";
export const MSG_BENCH_GONE = "Die Objektbank wurde beendet.";
export const MSG_BENCH_EMPTY = "Die Objektbank ist leer.";
const MSG_HAS_ERRORS = "Dein Programm enthält noch Fehler – schau unter Probleme.";

export type StartResult =
  | { ok: true; link: AgentLink; /** The files the JVM was compiled from (normalised: every file of the exercise). */ files: { path: string; content: string }[] }
  | { ok: false; message: string; diagnostics?: Diagnostic[] };

export interface SessionDeps {
  /** Compiles the files into a fresh directory and starts the bench JVM (removes the directory when it ends or fails). */
  start(req: BenchFiles, hooks: LinkHooks): Promise<StartResult>;
  emit(event: BenchEvent): void;
}

function fail(message: string, extra?: Partial<BenchFail>): BenchFail {
  return { ok: false, message, ...extra };
}

function sameFiles(a: Map<string, string>, b: { path: string; content: string }[]): boolean {
  if (a.size !== b.length) return false;
  return b.every((f) => a.get(f.path) === f.content);
}

/**
 * The object bench of the open exercise (T75): one bench JVM with named objects, started with the first bench
 * action. All lifecycle rules live here; the JVM itself sits behind `AgentLink`.
 */
export class BenchSession {
  private link: AgentLink | undefined;
  private exerciseId: string | null = null;
  private objects: BenchObject[] = [];
  /** Class name of every handle we know (returned objects, inspector children) until the bench is cleared. */
  private refClasses = new Map<number, string>();
  private startFiles = new Map<string, string>();
  private busy = false;
  /** Identifies the action that set `busy`; ending the bench makes older actions' claims void. */
  private busyToken = 0;
  private programRunning = false;
  /** Bumped whenever a JVM is started or ended: events of an older JVM are ignored. */
  private generation = 0;
  private batcher: OutputBatcher | undefined;
  private limitHit = false;
  private exitWaiters: (() => void)[] = [];
  /** The Konsole accepts input for a running call. */
  private inputOpen = false;

  constructor(
    private readonly deps: SessionDeps,
    private readonly inputOpenMs = 400
  ) {}

  state(): BenchState {
    return {
      exerciseId: this.exerciseId,
      alive: this.link !== undefined,
      busy: this.busy,
      programRunning: this.programRunning,
      objects: this.objects.map((o) => ({ ...o }))
    };
  }

  // ---------- actions ----------

  async newObject(req: BenchNewRequest): Promise<BenchNewResult> {
    const nameError = objectNameError(req.name, this.objects.map((o) => o.name));
    if (nameError) return fail(nameError);
    const msg = {
      op: "new",
      class: req.className,
      paramTypes: req.paramTypes,
      paramNames: req.paramNames,
      args: req.args
    };
    return this.withAgent(req, true, async (link, gen) => {
      const r = await this.exchange(link, gen, msg, echoNew(req.className, req.argTexts));
      if (!r.ok) return r.fail;
      const value = r.response["value"] as BenchValue | undefined;
      if (!value || value.kind !== "ref") return this.internalError(gen);
      const obj: BenchObject = { name: req.name, ref: value.ref, className: value.className };
      this.objects.push(obj);
      this.refClasses.set(value.ref, value.className);
      this.writeConsole([{ op: "result", text: resultNew(req.name) }]);
      return { ok: true, name: obj.name, ref: obj.ref, className: obj.className } as BenchNewResult;
    });
  }

  async call(req: BenchCallRequest): Promise<BenchCallResult> {
    let msg: Record<string, unknown>;
    let targetText: string;
    const common = { method: req.method, paramTypes: req.paramTypes, paramNames: req.paramNames, args: req.args };
    if ("object" in req.target) {
      const name = req.target.object;
      const found = this.objects.find((o) => o.name === name);
      if (!found) return fail(`Das Objekt „${name}“ gibt es nicht (mehr).`);
      msg = { op: "call", ref: found.ref, ...common };
      targetText = name;
    } else {
      msg = { op: "call", class: req.target.className, ...common };
      targetText = req.target.className;
    }
    return this.withAgent(req, true, async (link, gen) => {
      const r = await this.exchange(link, gen, msg, echoCall(targetText, req.method, req.argTexts));
      if (!r.ok) return r.fail;
      const value = r.response["value"] as BenchValue | undefined;
      if (value?.kind === "ref") this.refClasses.set(value.ref, value.className);
      const line = resultValue(value);
      if (line !== undefined) this.writeConsole([{ op: "result", text: line }]);
      return (value ? { ok: true, value } : { ok: true }) as BenchCallResult;
    });
  }

  async inspect(ref: number): Promise<BenchInspectResult> {
    if (!this.link) return fail(MSG_BENCH_EMPTY);
    return this.withAgent(undefined, false, async (link, gen) => {
      const r = await this.ask(link, gen, { op: "inspect", ref });
      if (!r.ok) return r.fail;
      return this.fieldsResult(r.response);
    });
  }

  async statics(req: BenchFiles & { className: string }): Promise<BenchInspectResult> {
    return this.withAgent(req, true, async (link, gen) => {
      const r = await this.ask(link, gen, { op: "statics", class: req.className });
      if (!r.ok) return r.fail;
      return this.fieldsResult(r.response);
    });
  }

  /** "Auf Objektbank legen". */
  keep(ref: number, name: string): BenchNewResult {
    if (!this.link) return fail(MSG_BENCH_EMPTY);
    const className = this.refClasses.get(ref);
    if (className === undefined) return fail("Dieses Objekt gibt es nicht (mehr).");
    const nameError = objectNameError(name, this.objects.map((o) => o.name));
    if (nameError) return fail(nameError);
    this.objects.push({ name, ref, className });
    this.pushState();
    return { ok: true, name, ref, className };
  }

  async remove(name: string): Promise<BenchResult> {
    const i = this.objects.findIndex((o) => o.name === name);
    if (i < 0) return fail(`Das Objekt „${name}“ gibt es nicht (mehr).`);
    const [obj] = this.objects.splice(i, 1);
    this.pushState();
    // drop the handle unless the same object is still on the bench under another name; skipped while a call runs
    if (obj && this.link && !this.busy && !this.objects.some((o) => o.ref === obj.ref)) {
      this.refClasses.delete(obj.ref);
      this.link.request({ op: "release", refs: [obj.ref] }).catch(() => undefined);
    }
    return { ok: true };
  }

  // ---------- lifecycle ----------

  /** Stopp: ends the JVM and clears the bench. `silent`: no Konsole note (leaving the exercise). */
  stop(silent = false): void {
    if (!this.link) return;
    this.end();
    if (!silent) this.writeConsole([{ op: "system", text: MSG_BENCH_STOPPED }]);
  }

  /** Ausführen starts a program: the bench goes away without a note (the Konsole is cleared anyway). */
  clearForRun(): void {
    this.end();
  }

  /** The app quits or the window closes. */
  dispose(): void {
    this.end();
  }

  setProgramRunning(running: boolean): void {
    if (this.programRunning === running) return;
    this.programRunning = running;
    this.pushState();
  }

  /**
   * A live compile finished (`files`: every file of the exercise as compiled). A successful one with other contents than
   * the bench was started with clears the bench.
   */
  onCompiled(exerciseId: string, files: { path: string; content: string }[], success: boolean): void {
    if (!this.link || exerciseId !== this.exerciseId || !success) return;
    if (sameFiles(this.startFiles, files)) return;
    this.end();
    this.writeConsole([{ op: "system", text: MSG_BENCH_CODE_CHANGED }]);
  }

  /** stdin of the Konsole goes to the bench JVM (while a call waits for input). */
  writeInput(text: string): void {
    this.link?.writeInput(text);
  }

  get alive(): boolean {
    return this.link !== undefined;
  }

  // ---------- internals ----------

  private pushState(): void {
    this.deps.emit({ kind: "state", state: this.state() });
  }

  private writeConsole(ops: ConsoleOp[]): void {
    this.deps.emit({ kind: "console", ops });
  }

  /** Drops the JVM and everything of the bench. */
  private end(): void {
    const link = this.link;
    if (!link && this.objects.length === 0 && !this.busy) return;
    if (this.inputOpen) {
      this.inputOpen = false;
      this.writeConsole([{ op: "running", running: false }]);
    }
    this.generation++;
    this.link = undefined;
    this.objects = [];
    this.refClasses.clear();
    this.busy = false;
    this.busyToken++;
    this.exerciseId = null;
    this.batcher?.finish();
    this.batcher = undefined;
    link?.kill();
    this.pushState();
  }

  /** The JVM ended by itself (System.exit, crash, output limit). */
  private onExit(gen: number): void {
    if (gen !== this.generation) return;
    this.batcher?.finish();
    const text = this.limitHit ? MSG_BENCH_OUTPUT_LIMIT : MSG_BENCH_EXITED;
    this.limitHit = false;
    this.end();
    this.writeConsole([{ op: "system", text }]);
    const waiters = this.exitWaiters.splice(0);
    for (const w of waiters) w();
  }

  /** Common frame of every action: refusals, lazy start, busy flag. `files` = undefined: needs a running JVM. */
  private async withAgent<T extends BenchFail | { ok: true }>(
    files: BenchFiles | undefined,
    mayStart: boolean,
    fn: (link: AgentLink, gen: number) => Promise<T>
  ): Promise<T | BenchFail> {
    if (this.programRunning) return fail(MSG_PROGRAM_RUNNING);
    if (this.busy) return fail(MSG_BENCH_BUSY);
    if (files && this.link && this.exerciseId !== files.exerciseId) this.end(); // another exercise
    this.busy = true;
    const token = ++this.busyToken;
    this.pushState();
    try {
      if (!this.link) {
        if (!files || !mayStart) return fail(MSG_BENCH_EMPTY);
        const started = await this.startJvm(files);
        if (!started.ok) return started;
      }
      const link = this.link;
      if (!link) return fail(MSG_BENCH_GONE);
      return await fn(link, this.generation);
    } finally {
      if (token === this.busyToken) {
        this.busy = false;
        this.pushState();
      }
    }
  }

  private async startJvm(files: BenchFiles): Promise<{ ok: true } | BenchFail> {
    const gen = ++this.generation;
    this.limitHit = false;
    this.newBatcher(gen);
    const hooks: LinkHooks = {
      onOutput: (stream, data) => {
        if (gen === this.generation) this.batcher?.push(stream, data);
      },
      onExit: () => this.onExit(gen)
    };
    let r: StartResult;
    try {
      r = await this.deps.start(files, hooks);
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Die Objektbank konnte nicht gestartet werden.");
    }
    if (!r.ok) {
      this.batcher = undefined;
      if (r.diagnostics) return fail(MSG_HAS_ERRORS, { diagnostics: r.diagnostics });
      return fail(r.message, r.diagnostics ? { diagnostics: r.diagnostics } : undefined);
    }
    if (gen !== this.generation) {
      // stopped while starting
      r.link.kill();
      return fail(MSG_BENCH_GONE);
    }
    this.link = r.link;
    this.exerciseId = files.exerciseId;
    this.startFiles = new Map(r.files.map((f) => [f.path, f.content]));
    return { ok: true };
  }

  private newBatcher(gen: number): void {
    this.batcher?.finish();
    this.batcher = new OutputBatcher(
      (chunks) => {
        if (gen === this.generation) this.writeConsole(chunks.map((c) => ({ op: "output", stream: c.stream, text: c.text })));
      },
      () => {
        if (gen !== this.generation) return;
        this.limitHit = true;
        this.link?.kill();
      }
    );
  }

  /** A request with Konsole echo: `▶` line, the call (its output follows), then the caller writes the result line. */
  private async exchange(
    link: AgentLink,
    gen: number,
    msg: Record<string, unknown>,
    echo: string
  ): Promise<{ ok: true; response: AgentResponse } | { ok: false; fail: BenchFail }> {
    this.newBatcher(gen);
    this.writeConsole([{ op: "system", text: echo }]);
    return this.ask(link, gen, msg, true);
  }

  private async ask(
    link: AgentLink,
    gen: number,
    msg: Record<string, unknown>,
    echoed = false
  ): Promise<{ ok: true; response: AgentResponse } | { ok: false; fail: BenchFail }> {
    let response: AgentResponse;
    // A call that takes a while may wait for input: from then on the Konsole accepts typing (stdin goes to the JVM).
    const inputTimer = setTimeout(() => {
      if (gen !== this.generation) return;
      this.inputOpen = true;
      this.writeConsole([{ op: "running", running: true }]);
    }, this.inputOpenMs);
    try {
      response = await link.request(msg);
    } catch {
      // The JVM is gone: wait until the exit has been handled (it writes the note), then report.
      if (gen === this.generation) await this.waitForExit(link);
      this.closeInput(gen);
      return { ok: false, fail: fail(MSG_BENCH_GONE) };
    } finally {
      clearTimeout(inputTimer);
    }
    this.closeInput(gen);
    if (gen !== this.generation) return { ok: false, fail: fail(MSG_BENCH_GONE) };
    this.batcher?.flushNow(); // the output of the call comes before its result
    if (response.ok) return { ok: true, response };
    const f = this.errorResult(response);
    if (echoed) this.writeConsole(this.errorOps(f));
    return { ok: false, fail: f };
  }

  private closeInput(gen: number): void {
    if (!this.inputOpen) return;
    this.inputOpen = false;
    if (gen === this.generation) this.writeConsole([{ op: "running", running: false }]);
  }

  private waitForExit(link: AgentLink): Promise<void> {
    link.kill();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, 2000);
      this.exitWaiters.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }

  private errorResult(r: AgentResponse): BenchFail {
    if (r["error"] === "exception") {
      const exception: BenchExceptionInfo = {
        exception: String(r["exception"] ?? "Exception"),
        message: typeof r["message"] === "string" ? r["message"] : ""
      };
      if (typeof r["file"] === "string" && typeof r["line"] === "number") {
        exception.file = r["file"];
        exception.line = r["line"];
        if (typeof r["frameClass"] === "string") exception.frameClass = r["frameClass"];
        if (typeof r["frameMethod"] === "string") exception.frameMethod = r["frameMethod"];
      }
      return fail(exceptionLine(exception), { exception });
    }
    return fail(typeof r["message"] === "string" ? r["message"] : "Unbekannter Fehler der Objektbank.");
  }

  private errorOps(f: BenchFail): ConsoleOp[] {
    if (!f.exception) return [{ op: "error", text: `✕ ${f.message}` }];
    const ops: ConsoleOp[] = [{ op: "error", text: f.message }];
    const where = exceptionWhere(f.exception);
    if (where) ops.push({ op: "error", text: where });
    return ops;
  }

  private fieldsResult(r: AgentResponse): BenchInspectResult {
    const fields = (Array.isArray(r["fields"]) ? r["fields"] : []) as BenchField[];
    for (const f of fields) if (f.value?.kind === "ref") this.refClasses.set(f.value.ref, f.value.className);
    return { ok: true, className: String(r["className"] ?? ""), fields };
  }

  private internalError(gen: number): BenchFail {
    return fail(gen === this.generation ? "Unerwartete Antwort der Objektbank." : MSG_BENCH_GONE);
  }
}
