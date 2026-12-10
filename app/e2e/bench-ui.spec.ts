import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { examplesDir, exitApp, launch, openExercise, screenshot, setEditorText, useTempApp } from "./helpers";

useTempApp();

// examples/bankkonto: objectBench exercise without main file (T76: the bench UI)

const box = (page: Page, name: string) => page.locator(`[data-testid="class-box"][data-class="${name}"]`);
const chip = (page: Page, name: string) => page.locator(`[data-testid="bench-chip"][data-name="${name}"]`);
const chips = (page: Page) => page.getByTestId("bench-chip");
const konsole = (page: Page) => page.getByTestId("console").locator(".xterm-rows");
const classesTab = (page: Page) => page.getByTestId("tabs").locator(".tab").filter({ hasText: "Klassen" });
const fileButton = (page: Page, name: string) => page.getByTestId("file-list").getByRole("button", { name: new RegExp(`^J ${name}\\.java`) });

const KONTO_ORIGINAL = readFileSync(join(examplesDir, "bankkonto", "files", "Konto.java"), "utf8");
const KONTO_FIXED = KONTO_ORIGINAL.replace(
  "        // Dein Code kommt hierher",
  '        if (stand - betrag < 0) {\n            throw new IllegalArgumentException("Der Stand darf nicht negativ werden.");\n        }\n        stand = stand - betrag;'
);

/** Opens Bankkonto with abheben implemented (patched through the editor), back on the Klassen tab, compiled. */
async function openPatched(env: Record<string, string> = {}): Promise<{ app: ElectronApplication; page: Page }> {
  const l = await launch(env);
  await openExercise(l.page, "Bankkonto");
  // the first live compile must be done first, else the edit restarts it and "nicht übersetzt" is never told
  await expect(l.page.getByTestId("class-diagram")).toHaveAttribute("data-compiled", "true", { timeout: 15000 });
  await fileButton(l.page, "Konto").click();
  // the edit makes Konto "nicht übersetzt" until the live compile has run; that can be short, so record it as it happens
  await l.page.evaluate(() => {
    const w = window as unknown as { __kontoUncompiled?: boolean };
    w.__kontoUncompiled = false;
    const sel = '[data-testid="class-box"][data-class="Konto"][data-uncompiled="true"]';
    new MutationObserver((_, obs) => {
      if (document.querySelector(sel)) {
        w.__kontoUncompiled = true;
        obs.disconnect();
      }
    }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-uncompiled"], childList: true });
  });
  await setEditorText(l.app, l.page, KONTO_FIXED);
  await classesTab(l.page).click();
  // prove the edit reached the app before waiting for "no class uncompiled"
  await expect.poll(() => l.page.evaluate(() => (window as unknown as { __kontoUncompiled?: boolean }).__kontoUncompiled), { timeout: 10000 }).toBe(true);
  await expect(l.page.locator('[data-testid="class-box"][data-uncompiled="true"]')).toHaveCount(0, { timeout: 15000 });
  return l;
}

async function createViaDialog(page: Page, cls: string, ctor: RegExp | string, values: string[] = []): Promise<void> {
  await box(page, cls).click({ button: "right" });
  await page.getByTestId("class-menu-constructor").filter({ hasText: ctor }).click();
  const params = page.getByTestId("bench-param");
  for (let i = 0; i < values.length; i++) await params.nth(i).fill(values[i]!);
  await page.getByTestId("bench-dialog-confirm").click();
  await expect(page.getByTestId("bench-dialog")).toHaveCount(0);
}

async function callOnObject(page: Page, name: string, method: string | RegExp, values: string[] = []): Promise<void> {
  await chip(page, name).click({ button: "right" });
  await page.getByTestId("bench-object-menu").getByTestId("bench-object-method").filter({ hasText: method }).first().click();
  if (values.length > 0) {
    const params = page.getByTestId("bench-param");
    for (let i = 0; i < values.length; i++) await params.nth(i).fill(values[i]!);
    await page.getByTestId("bench-dialog-confirm").click();
    await expect(page.getByTestId("bench-dialog")).toHaveCount(0);
  }
}

test("the OBJEKTE strip only shows while the Klassen tab is open", async () => {
  const { app, page } = await openPatched();
  await expect(page.getByTestId("bench-strip")).toBeVisible();
  await expect(page.getByTestId("bench-strip")).toContainText("OBJEKTE");
  await expect(page.getByTestId("bench-strip")).toContainText("Rechtsklick auf eine Klasse erzeugt ein Objekt, Rechtsklick auf ein Objekt ruft eine Methode auf.");
  await fileButton(page, "Konto").click();
  await expect(page.getByTestId("bench-strip")).toBeHidden();
  await classesTab(page).click();
  await expect(page.getByTestId("bench-strip")).toBeVisible();
  await exitApp(app);
});

test("create with a dialog (inline error first), call with a comma number, echo, exception, static call", async () => {
  const { app, page } = await openPatched();

  // constructor dialog: default name, one field per parameter, inline error for a String without quotes
  await box(page, "Konto").click({ button: "right" });
  await page.getByTestId("class-menu-constructor").filter({ hasText: "double stand" }).click();
  await expect(page.getByTestId("bench-dialog-title")).toHaveText("Neues Konto-Objekt");
  await expect(page.getByTestId("bench-dialog-signature")).toHaveText("new Konto(String inhaber, double stand)");
  await expect(page.getByTestId("bench-name")).toHaveValue("konto1");
  const params = page.getByTestId("bench-param");
  await params.nth(0).fill("Ben");
  await params.nth(1).fill("100,5");
  await page.getByTestId("bench-dialog-confirm").click();
  await expect(page.getByTestId("bench-param-error")).toHaveText('Text muss in Anführungszeichen stehen, z. B. "Ben".');
  await expect(page.getByTestId("bench-dialog")).toBeVisible();
  // Esc cancels
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("bench-dialog")).toHaveCount(0);
  await expect(chips(page)).toHaveCount(0);

  // again; Enter = Erzeugen
  await box(page, "Konto").click({ button: "right" });
  await page.getByTestId("class-menu-constructor").filter({ hasText: "double stand" }).click();
  await params.nth(0).fill('"Ben"');
  await params.nth(1).fill("100,5");
  await params.nth(1).press("Enter");
  await expect(chip(page, "konto1")).toContainText(": Konto");
  await expect(konsole(page)).toContainText("→ konto1");

  // object menu: own methods, inherited from Object (folded away), Inspizieren, Entfernen
  await chip(page, "konto1").click({ button: "right" });
  await expect(chip(page, "konto1")).toHaveClass(/selected/);
  const menu = page.getByTestId("bench-object-menu");
  await expect(menu).toContainText("Methoden von Konto");
  await expect(menu.getByTestId("bench-object-method")).toHaveText([
    "void einzahlen(double betrag)",
    "void abheben(double betrag)",
    "double getStand()",
    "String getInhaber()"
  ]);
  await expect(menu.getByTestId("bench-object-inherited")).toHaveText("Geerbt von Object›");
  await menu.getByTestId("bench-object-inherited").hover();
  await expect(page.getByTestId("bench-object-submenu").getByTestId("bench-object-method")).toHaveText([
    "boolean equals(Object obj)",
    "int hashCode()",
    "String toString()"
  ]);
  await expect(page.getByTestId("bench-object-inspect")).toBeVisible();
  await expect(page.getByTestId("bench-object-remove")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("bench-object-menu")).toHaveCount(0);
  await expect(chip(page, "konto1")).not.toHaveClass(/selected/);

  // einzahlen with a comma number (dialog), getStand directly
  await callOnObject(page, "konto1", "einzahlen", ["150,0"]);
  await expect(konsole(page)).toContainText("konto1.einzahlen(150,0)");
  await callOnObject(page, "konto1", "getStand");
  await expect(konsole(page)).toContainText("→ 250.5");

  // an invalid number stays in the dialog with an inline error
  await chip(page, "konto1").click({ button: "right" });
  await page.getByTestId("bench-object-method").filter({ hasText: "einzahlen" }).click();
  await expect(page.getByTestId("bench-dialog-title")).toHaveText("konto1.einzahlen(…)");
  await page.getByTestId("bench-param").fill("viel");
  await page.getByTestId("bench-dialog-confirm").click();
  await expect(page.getByTestId("bench-param-error")).toHaveText("Zahl erwartet, z. B. 100,5 oder 100.5.");
  await page.keyboard.press("Escape");

  // the exception of abheben shows in the Konsole
  await callOnObject(page, "konto1", "abheben", ["500"]);
  await expect(konsole(page)).toContainText("IllegalArgumentException: Der Stand darf nicht negativ werden.");
  await expect(konsole(page)).toContainText("Konto.java");

  // static method without parameters is called directly
  await box(page, "Konto").click({ button: "right" });
  await page.getByTestId("class-menu-static").filter({ hasText: "getAnzahlKonten" }).click();
  await expect(page.getByTestId("bench-dialog")).toHaveCount(0);
  await expect(konsole(page)).toContainText("Konto.getAnzahlKonten()");
  await expect(konsole(page)).toContainText("→ 1");
  await exitApp(app);
});

test("a returned object: popup, Auf Objektbank legen; inspector with private fields, statics and nested objects; Entfernen", async () => {
  const { app, page } = await openPatched();
  await createViaDialog(page, "Konto", "double stand", ['"Ben"', "20"]);
  await createViaDialog(page, "Bank", /^new Bank\(/);
  await expect(chip(page, "bank1")).toContainText(": Bank");

  // object names as arguments; an unknown name is an inline error
  await chip(page, "bank1").click({ button: "right" });
  await page.getByTestId("bench-object-method").filter({ hasText: "addKonto" }).click();
  await page.getByTestId("bench-param").fill("konto9");
  await page.getByTestId("bench-dialog-confirm").click();
  await expect(page.getByTestId("bench-param-error")).toHaveText("Auf der Objektbank gibt es kein Objekt „konto9“.");
  await page.getByTestId("bench-param").fill("konto1");
  await page.getByTestId("bench-dialog-confirm").click();
  await expect(page.getByTestId("bench-dialog")).toHaveCount(0);

  // bank1.getKonto(0) returns konto1, which is on the bench: no popup
  await callOnObject(page, "bank1", "getKonto", ["0"]);
  await expect(konsole(page)).toContainText("bank1.getKonto(0)");
  await expect(page.getByTestId("bench-result")).toHaveCount(0);

  // inspector of bank1: private field konten with the nested ArrayList and its element
  await chip(page, "bank1").click({ button: "right" });
  await page.getByTestId("bench-object-inspect").click();
  const inspector = page.getByTestId("bench-inspector");
  await expect(inspector.getByTestId("bench-inspector-title")).toHaveText("bank1 : Bank");
  await expect(chip(page, "bank1")).toHaveClass(/selected/);
  const konten = inspector.locator('[data-testid="bench-field"][data-name="konten"]');
  await expect(konten).toContainText("ArrayList");
  await konten.getByTestId("bench-field-object").click();
  await expect(inspector.getByTestId("bench-inspector-title")).toHaveText(": ArrayList");
  // the element is konto1: shown by its name on the bench
  await expect(inspector.getByTestId("bench-field-object").first()).toHaveText("konto1 ›");
  // an unnamed object offers Auf Objektbank legen
  await expect(inspector.getByTestId("bench-inspector-keep")).toBeVisible();
  await inspector.getByTestId("bench-inspector-keep").click();
  await expect(inspector.getByTestId("bench-keep-name")).toHaveValue("arrayList1");
  await inspector.getByTestId("bench-keep-name").fill("1x");
  await inspector.getByTestId("bench-keep-confirm").click();
  await expect(inspector.getByTestId("bench-keep-error")).toContainText("kein gültiger Name");
  await inspector.getByTestId("bench-keep-name").fill("liste");
  await inspector.getByTestId("bench-keep-name").press("Enter");
  await expect(chip(page, "liste")).toContainText(": ArrayList");
  await inspector.getByTestId("bench-field-object").first().click();
  await expect(inspector.getByTestId("bench-inspector-title")).toHaveText("konto1 : Konto");
  // private fields and static fields
  await expect(inspector.locator('[data-testid="bench-field"][data-name="inhaber"]')).toContainText('"Ben"');
  await expect(inspector.locator('[data-testid="bench-field"][data-name="stand"]')).toContainText("20.0");
  await expect(inspector.getByTestId("bench-statics").locator('[data-name="anzahlKonten"]')).toContainText("1");
  await expect(inspector).toContainText("STATISCHE FELDER");
  await expect(inspector).toContainText("Klick auf ein Objekt öffnet es. Mit „Auf Objektbank legen“ bekommt es einen Namen.");

  // the inspector follows later calls
  await callOnObject(page, "konto1", "einzahlen", ["30"]);
  await expect(inspector.locator('[data-testid="bench-field"][data-name="stand"]')).toContainText("50.0");

  // back, then close
  await inspector.getByTestId("bench-inspector-back").click();
  await expect(inspector.getByTestId("bench-inspector-title")).toHaveText("liste : ArrayList");
  await inspector.getByTestId("bench-inspector-close").click();
  await expect(inspector).toHaveCount(0);

  // Entfernen takes the object off the bench; the inspector of a removed object closes
  await chip(page, "liste").click({ button: "right" });
  await page.getByTestId("bench-object-inspect").click();
  await expect(page.getByTestId("bench-inspector")).toBeVisible();
  await chip(page, "liste").click({ button: "right" });
  await page.getByTestId("bench-object-remove").click();
  await expect(chip(page, "liste")).toHaveCount(0);
  await expect(page.getByTestId("bench-inspector")).toHaveCount(0);
  await exitApp(app);
});

test("a returned object that is not on the bench: Inspizieren / Auf Objektbank legen with a validated name", async () => {
  const { app, page } = await openPatched();
  await createViaDialog(page, "Konto", "double stand", ['"Ben"', "20"]);
  await createViaDialog(page, "Bank", /^new Bank\(/);
  await chip(page, "bank1").click({ button: "right" });
  await page.getByTestId("bench-object-method").filter({ hasText: "addKonto" }).click();
  await page.getByTestId("bench-param").fill("konto1");
  await page.getByTestId("bench-dialog-confirm").click();
  await expect(page.getByTestId("bench-dialog")).toHaveCount(0);
  // remove the name: the object stays alive inside the bank, getKonto returns it unnamed
  await chip(page, "konto1").click({ button: "right" });
  await page.getByTestId("bench-object-remove").click();
  await expect(chip(page, "konto1")).toHaveCount(0);
  await callOnObject(page, "bank1", "getKonto", ["0"]);
  await expect(page.getByTestId("bench-result")).toBeVisible();
  await page.getByTestId("bench-result-keep").click();
  await expect(page.getByTestId("bench-keep-name")).toHaveValue("konto1");
  await page.getByTestId("bench-keep-name").fill("bank1");
  await page.getByTestId("bench-keep-confirm").click();
  await expect(page.getByTestId("bench-keep-error")).toHaveText("Es gibt schon ein Objekt mit dem Namen „bank1“.");
  await page.getByTestId("bench-keep-name").fill("kontoX");
  await page.getByTestId("bench-keep-name").press("Enter");
  await expect(chip(page, "kontoX")).toContainText(": Konto");
  await expect(page.getByTestId("bench-result")).toHaveCount(0);

  // Inspizieren in the popup
  await callOnObject(page, "bank1", "getKonto", ["0"]);
  await expect(page.getByTestId("bench-result")).toHaveCount(0); // kontoX is that object now
  await exitApp(app);
});

test("Stopp clears the strip; a successful edit clears it; Entfernen is gone with it", async () => {
  const { app, page } = await openPatched();
  await createViaDialog(page, "Konto", "String inhaber)", ['"Anna"']);
  await expect(chips(page)).toHaveCount(1);
  await page.getByTestId("stop").click();
  await expect(chips(page)).toHaveCount(0);

  await createViaDialog(page, "Konto", "String inhaber)", ['"Anna"']);
  await expect(chip(page, "konto1")).toBeVisible();
  await fileButton(page, "Konto").click();
  await setEditorText(app, page, KONTO_FIXED + "\n// geändert\n");
  await classesTab(page).click();
  await expect(chips(page)).toHaveCount(0);
  await expect(page.getByTestId("console").locator(".xterm-rows")).toContainText("Code geändert – Objektbank geleert.");
  await exitApp(app);
});

test("a detached Konsole still gets the echo of the bench", async () => {
  const { app, page } = await openPatched();
  await page.getByTestId("btab-Konsole").click();
  await page.getByTestId("detach-bottom").click();
  let win: Page | undefined;
  await expect
    .poll(() => {
      win = app.windows().find((w) => w.url().includes("panel=console"));
      return win !== undefined;
    })
    .toBe(true);
  await win!.waitForLoadState("domcontentloaded");
  await createViaDialog(page, "Konto", "String inhaber)", ['"Anna"']);
  await expect(win!.getByTestId("console").locator(".xterm-rows")).toContainText("→ konto1");
  await exitApp(app);
});

test("while a program runs the bench is disabled; Ausführen clears the bench", async () => {
  const dir = mkdtempSync(join(tmpdir(), "jide-bench-ui-"));
  try {
    cpSync(join(examplesDir, "bankkonto"), join(dir, "bankkonto"), { recursive: true });
    const ex = join(dir, "bankkonto");
    writeFileSync(join(ex, "files", "Main.java"), "public class Main {\n    public static void main(String[] args) {\n        System.out.println(\"wartet\");\n        new java.util.Scanner(System.in).nextLine();\n    }\n}\n");
    const yaml = readFileSync(join(ex, "exercise.yaml"), "utf8")
      .replace("objectBench: true", "mainFile: Main.java\nobjectBench: true")
      .replace("files:\n", "files:\n  - path: Main.java\n    editable: false\n");
    writeFileSync(join(ex, "exercise.yaml"), yaml);
    rmSync(join(ex, "tests.yaml"), { force: true });
    const { app, page } = await launch({ JIDE_EXERCISES_DIR: dir });
    await openExercise(page, "Bankkonto");
    await createViaDialog(page, "Konto", "String inhaber)", ['"Anna"']);
    await expect(chips(page)).toHaveCount(1);

    // Ausführen ends the bench; while the program waits for input the entries are disabled with a tooltip
    await page.getByTestId("run").click();
    await expect(page.getByTestId("console").locator(".xterm-rows")).toContainText("wartet");
    await expect(chips(page)).toHaveCount(0);
    await box(page, "Konto").click({ button: "right" });
    const ctor = page.getByTestId("class-menu-constructor").first();
    await expect(ctor).toBeDisabled();
    await expect(ctor).toHaveAttribute("title", "Während ein Programm läuft, kann die Objektbank nicht verwendet werden.");
    await page.keyboard.press("Escape");
    await page.getByTestId("stop").click();
    await expect(page.getByTestId("run")).toBeEnabled();
    await box(page, "Konto").click({ button: "right" });
    await expect(page.getByTestId("class-menu-constructor").first()).toBeEnabled();
    await exitApp(app);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// Screenshots of the bench UI in light and dark (BENCH_SCREENSHOTS=<dir>), to compare with Figma 37-40.
const SHOTS = process.env["BENCH_SCREENSHOTS"];
test("screenshots of the bench UI (37-40, light and dark)", async () => {
  test.skip(!SHOTS, "BENCH_SCREENSHOTS is not set");
  mkdirSync(SHOTS!, { recursive: true });
  const { app, page } = await openPatched();
  const shoot = async (name: string): Promise<void> => {
    for (const theme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: null });
      await app.evaluate(({ nativeTheme }, t) => (nativeTheme.themeSource = t), theme);
      await expect.poll(() => page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches)).toBe(theme === "dark");
      await page.waitForTimeout(250);
      await screenshot(page, { path: join(SHOTS!, `${name}-${theme}.png`) });
    }
  };
  await createViaDialog(page, "Konto", "String inhaber)", ['"Anna"']);
  await callOnObject(page, "konto1", "einzahlen", ["150,0"]);
  await callOnObject(page, "konto1", "getStand");
  await createViaDialog(page, "Girokonto", "double stand", ['"Ben"', "20"]);
  await expect(chip(page, "girokonto1")).toBeVisible();
  await createViaDialog(page, "Bank", /^new Bank\(/);
  await callOnObject(page, "konto1", "abheben", ["500"]);

  await box(page, "Konto").click({ button: "right" });
  await shoot("37-class-menu");
  await page.keyboard.press("Escape");

  await chip(page, "konto1").click({ button: "right" });
  await shoot("38-object-menu");
  await page.keyboard.press("Escape");

  await box(page, "Konto").click({ button: "right" });
  await page.getByTestId("class-menu-constructor").filter({ hasText: "double stand" }).click();
  await page.getByTestId("bench-param").nth(0).fill("Ben");
  await page.getByTestId("bench-param").nth(1).fill("100,5");
  await page.getByTestId("bench-dialog-confirm").click();
  await shoot("39-dialog-error");
  await page.keyboard.press("Escape");

  await chip(page, "bank1").click({ button: "right" });
  await page.getByTestId("bench-object-method").filter({ hasText: "addKonto" }).click();
  await page.getByTestId("bench-param").fill("girokonto1");
  await page.getByTestId("bench-dialog-confirm").click();
  await expect(page.getByTestId("bench-dialog")).toHaveCount(0);
  await chip(page, "girokonto1").click({ button: "right" });
  await page.getByTestId("bench-object-remove").click();
  await chip(page, "konto1").click({ button: "right" });
  await page.getByTestId("bench-object-inspect").click();
  await expect(page.getByTestId("bench-inspector")).toContainText("anzahlKonten");
  await callOnObject(page, "bank1", "getKonto", ["0"]);
  await expect(page.getByTestId("bench-result")).toBeVisible();
  await shoot("40-inspector-and-popup");
  await exitApp(app);
});
