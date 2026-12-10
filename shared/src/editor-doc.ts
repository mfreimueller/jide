import type { ExerciseKind } from "./exercise.js";
import type { EditorTest } from "./tests-model.js";

/**
 * The exercise as the teacher editor shows and saves it (`/api/teacher/exercises/.../editor`). Source files
 * carry the Musterlösung markers (exercise-source.ts); the backend generates the starter code from them.
 */
export interface EditorDocument {
  /** exercise.yaml id (Kurzname). */
  id: string;
  title: string;
  kind: ExerciseKind;
  /** exercise.yaml mainFile, null = none (objectBench exercises). */
  mainFile: string | null;
  /** aufgabe.md */
  text: string;
  /** Source files of files/, content WITH markers. */
  files: { path: string; content: string; editable: boolean }[];
  /** exercise.yaml images; `svg` is the text of the file in files/. */
  images: { path: string; title?: string; svg: string }[];
  /** [] = no tests.yaml. */
  tests: EditorTest[];
}

/** Answer of GET /api/teacher/exercises/:id/editor. */
export interface EditorDocumentResponse extends EditorDocument {
  /** True when a Musterlösung is stored (the document then has markers). */
  hasSolution: boolean;
  /** Paths (relative to the exercise folder) of zip entries the editor does not manage and keeps on save. */
  preserved: string[];
  /** `harness.appendTo` of the stored exercise.yaml (a Java file of `files`), null without harness. The editor must not rename or delete it. */
  harnessFile: string | null;
}

/** Body of POST /api/teacher/exercises/preview: the editor document of the draft (nothing is saved). */
export interface PreviewRequest extends EditorDocument {
  /** A stored exercise of the teacher: `harness/`, `resources/` and unknown yaml keys are taken from it. */
  exerciseId?: string;
}

/** Answer of POST /api/teacher/exercises/preview. The link is `jide://preview?token=<token>`. */
export interface PreviewCreated {
  /** 32 random bytes, base64url. One-time. */
  token: string;
  /** ISO instant, 10 minutes after creation. */
  expiresAt: string;
}

/** Answer of GET /api/preview/:token (no login; 410 `PREVIEW_GONE` for unknown, used and expired tokens). */
export interface PreviewPayload {
  title: string;
  /** Base64 of the student package zip (generated starter, no markers, no Musterlösung). */
  package: string;
  /** The Musterlösung: the source files with the markers removed. */
  solution: { path: string; content: string }[];
}
