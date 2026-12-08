import { currentLang, t } from "./i18n";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { ExerciseError, type Exercise } from "@jide/shared";
import type { ReferenceExercise, ReferenceListResult, ReferenceReadResult, ReferenceStatus } from "../shared-types/api";
import { gradedExercise } from "./graded";
import type { GradedViewResult, SourceEntry, SourceListing } from "./source";

export const REFERENCE_NOT_ALLOWED_MESSAGE = (): string => t("msg.referenceNotInExam");
const UNKNOWN = (): string => t("msg.noSuchExercise");
const NOT_LISTED = (): string => t("msg.noSuchFile");
const UNREADABLE = (): string => t("msg.filesUnreadable");
/** Same limit as for saving a file. */
const MAX_CONTENT_BYTES = 2 * 1024 * 1024;

export interface ReferenceDeps {
  examMode: () => boolean;
  /** Server exercises and Scratch programs (Scratch entries are marked). */
  list: () => Promise<SourceListing>;
  /** Only ids of known exercises resolve; the renderer never passes a path. */
  find: (id: unknown) => Promise<Exercise | undefined>;
  workspaceRoot: () => string;
  /** Graded exercise: its graded hand-in is what the student sees (null = not graded). */
  gradedView: (id: string) => Promise<GradedViewResult>;
  /** The last hand-in of the exercise is known (made here or restored). */
  handedIn: (id: string) => boolean;
}

async function dirExists(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isDirectory();
  } catch {
    return false;
  }
}

const isJava = (path: string): boolean => path.endsWith(".java");

/** The entry as a candidate for "Nachschauen", or undefined if the student has not worked on it. */
async function candidate(e: SourceEntry, d: ReferenceDeps): Promise<{ status: ReferenceStatus | null } | undefined> {
  if (e.scratch) return { status: null };
  if (e.grade) return { status: "beurteilt" };
  if (!(await dirExists(join(d.workspaceRoot(), e.id)))) return undefined;
  return { status: d.handedIn(e.id) ? "abgegeben" : "in-arbeit" };
}

/** Exercises worked on (local working copy or graded) and all Scratch programs, with their Java files; the open one is left out. */
export async function listReferenceFiles(openId: unknown, d: ReferenceDeps): Promise<ReferenceListResult> {
  if (d.examMode()) return { ok: false, message: REFERENCE_NOT_ALLOWED_MESSAGE() };
  try {
    const listing = await d.list();
    const exercises: ReferenceExercise[] = [];
    for (const e of listing.exercises) {
      if (e.id === openId) continue;
      const c = await candidate(e, d);
      if (!c) continue;
      const ex = await d.find(e.id);
      if (!ex) continue;
      const files = ex.files.map((f) => f.path).filter(isJava);
      if (files.length === 0) continue;
      exercises.push({ id: e.id, title: e.title, status: c.status, scratch: e.scratch === true, files });
    }
    return { ok: true, exercises };
  } catch {
    return { ok: false, message: UNREADABLE() };
  }
}

/** The student's current text of a file: the local copy if there is one, otherwise the package's (nothing is created). */
async function localContent(ex: Exercise, root: string, f: { path: string; editable: boolean }): Promise<string> {
  const original = ex.originals[f.path] ?? "";
  if (!f.editable) return original;
  try {
    return await readFile(join(root, ex.id, f.path), "utf8");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return original;
    throw e;
  }
}

/** One Java file of another exercise, only if the exercise lists it (the path is matched against its file list, never joined). */
export async function readReferenceFile(exerciseId: unknown, path: unknown, d: ReferenceDeps): Promise<ReferenceReadResult> {
  if (d.examMode()) return { ok: false, message: REFERENCE_NOT_ALLOWED_MESSAGE() };
  if (typeof exerciseId !== "string" || typeof path !== "string") return { ok: false, message: t("msg.invalidRequest") };
  try {
    const listing = await d.list();
    const entry = listing.exercises.find((e) => e.id === exerciseId);
    const c = entry && (await candidate(entry, d));
    const ex = c ? await d.find(exerciseId) : undefined;
    if (!entry || !c || !ex) return { ok: false, message: UNKNOWN() };
    const f = ex.files.find((x) => x.path === path && isJava(x.path));
    if (!f) return { ok: false, message: NOT_LISTED() };
    let content: string;
    const graded = entry.grade ? await d.gradedView(ex.id) : null;
    if (graded && !graded.ok) return { ok: false, message: graded.message };
    if (graded) {
      const opened = gradedExercise(ex, graded.grade, null);
      content = opened.files.find((x) => x.path === f.path)?.content ?? "";
    } else {
      content = await localContent(ex, d.workspaceRoot(), f);
    }
    if (Buffer.byteLength(content, "utf8") > MAX_CONTENT_BYTES) return { ok: false, message: UNREADABLE() };
    return { ok: true, content, title: entry.title, status: c.status, scratch: entry.scratch === true };
  } catch (e) {
    return { ok: false, message: e instanceof ExerciseError ? e.translate(currentLang()) : UNREADABLE() };
  }
}
