import { t } from "./translate";

/** "1 Klasse" / "2 Klassen". */
export function classCountLabel(n: number): string {
  return n === 1 ? t("ui.scratch.classOne") : t("ui.scratch.classMany", { n });
}

/** Second line of a Scratch card. */
export function scratchLine(classCount: number): string {
  return t("ui.scratch.ownProgram", { classes: classCountLabel(classCount) });
}

/** "Importiert · 3 Tests" (second line of an imported card), "Kopie · 3 Tests" for a copy of a server exercise. */
export function importedLine(testCount: number, copied = false): string {
  const tests = testCount === 0 ? t("ui.scratch.noTests") : testCount === 1 ? t("ui.scratch.oneTest") : t("ui.scratch.nTests", { n: testCount });
  return t("ui.scratch.importedLine", { kind: copied ? t("ui.scratch.copy") : t("ui.scratch.imported"), tests });
}

/**
 * Only classes the student added can be deleted: never `Main.java`, the main file, or a class that came
 * with an imported exercise (`importedFiles`).
 */
export function canDeleteClass(path: string, mainFile: string | undefined, importedFiles: readonly string[] = []): boolean {
  return path !== mainFile && path !== "Main.java" && !importedFiles.includes(path);
}
