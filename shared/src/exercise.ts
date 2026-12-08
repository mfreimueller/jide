import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import { ExerciseError } from "./errors.js";
import { ref } from "./i18n/messages.js";
import { parseTestsConfig, type TestCase } from "./tests.js";

export { ExerciseError };

/** Allowed values of `kind` in exercise.yaml: Pflicht (needed for the grade), Übung (voluntary), Bonus (counts as Mitarbeit). */
export const KINDS = ["pflicht", "uebung", "bonus"] as const;
export type ExerciseKind = (typeof KINDS)[number];

/**
 * `strict`: the package enters the system here (teacher upload, "Aufgabe importieren …"), so the retired
 * `difficulty` key is an error. Lenient (default): `difficulty` is ignored silently (downloads, cache, practice links).
 */
export interface ParseOptions {
  strict?: boolean;
}

const exerciseSchema = z.object({
  id: z
    .string({ error: ref("exercise.idText") })
    .regex(/^[a-z0-9-]+$/, { error: ref("exercise.idChars") }),
  title: z.string({ error: ref("exercise.titleText") }).min(1, { error: ref("exercise.titleEmpty") }),
  files: z
    .array(
      z.object({
        path: z.string({ error: ref("exercise.pathText") }),
        editable: z.boolean({ error: ref("exercise.editableBool") }).default(true),
      }),
      { error: ref("exercise.filesList") },
    )
    .min(1, { error: ref("exercise.filesEmpty") }),
  harness: z
    .object({
      appendTo: z.string({ error: ref("exercise.harnessAppendText") }),
      file: z.string({ error: ref("exercise.harnessFileText") }),
    })
    .optional(),
  mainFile: z.string({ error: ref("exercise.mainFileText") }).optional(),
  objectBench: z.boolean({ error: ref("exercise.objectBenchBool") }).optional(),
  images: z
    .array(
      z.object({
        path: z.string({ error: ref("exercise.pathText") }),
        title: z.string({ error: ref("exercise.imageTitleText") }).optional(),
      }),
      { error: ref("exercise.imagesList") },
    )
    .optional(),
  kind: z.enum(KINDS, { error: ref("exercise.kindEnum") }).optional(),
});

/** Maximum size of one SVG image in bytes. */
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

export type ExerciseConfig = z.infer<typeof exerciseSchema>;
export type ExerciseFile = ExerciseConfig["files"][number];
export interface ExerciseImage {
  path: string;
  title?: string;
}

export interface Exercise extends Omit<ExerciseConfig, "images"> {
  /** Read-only SVG images from files/ (empty when exercise.yaml has no images:). */
  images: ExerciseImage[];
  /** SVG text of every image, keyed by its path. Kept apart from originals: images are never Java files. */
  imageContents: Record<string, string>;
  /** Path of the exercise folder, as given to loadExercise. */
  dir: string;
  /** Raw content of aufgabe.md. */
  assignment: string;
  /** Content of the harness file, if the exercise has one. */
  harnessContent?: string;
  /** Original content of every listed file, keyed by its path from exercise.yaml. */
  originals: Record<string, string>;
  /** Parsed tests.yaml; undefined when the exercise has none. */
  tests?: TestCase[];
}

async function isFile(p: string): Promise<boolean> {
  try {
    return (await stat(p)).isFile();
  } catch {
    return false;
  }
}

function hasParentSegment(p: string): boolean {
  return p.split(/[\\/]/).includes("..");
}

function isAbsoluteAnywhere(p: string): boolean {
  return path.posix.isAbsolute(p) || path.win32.isAbsolute(p);
}

function svgPathProblem(p: string): string | undefined {
  if (p.length === 0) return ref("schema.pathEmpty");
  if (isAbsoluteAnywhere(p)) return ref("schema.pathRelative");
  if (hasParentSegment(p)) return ref("schema.pathParent");
  if (!p.endsWith(".svg")) return ref("schema.pathNotSvg");
  return undefined;
}

function javaPathProblem(p: string): string | undefined {
  if (p.length === 0) return ref("schema.pathEmpty");
  if (isAbsoluteAnywhere(p)) return ref("schema.pathRelative");
  if (hasParentSegment(p)) return ref("schema.pathParent");
  if (!p.endsWith(".java")) return ref("schema.pathNotJava");
  return undefined;
}

/** Parses and validates the text of an exercise.yaml (no file access). Throws ExerciseError with a German message. */
export function parseExerciseConfig(raw: string, name = "?", opts: ParseOptions = {}): ExerciseConfig {
  const fail = (problem: string): never => {
    throw new ExerciseError("exercise.scoped", { name, problem });
  };
  let data: unknown;
  try {
    data = parseYaml(raw);
  } catch (e) {
    const detail = e instanceof Error ? e.message.split("\n")[0]! : String(e);
    return fail(ref("exercise.yamlSyntax", { detail }));
  }

  if (opts.strict && data !== null && typeof data === "object" && "difficulty" in data) {
    fail(ref("exercise.difficultyGone"));
  }
  const parsed = exerciseSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    const where = issue.path.length > 0 ? ` (${issue.path.join(".")})` : "";
    return fail(ref("exercise.yamlInvalid", { issue: issue.message, where }));
  }
  const config = parsed.data;

  const seen = new Set<string>();
  for (const f of config.files) {
    const problem = javaPathProblem(f.path);
    if (problem) fail(ref("exercise.filePathProblem", { path: f.path, problem }));
    if (seen.has(f.path)) fail(ref("exercise.filePathDuplicate", { path: f.path }));
    seen.add(f.path);
  }
  if (config.mainFile === undefined) {
    if (config.objectBench !== true) fail(ref("exercise.mainFileMissing"));
  } else if (!seen.has(config.mainFile)) fail(ref("exercise.mainFileNotListed", { path: config.mainFile }));
  if (config.harness && config.mainFile === undefined) fail(ref("exercise.harnessNeedsMain"));
  if (config.harness && !seen.has(config.harness.appendTo)) {
    fail(ref("exercise.harnessNotListed", { path: config.harness.appendTo }));
  }
  const seenImages = new Set<string>();
  for (const img of config.images ?? []) {
    const problem = svgPathProblem(img.path);
    if (problem) fail(ref("exercise.imagePathProblem", { path: img.path, problem }));
    if (seenImages.has(img.path)) fail(ref("exercise.imagePathDuplicate", { path: img.path }));
    if (seen.has(img.path)) fail(ref("exercise.imagePathInFiles", { path: img.path }));
    seenImages.add(img.path);
  }
  return config;
}

export async function loadExercise(dir: string, opts: ParseOptions = {}): Promise<Exercise> {
  const name = path.basename(path.resolve(dir));
  const fail = (problem: string): never => {
    throw new ExerciseError("exercise.scoped", { name, problem });
  };

  let raw: string;
  try {
    raw = await readFile(path.join(dir, "exercise.yaml"), "utf8");
  } catch {
    return fail(ref("exercise.yamlMissing"));
  }

  const config = parseExerciseConfig(raw, name, opts);

  const originals: Record<string, string> = {};
  for (const f of config.files) {
    const full = path.join(dir, "files", f.path);
    if (!(await isFile(full))) fail(ref("exercise.fileMissing", { path: f.path }));
    originals[f.path] = await readFile(full, "utf8");
  }

  const imageContents: Record<string, string> = {};
  for (const img of config.images ?? []) {
    const full = path.join(dir, "files", img.path);
    if (!(await isFile(full))) fail(ref("exercise.imageMissing", { path: img.path }));
    const buf = await readFile(full);
    if (buf.length > MAX_IMAGE_BYTES) fail(ref("exercise.imageTooBig", { path: img.path }));
    imageContents[img.path] = buf.toString("utf8");
  }

  let harnessContent: string | undefined;
  if (config.harness) {
    const hp = config.harness.file;
    if (isAbsoluteAnywhere(hp) || hasParentSegment(hp) || !(await isFile(path.join(dir, hp)))) {
      fail(ref("exercise.harnessMissing", { path: hp }));
    }
    harnessContent = await readFile(path.join(dir, hp), "utf8");
  }

  let assignment: string;
  try {
    assignment = await readFile(path.join(dir, "aufgabe.md"), "utf8");
  } catch {
    return fail(ref("exercise.assignmentMissing"));
  }

  let tests: TestCase[] | undefined;
  const testsPath = path.join(dir, "tests.yaml");
  if (await isFile(testsPath)) tests = parseTestsConfig(await readFile(testsPath, "utf8"), name);
  if (config.mainFile === undefined && tests?.some((t) => t.type === "io")) fail(ref("exercise.ioNeedsMain"));

  return { ...config, images: config.images ?? [], imageContents, dir, assignment, harnessContent, originals, tests };
}

export async function listExercises(
  rootDir: string,
): Promise<{ exercises: Exercise[]; errors: ExerciseError[] }> {
  const entries = await readdir(rootDir, { withFileTypes: true });
  const exercises: Exercise[] = [];
  const errors: ExerciseError[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(rootDir, entry.name);
    if (!(await isFile(path.join(dir, "exercise.yaml")))) continue;
    try {
      exercises.push(await loadExercise(dir));
    } catch (e) {
      if (e instanceof ExerciseError) errors.push(e);
      else throw e;
    }
  }
  exercises.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return { exercises, errors };
}
