import type { ExerciseGroup, ExerciseSummary } from "./api";
import { t } from "../renderer/src/lib/translate";

/** One block of the student's exercise list. `title` null = no heading (plain list). */
export interface ExerciseSection {
  key: string;
  title: string | null;
  /** "N / M abgegeben" (or "submitted") for a group, null for other blocks. */
  progress: string | null;
  exercises: ExerciseSummary[];
}

export const otherExercisesTitle = (): string => t("ui.grouping.other");

/** Open exercises first, then handed-in ones; each part keeps the incoming order. */
function openFirst(list: ExerciseSummary[]): ExerciseSummary[] {
  return [...list.filter((e) => e.status !== "abgegeben"), ...list.filter((e) => e.status === "abgegeben")];
}

/**
 * Splits the list into the groups (in the server's order, newest first), then the ungrouped ones under "Weitere Übungen".
 * Inside every block open exercises come first, then handed-in ones, each keeping the server's order.
 * Groups without a visible exercise are left out.
 * Without any such group the result is one plain block without a heading.
 */
export function sectionExercises(exercises: ExerciseSummary[], groups: ExerciseGroup[]): ExerciseSection[] {
  const known = new Set(groups.map((g) => g.id));
  const sections: ExerciseSection[] = [];
  for (const g of groups) {
    const items = exercises.filter((e) => e.groupId === g.id);
    if (items.length === 0) continue;
    const done = items.filter((e) => e.status === "abgegeben").length;
    sections.push({ key: `group-${g.id}`, title: g.name, progress: t("ui.grouping.progress", { done, total: items.length }), exercises: openFirst(items) });
  }
  const rest = openFirst(exercises.filter((e) => e.groupId === null || e.groupId === undefined || !known.has(e.groupId)));
  if (sections.length === 0) {
    return rest.length > 0 ? [{ key: "plain", title: null, progress: null, exercises: rest }] : [];
  }
  if (rest.length > 0) sections.push({ key: "other", title: otherExercisesTitle(), progress: null, exercises: rest });
  return sections;
}
