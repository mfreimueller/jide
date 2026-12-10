import type { BaseWindow, MenuItemConstructorOptions } from "electron";
import { translate, type AppKey, type Lang } from "../i18n";
import type { LanguageChoice, ThemeChoice } from "./settings";

export interface MenuOptions {
  platform: NodeJS.Platform;
  appName: string;
  /** Online mode only: adds "Abmelden…". */
  online: boolean;
  theme: ThemeChoice;
  onTheme: (theme: ThemeChoice) => void;
  /** The language the labels are written in. */
  lang: Lang;
  /** The remembered choice of Ansicht > Sprache. */
  language: LanguageChoice;
  onLanguage: (language: LanguageChoice) => void;
  /** False when exam.json fixes the language: then there is no Sprache submenu. */
  languageSwitch: boolean;
  onLogout: () => void;
  /** Exam mode: no Datei > "Speichern unter …". */
  exam: boolean;
  /** Datei > Speichern unter … (Ctrl/Cmd+Shift+S): the focused window saves its open project as a ZIP. */
  onSaveAs: (window?: BaseWindow) => void;
  /** False while a teacher preview is open: nothing of it can be saved (default true). */
  saveAsEnabled?: boolean;
  /** Ansicht > Editor-Schrift (Ctrl/Cmd +, -, 0): only the code editor's font size. The app has no window zoom. */
  onEditorFont: (action: FontAction) => void;
}

export type FontAction = "reset" | "in" | "out";

const THEMES: { id: ThemeChoice; label: AppKey }[] = [
  { id: "light", label: "menu.light" },
  { id: "dark", label: "menu.dark" },
  { id: "system", label: "menu.system" }
];

/** The language names are written in their own language, whatever the app language is; only "System" is translated. */
const LANGUAGES: { id: LanguageChoice; label: AppKey }[] = [
  { id: "system", label: "menu.system" },
  { id: "de", label: "menu.languageDe" },
  { id: "en", label: "menu.languageEn" }
];

/**
 * Electron's default menu (as roles) for every mode, with the View menu renamed "Ansicht" (View) and
 * "Darstellung" (Hell / Dunkel / System) and "Sprache" (System / Deutsch / English) at its end.
 * No Help menu: its only items open electronjs.org. The labels follow `o.lang`.
 */
export function buildMenuTemplate(o: MenuOptions): MenuItemConstructorOptions[] {
  const t = (key: AppKey): string => translate(o.lang, key);
  const logout: MenuItemConstructorOptions[] = o.online
    ? [{ id: "logout", label: t("menu.logout"), click: () => o.onLogout() }, { type: "separator" }]
    : [];
  const saveAs: MenuItemConstructorOptions[] = o.exam
    ? []
    : [{ id: "save-as", label: t("menu.saveAs"), accelerator: "CommandOrControl+Shift+S", enabled: o.saveAsEnabled !== false, click: (_item, window) => o.onSaveAs(window) }];
  const ansicht: MenuItemConstructorOptions = {
    id: "ansicht",
    label: t("menu.view"),
    submenu: [
      { role: "reload" },
      { role: "forceReload" },
      { role: "toggleDevTools" },
      { type: "separator" },
      { id: "editor-font-reset", label: t("menu.fontReset"), accelerator: "CommandOrControl+0", click: () => o.onEditorFont("reset") },
      { id: "editor-font-in", label: t("menu.fontIn"), accelerator: "CommandOrControl+Plus", click: () => o.onEditorFont("in") },
      // Ctrl+= as well, without Shift (hidden duplicate)
      { id: "editor-font-in-alt", label: t("menu.fontIn"), accelerator: "CommandOrControl+=", visible: false, acceleratorWorksWhenHidden: true, click: () => o.onEditorFont("in") },
      { id: "editor-font-out", label: t("menu.fontOut"), accelerator: "CommandOrControl+-", click: () => o.onEditorFont("out") },
      { type: "separator" },
      { role: "togglefullscreen" },
      { type: "separator" },
      {
        id: "darstellung",
        label: t("menu.appearance"),
        submenu: THEMES.map(({ id, label }) => ({
          id: `theme-${id}`,
          label: t(label),
          type: "radio" as const,
          checked: o.theme === id,
          click: () => o.onTheme(id)
        }))
      },
      ...(o.languageSwitch
        ? [
            {
              id: "sprache",
              label: t("menu.language"),
              submenu: LANGUAGES.map(({ id, label }) => ({
                id: `language-${id}`,
                label: id === "system" ? t(label) : translate(id, label),
                type: "radio" as const,
                checked: o.language === id,
                click: () => o.onLanguage(id)
              }))
            }
          ]
        : [])
    ]
  };
  return o.platform === "darwin"
    ? [
        {
          label: o.appName,
          submenu: [
            { role: "about" },
            { type: "separator" },
            ...logout,
            { role: "services" },
            { type: "separator" },
            { role: "hide" },
            { role: "hideOthers" },
            { role: "unhide" },
            { type: "separator" },
            { role: "quit" }
          ]
        },
        ...(o.exam ? [] : [{ id: "datei", label: t("menu.file"), submenu: saveAs }]),
        { role: "editMenu" },
        ansicht,
        { role: "windowMenu" }
      ]
    : [
        { id: "datei", label: t("menu.file"), submenu: [...(o.exam ? [] : [...saveAs, { type: "separator" as const }]), ...logout, { role: "quit" }] },
        { role: "editMenu" },
        ansicht,
        { role: "windowMenu" }
      ];
}
