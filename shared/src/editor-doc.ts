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
