// Date/time formatting for the student UI (German: "Fr, 27.11.", English: "Fri, 27 Nov"). Everything is shown in Vienna time.
import { currentLanguage } from "../renderer/src/lib/translate";

const ZONE = "Europe/Vienna";

const parts = new Intl.DateTimeFormat("de-AT", {
  timeZone: ZONE,
  weekday: "short",
  day: "numeric",
  month: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

const partsEn = new Intl.DateTimeFormat("en-GB", {
  timeZone: ZONE,
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

function pick(iso: string): { weekday: string; day: string; month: string; hour: string; minute: string } | undefined {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return undefined;
  const r: Record<string, string> = {};
  for (const p of (currentLanguage() === "en" ? partsEn : parts).formatToParts(d)) r[p.type] = p.value;
  return {
    weekday: (r["weekday"] ?? "").replace(/\.$/, ""),
    day: r["day"] ?? "",
    month: r["month"] ?? "",
    hour: r["hour"] ?? "",
    minute: r["minute"] ?? ""
  };
}

/** "Fr, 27.11." / "Fri, 27 Nov" */
export function formatDate(iso: string): string {
  const p = pick(iso);
  if (!p) return "";
  return currentLanguage() === "en" ? `${p.weekday}, ${p.day} ${p.month}` : `${p.weekday}, ${p.day}.${p.month}.`;
}

/** "10:44" */
export function formatTime(iso: string): string {
  const p = pick(iso);
  return p ? `${p.hour}:${p.minute}` : "";
}

/** "Do, 19.11. um 10:44" / "Thu, 19 Nov 10:44" */
export function formatDateTime(iso: string): string {
  const p = pick(iso);
  if (!p) return "";
  return currentLanguage() === "en" ? `${p.weekday}, ${p.day} ${p.month} ${p.hour}:${p.minute}` : `${p.weekday}, ${p.day}.${p.month}. um ${p.hour}:${p.minute}`;
}

/** True once the deadline instant has passed. */
export function isPast(iso: string | null, now: Date = new Date()): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return !Number.isNaN(t) && t < now.getTime();
}
