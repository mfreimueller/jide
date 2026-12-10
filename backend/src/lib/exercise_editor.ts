import { strToU8, strFromU8, zipSync } from 'fflate';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import { z } from 'zod';
import {
  editorToYaml,
  ExerciseError,
  MAX_PACKAGE_BYTES,
  readExerciseZip,
  splitMarkers,
  testsToEditor,
  translateMessage,
  type EditorDocument,
  type EditorDocumentResponse,
  type EditorTest,
  type Exercise,
} from '@jide/shared';
import { AppError } from '../errors.js';
import { validatePackage, type ValidatedPackage } from './exercise_package.js';

const timeoutMs = z.number().int().positive().optional();

const testSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('io'),
    name: z.string(),
    input: z.string(),
    expected: z.string(),
    match: z.enum(['exact', 'contains', 'trimmed', 'lines']),
    timeoutMs,
  }),
  z.object({
    kind: z.literal('calls'),
    method: z.string(),
    rows: z.array(z.object({ call: z.string(), expected: z.string(), name: z.string().optional() })),
    timeoutMs,
  }),
  z.object({ kind: z.literal('code'), name: z.string(), code: z.string(), timeoutMs }),
]);

/** Request body of POST / PUT .../editor. Unknown keys (e.g. `hasSolution` echoed back from GET) are ignored. */
export const editorDocumentSchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(['pflicht', 'uebung', 'bonus']),
  mainFile: z.string().nullable(),
  text: z.string(),
  files: z.array(z.object({ path: z.string(), content: z.string(), editable: z.boolean() })),
  images: z.array(z.object({ path: z.string(), title: z.string().optional(), svg: z.string() })),
  tests: z.array(testSchema),
});

/** Request body of POST /preview: the editor document plus the stored exercise it belongs to (optional). */
export const previewRequestSchema = editorDocumentSchema.extend({ exerciseId: z.string().optional() });

interface SourceJson {
  files: { path: string; content: string }[];
}

/** What the editor manages in a package: exercise.yaml, aufgabe.md, tests.yaml and the listed files/images. */
function managedPaths(ex: Exercise): Set<string> {
  const managed = new Set(['exercise.yaml', 'aufgabe.md', 'tests.yaml']);
  for (const f of ex.files) managed.add(`files/${f.path}`);
  for (const i of ex.images) managed.add(`files/${i.path}`);
  return managed;
}

function parseSource(source: string | null): Map<string, string> {
  const out = new Map<string, string>();
  if (!source) return out;
  const data = JSON.parse(source) as SourceJson;
  for (const f of data.files) out.set(f.path, f.content);
  return out;
}

/** The editor document of a stored package; with `source` the files carry their markers. */
export async function documentFromStored(zip: Uint8Array, source: string | null): Promise<EditorDocumentResponse> {
  const { exercise: ex, files } = await readExerciseZip(zip);
  const marked = parseSource(source);
  const managed = managedPaths(ex);
  return {
    id: ex.id,
    title: ex.title,
    kind: ex.kind ?? 'pflicht',
    mainFile: ex.mainFile ?? null,
    text: ex.assignment,
    files: ex.files.map((f) => ({ path: f.path, content: marked.get(f.path) ?? ex.originals[f.path] ?? '', editable: f.editable })),
    images: ex.images.map((i) => ({ path: i.path, ...(i.title !== undefined ? { title: i.title } : {}), svg: ex.imageContents[i.path] ?? '' })),
    tests: testsToEditor(ex.tests ?? []),
    hasSolution: source !== null,
    preserved: [...files.keys()].filter((p) => !managed.has(p)).sort(),
    harnessFile: ex.harness?.appendTo ?? null,
  };
}

function markerError(path: string, line: number, key: Parameters<typeof translateMessage>[1], params?: Parameters<typeof translateMessage>[2]): AppError {
  const text = (lang: 'de' | 'en') => `${path}:${line}: ${translateMessage(lang, key, params)}`;
  return new AppError(400, 'INVALID_MARKERS', null, undefined, text('de'), text);
}

/**
 * Builds the student package from an editor document and validates it like a zip upload.
 * `old` is the stored package of the exercise being updated (null for a new one): its yaml keys the editor does
 * not know and the zip entries it does not manage are kept byte for byte.
 *
 * The starter is generated here from the markers; the client never sends it. Returns the package and the
 * `exercises.source` JSON text (null when no file contains a marker).
 */
export async function buildPackage(doc: EditorDocument, old: Uint8Array | null): Promise<{ pkg: ValidatedPackage; source: string | null }> {
  const entries: Record<string, Uint8Array> = {};
  let oldYaml: Record<string, unknown> = {};

  if (old) {
    const { exercise: oldEx, files } = await readExerciseZip(old);
    const managed = managedPaths(oldEx);
    for (const [p, data] of files) if (!managed.has(p)) entries[p] = data;
    const parsed: unknown = parseYaml(strFromU8(files.get('exercise.yaml')!));
    if (parsed && typeof parsed === 'object') oldYaml = parsed as Record<string, unknown>;
  }

  let hasMarkers = false;
  for (const f of doc.files) {
    const { starter, errors } = splitMarkers(f.content);
    const first = errors[0];
    if (first) throw markerError(f.path, first.line, first.key, first.params);
    if (starter !== f.content) hasMarkers = true;
    entries[`files/${f.path}`] = strToU8(starter);
  }
  for (const i of doc.images) entries[`files/${i.path}`] = strToU8(i.svg);

  // Unknown keys of the old yaml (objectBench, harness, ...) stay in place; the editor's fields are set on top.
  const yaml: Record<string, unknown> = { ...oldYaml, id: doc.id, title: doc.title };
  // `kind` absent means Pflicht, so it is only written when it is not Pflicht or the old yaml already had it.
  if (doc.kind !== 'pflicht' || 'kind' in oldYaml) yaml.kind = doc.kind;
  else delete yaml.kind;
  if (doc.mainFile === null) delete yaml.mainFile;
  else yaml.mainFile = doc.mainFile;
  yaml.files = doc.files.map((f) => ({ path: f.path, editable: f.editable }));
  if (doc.images.length === 0) delete yaml.images;
  else yaml.images = doc.images.map((i) => ({ path: i.path, ...(i.title !== undefined ? { title: i.title } : {}) }));

  entries['exercise.yaml'] = strToU8(stringifyYaml(yaml, { lineWidth: 0 }));
  entries['aufgabe.md'] = strToU8(doc.text);
  if (doc.tests.length > 0) entries['tests.yaml'] = strToU8(editorToYaml(doc.tests as EditorTest[]));

  const zip = zipSync(entries);
  if (zip.byteLength > MAX_PACKAGE_BYTES) {
    throw AppError.keyed(400, 'INVALID_EXERCISE', new ExerciseError('package.tooBigZip', { mb: MAX_PACKAGE_BYTES / 1024 / 1024 }));
  }
  const pkg = await validatePackage(zip);
  const source = hasMarkers ? JSON.stringify({ files: doc.files.map((f) => ({ path: f.path, content: f.content })) } satisfies SourceJson) : null;
  return { pkg, source };
}
