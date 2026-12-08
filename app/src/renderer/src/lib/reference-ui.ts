import type { ReferenceExercise, ReferenceStatus } from "../../../shared-types/api";
import { t } from "./translate";

/** Tab key of a file of another exercise opened to look at (M17); never a file path of the open exercise. */
export const REFERENCE_PREFIX = "ref:";

export function referenceKey(exerciseId: string, path: string): string {
  return `${REFERENCE_PREFIX}${exerciseId}/${path}`;
}

/** Status inside the blue line above the code: "(abgegeben)". */
export const STATUS_WORD: Record<ReferenceStatus, () => string> = {
  abgegeben: () => t("ui.reference.wordSubmitted"),
  beurteilt: () => t("ui.reference.wordGraded"),
  "in-arbeit": () => t("ui.reference.wordInProgress")
};

/** Chip in the picker (the same words as the exercise list). */
export const STATUS_CHIP: Record<ReferenceStatus, () => { text: string; tone: "abgegeben" | "beurteilt" | "in-arbeit" }> = {
  abgegeben: () => ({ text: t("ui.reference.chipSubmitted"), tone: "abgegeben" }),
  beurteilt: () => ({ text: t("ui.reference.chipGraded"), tone: "beurteilt" }),
  "in-arbeit": () => ({ text: t("ui.reference.chipInProgress"), tone: "in-arbeit" })
};

/** "Nur zum Ansehen – aus „<Aufgabe>“ (<status>). Kopieren geht, ändern nicht." */
export function referenceInfo(title: string, status: ReferenceStatus | null): string {
  return status ? t("ui.reference.infoStatus", { title, status: STATUS_WORD[status]() }) : t("ui.reference.info", { title });
}

/** Second line of a file row in the Dateien panel: aus „<Aufgabe>“. */
export function referenceFrom(title: string): string {
  return t("ui.reference.from", { title });
}

/** The tab that takes over when `closed` is closed: its left neighbour, or the first remaining one; undefined if none is left. */
export function tabAfterClose(tabs: readonly string[], closed: string): string | undefined {
  const rest = tabs.filter((t) => t !== closed);
  return rest[Math.max(0, tabs.indexOf(closed) - 1)];
}

/** Exercises the picker shows for each section, in the order given by main (AUFGABEN, then SCRATCH). */
export function pickerSections(list: readonly ReferenceExercise[]): { tasks: ReferenceExercise[]; scratch: ReferenceExercise[] } {
  return { tasks: list.filter((e) => !e.scratch), scratch: list.filter((e) => e.scratch) };
}
