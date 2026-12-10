import { currentLang, t } from "./i18n";
import { randomBytes } from "node:crypto";
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve, sep } from "node:path";
import {
  ExerciseError,
  loadExercise,
  MAX_PACKAGE_BYTES,
  openWorkspace,
  readExerciseZip,
  resetFile,
  saveFile,
  type Exercise,
  type PreviewPayload
} from "@jide/shared";
import type { OpenedExercise, PreviewInfo, PreviewMode } from "../shared-types/api";

/**
 * Teacher preview ("In J;DE testen", M21 stage C). Electron-free and unit-tested.
 *
 * One preview at a time, kept in a temporary folder `<tmp>/jide-preview-<random>/`:
 *   pkg/   the student package as delivered (exercise.yaml, files/, aufgabe.md, tests.yaml, harness/, resources/)
 *   work/  the editable files (`openWorkspace` layout), the only place edits ever go
 *   owner.pid  who made the folder, so a later start only removes leftovers of dead processes
 * The preview has its own exercise id (`preview_<random>`: real ids are `[a-z0-9-]`, so it never clashes with one).
 * It is not in any source: it is never listed, handed in, synced, hidden or graded, and the stores that
 * persist things per exercise id keep preview ids in memory only (breakpoint-store, class-positions-store).
 */

export const PREVIEW_ID_PREFIX = "preview_";
export const PREVIEW_DIR_PREFIX = "jide-preview-";
const OWNER_FILE = "owner.pid";
/** A folder without owner.pid younger than this may still be being created by another instance. */
const FRESH_MS = 60_000;

export function isPreviewId(id: unknown): id is string {
  return typeof id === "string" && id.startsWith(PREVIEW_ID_PREFIX);
}

export type PreviewResult<T = unknown> = ({ ok: true } & T) | { ok: false; message: string };

interface Current {
  id: string;
  title: string;
  createdAt: string;
  mode: PreviewMode;
  root: string;
  workDir: string;
  exercise: Exercise;
  solution: Map<string, string>;
}

function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === "EPERM";
  }
}

function wellFormed(p: unknown): p is PreviewPayload {
  if (!p || typeof p !== "object") return false;
  const o = p as Record<string, unknown>;
  return (
    typeof o["title"] === "string" &&
    typeof o["package"] === "string" &&
    Array.isArray(o["solution"]) &&
    o["solution"].every((f) => !!f && typeof f === "object" && typeof (f as Record<string, unknown>)["path"] === "string" && typeof (f as Record<string, unknown>)["content"] === "string")
  );
}

export class PreviewStore {
  private cur: Current | undefined;
  private queue: Promise<unknown> = Promise.resolve();
  private listeners: Array<() => void> = [];

  constructor(
    private readonly base: string = tmpdir(),
    private readonly now: () => Date = () => new Date(),
    private readonly pid: number = process.pid
  ) {}

  /** Changes must not overlap (two quick links, or a switch while closing). */
  private serial<T>(job: () => Promise<T>): Promise<T> {
    const run = this.queue.then(job, job);
    this.queue = run.catch(() => undefined);
    return run;
  }

  /** Called when a preview opens or closes (the app menu disables "Speichern unter …" while one is open). */
  onChange(fn: () => void): void {
    this.listeners.push(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  info(): PreviewInfo | null {
    const c = this.cur;
    return c ? { id: c.id, title: c.title, createdAt: c.createdAt, mode: c.mode } : null;
  }

  /** The preview's exercise for run / test / compile / debug; undefined for any other id. */
  find(id: unknown): Exercise | undefined {
    return this.cur && id === this.cur.id ? this.cur.exercise : undefined;
  }

  /**
   * Unpacks a fetched preview and makes it the open one (opened on the Musterlösung); the previous preview and its
   * folder are removed only once the new one is ready. Package validation and zip-slip checks are the ones of every
   * other import (`readExerciseZip`).
   */
  open(payload: unknown): Promise<PreviewResult<{ info: PreviewInfo }>> {
    return this.serial(async () => {
      if (!wellFormed(payload)) return { ok: false, message: t("msg.packageInvalid") };
      const bytes = new Uint8Array(Buffer.from(payload.package, "base64"));
      if (bytes.byteLength > MAX_PACKAGE_BYTES) return { ok: false, message: t("msg.fileTooBig", { mb: MAX_PACKAGE_BYTES / 1024 / 1024 }) };
      let root: string | undefined;
      try {
        const pkg = await readExerciseZip(bytes);
        root = await mkdtemp(join(this.base, PREVIEW_DIR_PREFIX));
        await writeFile(join(root, OWNER_FILE), String(this.pid), "utf8");
        const pkgDir = join(root, "pkg");
        for (const [rel, data] of pkg.files) {
          const target = resolve(pkgDir, rel);
          if (!target.startsWith(resolve(pkgDir) + sep)) throw new ExerciseError("package.badPath", { name: rel });
          await mkdir(join(target, ".."), { recursive: true });
          await writeFile(target, data);
        }
        const loaded = await loadExercise(pkgDir);
        const id = PREVIEW_ID_PREFIX + randomBytes(6).toString("hex");
        const solution = new Map(payload.solution.map((f) => [f.path, f.content] as const));
        const next: Current = {
          id,
          title: payload.title.trim() || loaded.title,
          createdAt: this.now().toISOString(),
          mode: "solution",
          root,
          workDir: join(root, "work"),
          exercise: { ...loaded, id },
          solution
        };
        await this.materialize(next);
        const old = this.cur;
        this.cur = next;
        if (old) await rm(old.root, { recursive: true, force: true });
        this.changed();
        return { ok: true, info: this.info()! };
      } catch (e) {
        if (root) await rm(root, { recursive: true, force: true });
        if (e instanceof ExerciseError) return { ok: false, message: e.translate(currentLang()) };
        return { ok: false, message: t("msg.fileUnreadable") };
      }
    });
  }

  /** Content a file has in `mode`: the Musterlösung (only for files the package lists as editable), else the package's. */
  private contentOf(c: Current, path: string, mode: PreviewMode): string | undefined {
    const f = c.exercise.files.find((x) => x.path === path);
    if (!f?.editable) return undefined;
    return mode === "solution" && c.solution.has(path) ? c.solution.get(path)! : c.exercise.originals[path];
  }

  /** Writes the editable files of `c` for its mode, replacing whatever the workspace held. */
  private async materialize(c: Current): Promise<void> {
    await rm(c.workDir, { recursive: true, force: true });
    await openWorkspace(c.exercise, c.workDir); // starter files
    if (c.mode !== "solution") return;
    for (const f of c.exercise.files) {
      if (f.editable && c.solution.has(f.path)) await saveFile(c.exercise, c.workDir, f.path, c.solution.get(f.path)!);
    }
  }

  private async view(c: Current): Promise<OpenedExercise> {
    const ws = await openWorkspace(c.exercise, c.workDir);
    const ex = c.exercise;
    return {
      id: ex.id,
      title: c.title,
      assignment: ex.assignment,
      ...(ex.mainFile !== undefined ? { mainFile: ex.mainFile } : {}),
      ...(ex.objectBench ? { objectBench: true } : {}),
      files: ws.files,
      images: ex.images.map((i) => ({ path: i.path, title: i.title, svg: ex.imageContents[i.path] ?? "" })),
      deadline: null,
      submittedAt: null,
      late: false,
      hasTests: (ex.tests?.length ?? 0) > 0,
      preview: true
    };
  }

  private current(id: unknown): Current | undefined {
    return this.cur && id === this.cur.id ? this.cur : undefined;
  }

  /** The files as they are now (edits kept), for `jide:open-exercise`. */
  async opened(id: unknown): Promise<PreviewResult<{ exercise: OpenedExercise }>> {
    const c = this.current(id);
    if (!c) return { ok: false, message: t("msg.noSuchExercise") };
    try {
      return { ok: true, exercise: await this.view(c) };
    } catch {
      return { ok: false, message: t("msg.exerciseOpenFailed") };
    }
  }

  /** Rewrites the files from the package / the Musterlösung (edits are dropped) and returns them. */
  switchMode(mode: unknown): Promise<PreviewResult<{ exercise: OpenedExercise }>> {
    return this.serial(async () => {
      const c = this.cur;
      if (!c) return { ok: false, message: t("msg.noSuchExercise") };
      if (mode !== "solution" && mode !== "starter") return { ok: false, message: t("msg.invalidRequest") };
      try {
        c.mode = mode;
        await this.materialize(c);
        return { ok: true, exercise: await this.view(c) };
      } catch {
        return { ok: false, message: t("msg.exerciseOpenFailed") };
      }
    });
  }

  /** Edits stay in the temp folder. */
  async save(id: unknown, path: string, content: string): Promise<PreviewResult> {
    const c = this.current(id);
    if (!c) return { ok: false, message: t("msg.noSuchExercise") };
    try {
      await saveFile(c.exercise, c.workDir, path, content);
      return { ok: true };
    } catch (e) {
      return { ok: false, message: e instanceof ExerciseError ? e.translate(currentLang()) : t("msg.fileSaveFailed") };
    }
  }

  /** Back to what the current mode shows for this file (Musterlösung in solution mode, the package's file otherwise). */
  async reset(id: unknown, path: string): Promise<PreviewResult> {
    const c = this.current(id);
    if (!c) return { ok: false, message: t("msg.noSuchExercise") };
    try {
      const content = this.contentOf(c, path, c.mode);
      if (content === undefined) await resetFile(c.exercise, c.workDir, path); // throws the usual "not editable" error
      else await saveFile(c.exercise, c.workDir, path, content);
      return { ok: true };
    } catch (e) {
      return { ok: false, message: e instanceof ExerciseError ? e.translate(currentLang()) : t("msg.fileResetFailed") };
    }
  }

  /** Closes the preview and removes its folder. */
  close(): Promise<void> {
    return this.serial(async () => {
      const c = this.cur;
      this.cur = undefined;
      if (c) await rm(c.root, { recursive: true, force: true });
      if (c) this.changed();
    });
  }

  /** App quit: no time for async work. */
  closeSync(): void {
    const c = this.cur;
    this.cur = undefined;
    if (c) rmSync(c.root, { recursive: true, force: true });
  }

  /**
   * Start of the app: removes `jide-preview-*` folders a crash left behind. Only our own pattern, only folders, and
   * not the folder of another running J;DE (owner.pid names a living process; no owner.pid: only when older than a minute).
   */
  async cleanupLeftovers(alive: (pid: number) => boolean = isAlive): Promise<number> {
    let names: string[];
    try {
      names = await readdir(this.base);
    } catch {
      return 0;
    }
    let removed = 0;
    for (const name of names) {
      if (!name.startsWith(PREVIEW_DIR_PREFIX)) continue;
      const dir = join(this.base, name);
      try {
        const st = await stat(dir);
        if (!st.isDirectory()) continue;
        const raw = await readPid(join(dir, OWNER_FILE));
        if (raw === undefined ? this.now().getTime() - st.mtimeMs < FRESH_MS : alive(raw)) continue;
        await rm(dir, { recursive: true, force: true });
        removed++;
      } catch {
        /* gone already or not ours to remove */
      }
    }
    return removed;
  }
}

async function readPid(file: string): Promise<number | undefined> {
  try {
    const n = Number((await readFile(file, "utf8")).trim());
    return Number.isInteger(n) && n > 0 ? n : undefined;
  } catch {
    return undefined;
  }
}

let store: PreviewStore | undefined;
/** The app's one preview store (temp folder under `os.tmpdir()`). */
export function previewStore(): PreviewStore {
  return (store ??= new PreviewStore());
}
