import { basename } from "node:path";
import type { Exercise } from "@jide/shared";
import type { HelperCompileRequest } from "./helper";
import { isScratchId } from "./scratch";

/** Removes comments, string/text-block and char literals, so `main` in them does not count. */
function codeOnly(src: string): string {
  return src.replace(/"""[\s\S]*?"""|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, " ");
}

/** True if the source declares a `main` method (classic `static void main(String[])` or Java 25 `void main()`). */
export function declaresMain(src: string): boolean {
  return /\bvoid\s+main\s*\(/.test(codeOnly(src));
}

function classOf(path: string): string {
  return basename(path).replace(/\.java$/, "");
}

/**
 * The class Ausführen starts. Scratch: the class of the file open in the editor if it declares a `main` method,
 * so a project with several `main` methods can run each of them; otherwise (and outside Scratch) the main file.
 */
export function chooseMainClass(ex: Exercise & { mainFile: string }, req: HelperCompileRequest, activeFile: unknown): string {
  if (isScratchId(ex.id) && typeof activeFile === "string" && activeFile !== ex.mainFile) {
    const file = req.files.find((f) => f.path === activeFile);
    if (file && file.path.endsWith(".java") && declaresMain(file.content)) return classOf(file.path);
  }
  return classOf(ex.mainFile);
}
