// Hiding exercises in the student's list (M9 T54). Pure rules; the choice is stored per account in main (hidden-store.ts).
import { formatDate, isPast } from "./datetime";
import type { ExerciseGroup, ExerciseSummary } from "./api";
import { otherExercisesTitle } from "./grouping";
import { t } from "../renderer/src/lib/translate";

/** What the student chose for one exercise. No entry = automatic rule. */
export type HideMode = "hidden" | "shown";
export type HideModes = Record<string, HideMode>;

/** A graded exercise moves to "Ausgeblendet" this long after grading (unless the student chose "Wieder anzeigen"). */
export const AUTO_HIDE_MS = 7 * 24 * 60 * 60 * 1000;

/** hidden || (not shown && graded && graded at least 7 days ago). */
export function isHidden(ex: ExerciseSummary, mode: HideMode | undefined, now: Date = new Date()): boolean {
  if (ex.scratch) return false;
  if (mode === "hidden") return true;
  if (mode === "shown" || !ex.grade) return false;
  const t = new Date(ex.grade.gradedAt).getTime();
  return !Number.isNaN(t) && now.getTime() - t >= AUTO_HIDE_MS;
}

/** Only keep entries with a valid mode (the file is plain JSON on disk). */
export function cleanModes(raw: unknown): HideModes {
  const out: HideModes = {};
  if (raw && typeof raw === "object") {
    for (const [id, m] of Object.entries(raw as Record<string, unknown>)) {
      if (m === "hidden" || m === "shown") out[id] = m;
    }
  }
  return out;
}

export type HiddenKind = "graded" | "handed-in" | "late" | "other";

/** Row subtitle (after the group name) and which chip the row shows. */
export function hiddenState(ex: ExerciseSummary): { kind: HiddenKind; text: string } {
  if (ex.grade) return { kind: "graded", text: t("ui.hiding.graded", { date: formatDate(ex.grade.gradedAt) }) };
  if (ex.status === "abgegeben" || ex.submittedAt) {
    return { kind: "handed-in", text: ex.submittedAt ? t("ui.hiding.submittedOn", { date: formatDate(ex.submittedAt) }) : t("ui.hiding.submitted") };
  }
  if (ex.deadline && isPast(ex.deadline)) return { kind: "late", text: t("ui.hiding.late", { date: formatDate(ex.deadline) }) };
  return { kind: "other", text: "" };
}

export function hiddenSubtitle(ex: ExerciseSummary, groups: ExerciseGroup[]): string {
  const group = groups.find((g) => g.id === ex.groupId)?.name ?? otherExercisesTitle();
  const state = hiddenState(ex).text;
  return state ? `${group} · ${state}` : group;
}

/** "5 Aufgaben" / "1 Aufgabe". */
export function hiddenCount(n: number): string {
  return n === 1 ? t("ui.hiding.countOne") : t("ui.hiding.countMany", { n });
}

/** The hidden exercises in the order of the server list (newest first). Scratch items never. */
export function hiddenExercises(list: ExerciseSummary[], modes: HideModes, now: Date = new Date()): ExerciseSummary[] {
  return list.filter((e) => isHidden(e, modes[e.id], now));
}
