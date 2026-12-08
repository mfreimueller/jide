import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { card, examplesDir, exitApp, launch, newUserData, setEditorText, useTempApp } from "./helpers";

useTempApp();

// helpers.ts pins every spec to German (JIDE_LANG=de); an empty value switches that off here.
const UNPINNED = { JIDE_LANG: "" };

type Choice = "system" | "de" | "en";

const SUMME = "Summe zweier Zahlen";

/** Writes settings.json of a user data folder before the app starts. */
function storeLanguage(userData: string, language: Choice): void {
  writeFileSync(join(userData, "settings.json"), JSON.stringify({ language }));
}

/** Clicks Ansicht > Sprache > <choice> like a student would. */
async function choose(app: ElectronApplication, choice: Choice): Promise<void> {
  await app.evaluate(({ Menu }, c) => {
    Menu.getApplicationMenu()!.getMenuItemById(`language-${c}`)!.click();
  }, choice);
}

const checked = (app: ElectronApplication) =>
  app.evaluate(({ Menu }) =>
    ["system", "de", "en"].filter((c) => Menu.getApplicationMenu()!.getMenuItemById(`language-${c}`)!.checked)
  );

/** The custom labels of the menu, read from the real application menu. */
const menuLabels = (app: ElectronApplication) =>
  app.evaluate(({ Menu }) => {
    const m = Menu.getApplicationMenu()!;
    const label = (id: string) => m.getMenuItemById(id)?.label ?? null;
    return {
      file: label("datei"),
      saveAs: label("save-as"),
      view: label("ansicht"),
      appearance: label("darstellung"),
      light: label("theme-light"),
      dark: label("theme-dark"),
      language: label("sprache"),
      fontReset: label("editor-font-reset"),
      fontIn: label("editor-font-in"),
      fontOut: label("editor-font-out"),
      names: ["language-system", "language-de", "language-en"].map(label)
    };
  });

const htmlLang = (page: Page) => page.evaluate(() => document.documentElement.lang);
const pill = (page: Page) => card(page, SUMME).getByTestId("kind");

const ENGLISH_MENU = {
  file: "File",
  saveAs: "Save As…",
  view: "View",
  appearance: "Appearance",
  light: "Light",
  dark: "Dark",
  language: "Language",
  fontReset: "Default Editor Font Size",
  fontIn: "Larger Editor Font",
  fontOut: "Smaller Editor Font",
  names: ["System", "Deutsch", "English"]
};

const GERMAN_MENU = {
  file: "Datei",
  saveAs: "Speichern unter…",
  view: "Ansicht",
  appearance: "Darstellung",
  light: "Hell",
  dark: "Dunkel",
  language: "Sprache",
  fontReset: "Editor-Schrift Standardgröße",
  fontIn: "Editor-Schrift größer",
  fontOut: "Editor-Schrift kleiner",
  names: ["System", "Deutsch", "English"]
};

test("the stored English choice gives an English menu and an English card pill", async () => {
  const ud = newUserData();
  storeLanguage(ud, "en");
  const { app, page } = await launch(UNPINNED, ud);
  expect(await menuLabels(app)).toEqual(ENGLISH_MENU);
  expect(await checked(app)).toEqual(["en"]);
  await expect(pill(page)).toHaveText("Required");
  await expect(pill(page)).toHaveAttribute("data-kind", "pflicht");
  expect(await htmlLang(page)).toBe("en");
});

test("JIDE_LANG wins over the stored choice (the other specs rely on it)", async () => {
  const ud = newUserData();
  storeLanguage(ud, "en");
  const { app, page } = await launch({ JIDE_LANG: "de" }, ud);
  expect(await menuLabels(app)).toEqual(GERMAN_MENU);
  await expect(pill(page)).toHaveText("Pflicht");
  expect(await htmlLang(page)).toBe("de");
});

test("switching in Ansicht > Sprache changes menu, page and html lang live, and is remembered", async () => {
  const ud = newUserData();
  storeLanguage(ud, "de");
  const { app, page } = await launch(UNPINNED, ud);
  expect(await menuLabels(app)).toEqual(GERMAN_MENU);
  await expect(pill(page)).toHaveText("Pflicht");
  expect(await htmlLang(page)).toBe("de");

  await choose(app, "en");
  await expect(pill(page)).toHaveText("Required");
  await expect.poll(() => htmlLang(page)).toBe("en");
  expect(await menuLabels(app)).toEqual(ENGLISH_MENU);
  expect(await checked(app)).toEqual(["en"]);
  expect(JSON.parse(readFileSync(join(ud, "settings.json"), "utf8"))).toEqual({ language: "en" });
  // no reload: the exercise cards are still the same page
  await expect(card(page, SUMME)).toBeVisible();

  await choose(app, "de");
  await expect(pill(page)).toHaveText("Pflicht");
  expect(await menuLabels(app)).toEqual(GERMAN_MENU);
  expect(await checked(app)).toEqual(["de"]);

  await choose(app, "en");
  await exitApp(app);
  const second = await launch(UNPINNED, ud);
  expect(await menuLabels(second.app)).toEqual(ENGLISH_MENU);
  await expect(pill(second.page)).toHaveText("Required");
});

test("System is stored and follows the OS language (German unless the OS is English)", async () => {
  const ud = newUserData();
  storeLanguage(ud, "en");
  const { app, page } = await launch(UNPINNED, ud);
  await choose(app, "system");
  expect(await checked(app)).toEqual(["system"]);
  expect(JSON.parse(readFileSync(join(ud, "settings.json"), "utf8"))).toEqual({ language: "system" });
  const expected = await app.evaluate(({ app: a }) => {
    const preferred = a.getPreferredSystemLanguages();
    const list = preferred.length > 0 ? preferred : [a.getLocale()];
    const first = list.map((l) => l.split(/[-_]/)[0].toLowerCase()).find((l) => l === "de" || l === "en");
    return first ?? "de";
  });
  await expect(pill(page)).toHaveText(expected === "en" ? "Required" : "Pflicht");
});

function examFolder(language?: "de" | "en"): string {
  const dir = mkdtempSync(join(tmpdir(), "jide-exam-lang-"));
  writeFileSync(
    join(dir, "exam.json"),
    JSON.stringify({ mode: "exam", title: "Probe", handInPath: "P:\\", jdkPath: null, allowTests: true, ...(language ? { language } : {}) })
  );
  mkdirSync(join(dir, "exercises"), { recursive: true });
  cpSync(join(examplesDir, "summe"), join(dir, "exercises", "summe"), { recursive: true });
  return dir;
}

test("exam.json language wins over the stored choice and hides the Sprache menu", async () => {
  const ud = newUserData();
  storeLanguage(ud, "de");
  const { app, page } = await launch({ ...UNPINNED, JIDE_EXAM_DIR: examFolder("en") }, ud);
  const labels = await menuLabels(app);
  expect(labels.view).toBe("View");
  expect(labels.appearance).toBe("Appearance");
  expect(labels.language).toBeNull();
  expect(labels.names).toEqual([null, null, null]);
  await expect(page.getByTestId("exam-start")).toBeVisible();
  expect(await htmlLang(page)).toBe("en");
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getTitle())).toBe("J;DE – Exam Mode");
});

test("exam.json without language: the Sprache menu is there and the switch works", async () => {
  const ud = newUserData();
  storeLanguage(ud, "de");
  const { app } = await launch({ ...UNPINNED, JIDE_EXAM_DIR: examFolder() }, ud);
  expect((await menuLabels(app)).language).toBe("Sprache");
  expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getTitle())).toBe("J;DE – Prüfungsmodus");
  await choose(app, "en");
  expect((await menuLabels(app)).language).toBe("Language");
  await expect
    .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getTitle()))
    .toBe("J;DE – Exam Mode");
});

test("exam.json language de keeps German although the OS or the stored choice says English", async () => {
  const ud = newUserData();
  storeLanguage(ud, "en");
  const { app } = await launch({ ...UNPINNED, JIDE_EXAM_DIR: examFolder("de") }, ud);
  const labels = await menuLabels(app);
  expect(labels.view).toBe("Ansicht");
  expect(labels.language).toBeNull();
});

const SUMME_RIGHT = `void main() {
    Scanner sc = new Scanner(System.in);
    int a = sc.nextInt();
    int b = sc.nextInt();
    IO.println("Summe: " + (a + b));
}
`;

test("English: exercise list, editor toolbar and a test result are translated", async () => {
  const ud = newUserData();
  storeLanguage(ud, "en");
  const { app, page } = await launch(UNPINNED, ud);
  const open = card(page, SUMME).getByRole("button", { name: /^(Open|Continue|View)$/ });
  await expect(open).toBeVisible();
  await open.click();
  await expect(page.locator(".monaco-editor .view-lines:visible").first()).toBeVisible();
  await expect(page.getByTestId("run")).toContainText("Run");
  await expect(page.getByTestId("test")).toContainText("Test");
  await expect(page.getByTestId("save-status")).toHaveText(/Saved|Saving/);
  await setEditorText(app, page, SUMME_RIGHT);
  await page.getByTestId("test").click();
  await expect(page.getByTestId("tests-banner")).toContainText("Your code looks right!");
  await expect(page.getByTestId("tests-banner")).toContainText("3 of 3 tests passed");
  await exitApp(app);
});

test("English: the exam start screen is translated", async () => {
  const ud = newUserData();
  storeLanguage(ud, "en");
  const { app, page } = await launch({ ...UNPINNED, JIDE_EXAM_DIR: examFolder() }, ud);
  await expect(page.getByTestId("exam-start")).toBeVisible();
  await expect(page.getByTestId("exam-start-button")).toHaveText("Start exam");
  await exitApp(app);
});
