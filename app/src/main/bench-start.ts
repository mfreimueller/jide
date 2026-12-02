import { existsSync } from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Exercise } from "@jide/shared";
import type { BenchFiles } from "../shared-types/bench";
import { BenchStartError, startLink, type LinkHooks } from "./bench-link";
import type { StartResult } from "./bench-session";
import type { HelperCompileRequest, HelperCompileResponse } from "./helper";

const MSG_INVALID = "Ungültige Anfrage.";

/** Directories of running bench JVMs, so the app can remove them synchronously when it quits. */
export const benchRunDirs = new Set<string>();

function removeDir(dir: string): Promise<void> {
  benchRunDirs.delete(dir);
  return rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined);
}

export interface StarterDeps {
  findExercise(id: unknown): Promise<Exercise | undefined>;
  buildRequest(ex: Exercise, files: unknown, outDir?: string): HelperCompileRequest | undefined;
  compile(req: HelperCompileRequest): Promise<HelperCompileResponse>;
  compileMessage(e: unknown): string;
  javaPath(): string;
  agentJar(): string;
}

/**
 * Returns the function that compiles the exercise files (without the harness) into a fresh directory and starts
 * the bench JVM on them; the directory is removed when the JVM ends or the start fails.
 */
export function createStarter(d: StarterDeps): (req: BenchFiles, hooks: LinkHooks) => Promise<StartResult> {
  return async (req, hooks) => {
    const ex = await d.findExercise(req.exerciseId);
    if (!ex) return { ok: false, message: "Diese Aufgabe gibt es nicht." };
    if (!ex.objectBench) return { ok: false, message: "Diese Aufgabe hat keine Objektbank." };
    let runDir: string | undefined = await mkdtemp(join(tmpdir(), "jide-bench-"));
    benchRunDirs.add(runDir);
    try {
      const built = d.buildRequest(ex, req.files, runDir);
      if (!built) return { ok: false, message: MSG_INVALID };
      delete built.harness; // the bench runs the student's classes only
      let result;
      try {
        result = await d.compile(built);
      } catch (e) {
        return { ok: false, message: d.compileMessage(e) };
      }
      if (!result.success) {
        return { ok: false, message: "Dein Programm enthält noch Fehler – schau unter Probleme.", diagnostics: result.diagnostics };
      }
      const resources = join(ex.dir, "resources");
      if (existsSync(resources)) await cp(resources, runDir, { recursive: true });
      const dir = runDir;
      const link = await startLink(
        { javaPath: d.javaPath(), agentJar: d.agentJar(), runDir: dir, files: ex.files.map((f) => f.path) },
        {
          onOutput: hooks.onOutput,
          onExit: (code) => {
            void removeDir(dir);
            hooks.onExit(code);
          }
        }
      );
      runDir = undefined; // now owned by the running JVM, which removes it when it ends
      return { ok: true, link, files: built.files };
    } catch (e) {
      return { ok: false, message: e instanceof BenchStartError ? e.message : "Die Objektbank konnte nicht gestartet werden." };
    } finally {
      if (runDir) void removeDir(runDir);
    }
  };
}
