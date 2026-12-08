import { app, BrowserWindow, ipcMain } from "electron";
import type { Lang } from "@jide/shared/i18n";
import { examMode } from "./exam-state";
import { currentLang, setCurrentLang } from "./i18n";
import { resolveLanguage } from "./language";
import { readLanguage, writeLanguage, type LanguageChoice } from "./settings";
import { settingsFile } from "./theme";

const listeners = new Set<() => void>();

/** Called after the language changed (menu choice); returns the unsubscribe function. */
export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The remembered choice (default "system"). */
export function storedLanguage(): LanguageChoice {
  return readLanguage(settingsFile());
}

/** exam.json fixes the language: then Ansicht > Sprache is not shown. */
export function languageFixedByExam(): boolean {
  return examMode()?.config?.language !== undefined;
}

function systemLanguages(): string[] {
  const preferred = app.getPreferredSystemLanguages();
  return preferred.length > 0 ? preferred : [app.getLocale()];
}

/** Works out the effective language and makes it the current one of the main process. Needs `app` ready. */
export function applyLanguage(): Lang {
  const lang = resolveLanguage({
    exam: examMode()?.config?.language,
    env: process.env["JIDE_LANG"],
    stored: storedLanguage(),
    system: systemLanguages()
  });
  setCurrentLang(lang);
  return lang;
}

/** Tells every window (main, detached panels) the new language so it switches without a restart. */
function broadcast(lang: Lang): void {
  for (const w of BrowserWindow.getAllWindows()) {
    if (!w.isDestroyed()) w.webContents.send("jide:language", lang);
  }
}

/** Ansicht > Sprache: remembers the choice, applies it, tells the windows and the listeners (menu, titles). */
export function chooseLanguage(choice: LanguageChoice): void {
  writeLanguage(settingsFile(), choice);
  const lang = applyLanguage();
  broadcast(lang);
  for (const l of [...listeners]) l();
}

/** A page asks for the language synchronously while its preload runs, so the first paint is already right. */
export function registerLanguageIpc(): void {
  ipcMain.on("jide:language-get", (e) => {
    e.returnValue = currentLang();
  });
}
