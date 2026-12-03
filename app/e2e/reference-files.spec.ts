import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { examplesDir, launch, openExercise, setEditorText, useTempApp, userDataDir } from "./helpers";

useTempApp();

type Jide = { jide: import("../src/shared-types/api").JideApi };

const SUMME = "Summe zweier Zahlen";
const MAXIMUM = "Größere Zahl";
const MARKER = "// MEIN SUMMEN-CODE";

/** Opens Summe, writes something recognisable, waits until it is saved, goes back to the list. */
async function workOnSumme(app: ElectronApplication, page: Page): Promise<void> {
  await openExercise(page, SUMME);
  await setEditorText(app, page, `${MARKER}\nvoid main() {}\n`);
  await expect(page.getByTestId("save-status")).toHaveText("Gespeichert");
  await page.getByRole("button", { name: "← Aufgaben" }).click();
}

async function openDialog(page: Page) {
  await page.getByTestId("open-reference").click();
  const dialog = page.getByTestId("reference-dialog");
  await expect(dialog.getByRole("heading", { name: "Datei zum Nachschauen öffnen" })).toBeVisible();
  return dialog;
}

const summeRow = (page: Page) => page.getByTestId("reference-exercise").filter({ hasText: SUMME });

test("opens a file of another exercise as a read-only tab: copy works, nothing is saved, × closes it", async () => {
  const { app, page } = await launch();
  await workOnSumme(app, page);
  await openExercise(page, MAXIMUM);
  const maximumFile = join(userDataDir(), "workspaces", "maximum", "Maximum.java");
  const maximumBefore = readFileSync(maximumFile, "utf8");

  // the dashed button ends the Dateien panel; the dialog only knows exercises that were worked on
  const dialog = await openDialog(page);
  await expect(dialog).toContainText("Die Datei öffnet sich als eigener Tab, nur zum Ansehen. Du kannst daraus kopieren, aber nichts ändern.");
  await expect(dialog).toContainText("Hier stehen nur Aufgaben, an denen du schon gearbeitet hast.");
  await expect(dialog).toContainText("AUFGABEN");
  await expect(dialog).not.toContainText("SCRATCH");
  await expect(page.getByTestId("reference-exercise")).toHaveCount(1); // not Maximum (open), not Bankkonto (never worked on)
  await expect(summeRow(page).getByTestId("reference-status")).toHaveText("In Arbeit");
  await expect(page.getByTestId("reference-file")).toHaveCount(0); // closed until the row is opened
  await summeRow(page).click();
  await expect(page.getByTestId("reference-file")).toHaveText("J Summe.java");
  await page.getByTestId("reference-file").click();
  await expect(dialog).toHaveCount(0);

  // tab, Dateien section and blue line
  const tab = page.getByTestId("reference-tab");
  await expect(tab).toHaveText(`Summe.java · ${SUMME} ×`);
  await expect(page.getByTestId("reference-info")).toHaveText(`Nur zum Ansehen – aus „${SUMME}“ (in Arbeit). Kopieren geht, ändern nicht.`);
  await expect(page.getByTestId("reference-section")).toHaveText("Zum Nachschauen");
  await expect(page.getByTestId("reference-file-row")).toContainText(`aus „${SUMME}“`);
  await expect(page.locator(".monaco-editor .view-lines:visible")).toContainText("MEIN SUMMEN-CODE");

  // typing changes nothing; copying works
  await page.locator(".monaco-editor .view-lines:visible").click();
  await page.keyboard.type("ZZZ");
  await expect(page.locator(".monaco-editor .view-lines:visible")).not.toContainText("ZZZ");
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("ControlOrMeta+C");
  expect(await app.evaluate(({ clipboard }) => clipboard.readText())).toContain(MARKER);

  // no autosave, no compile markers: both exercises' files stay as they were, the status stays "Gespeichert"
  await expect(page.getByTestId("save-status")).toHaveText("Gespeichert");
  expect(readFileSync(maximumFile, "utf8")).toBe(maximumBefore);
  expect(readFileSync(join(userDataDir(), "workspaces", "summe", "Summe.java"), "utf8")).toContain(MARKER);

  // the open exercise's own file is still a normal editable tab
  await page.getByTestId("tabs").getByRole("button", { name: "Maximum.java" }).click();
  await expect(page.getByTestId("reference-info")).toHaveCount(0);
  await page.getByTestId("reference-file-row").click();
  await expect(page.getByTestId("reference-info")).toBeVisible();

  // opening it again switches to the tab instead of adding one
  await page.getByTestId("tabs").getByRole("button", { name: "Maximum.java" }).click();
  await openDialog(page);
  await summeRow(page).click();
  await page.getByTestId("reference-file").click();
  await expect(page.getByTestId("reference-tab")).toHaveCount(1);
  await expect(page.getByTestId("reference-file-row")).toHaveCount(1);

  // × on the tab closes it and goes back to the exercise's own file
  await page.getByTestId("reference-tab-close").click();
  await expect(page.getByTestId("reference-tab")).toHaveCount(0);
  await expect(page.getByTestId("reference-section")).toHaveCount(0);
  await expect(page.getByTestId("reference-info")).toHaveCount(0);
  await expect(page.locator(".monaco-editor .view-lines:visible")).not.toContainText("MEIN SUMMEN-CODE");

  // × in the Dateien row closes it too
  await openDialog(page);
  await summeRow(page).click();
  await page.getByTestId("reference-file").click();
  await expect(page.getByTestId("reference-tab")).toHaveCount(1);
  await page.getByTestId("reference-close").click();
  await expect(page.getByTestId("reference-tab")).toHaveCount(0);
  await expect(page.getByTestId("reference-section")).toHaveCount(0);
});

test("nothing worked on yet: the dialog says so", async () => {
  const { page } = await launch();
  await openExercise(page, MAXIMUM);
  const dialog = await openDialog(page);
  await expect(dialog.getByTestId("reference-empty")).toHaveText("Du hast noch keine andere Aufgabe bearbeitet.");
  await expect(dialog.getByTestId("reference-exercise")).toHaveCount(0);
});

test("leaving the exercise closes all reference tabs; Abbrechen opens nothing", async () => {
  const { app, page } = await launch();
  await workOnSumme(app, page);
  await openExercise(page, MAXIMUM);

  const dialog = await openDialog(page);
  await page.getByTestId("reference-cancel").click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByTestId("reference-tab")).toHaveCount(0);

  await openDialog(page);
  await summeRow(page).click();
  await page.getByTestId("reference-file").click();
  await expect(page.getByTestId("reference-tab")).toHaveCount(1);

  await page.getByRole("button", { name: "← Aufgaben" }).click();
  await openExercise(page, MAXIMUM);
  await expect(page.getByTestId("reference-tab")).toHaveCount(0);
  await expect(page.getByTestId("reference-section")).toHaveCount(0);
});

test("lists Scratch programs too, and a Scratch program's file opens without a status", async () => {
  const { app, page } = await launch();
  await openExercise(page, MAXIMUM);
  const created = await page.evaluate(() => (window as unknown as Jide).jide.scratchCreate("Mein Test"));
  expect((created as { ok: boolean }).ok).toBe(true);

  const dialog = await openDialog(page);
  await expect(dialog).toContainText("SCRATCH");
  await expect(dialog).not.toContainText("AUFGABEN"); // nothing else was worked on
  const row = page.getByTestId("reference-exercise").filter({ hasText: "Mein Test" });
  await expect(row.getByTestId("reference-status")).toHaveCount(0);
  await row.click();
  await page.getByTestId("reference-file").filter({ hasText: "Main.java" }).click();
  await expect(page.getByTestId("reference-tab")).toHaveText("Main.java · Mein Test ×");
  await expect(page.getByTestId("reference-info")).toHaveText("Nur zum Ansehen – aus „Mein Test“. Kopieren geht, ändern nicht.");
  void app;
});

test("the Code window shows the reference tabs and its × closes them", async () => {
  const { app, page } = await launch();
  await workOnSumme(app, page);
  await openExercise(page, MAXIMUM);
  await openDialog(page);
  await summeRow(page).click();
  await page.getByTestId("reference-file").click();
  await expect(page.getByTestId("reference-tab")).toHaveCount(1);

  await page.getByTestId("detach-code").click();
  let win: Page | undefined;
  await expect.poll(() => (win = app.windows().find((w) => w.url().includes("panel=code"))) !== undefined).toBe(true);
  await win!.waitForLoadState("domcontentloaded");
  await expect(win!.getByTestId("reference-tab")).toHaveText(`Summe.java · ${SUMME} ×`);
  await expect(win!.getByTestId("reference-info")).toContainText(`aus „${SUMME}“ (in Arbeit)`);
  await expect(win!.locator(".monaco-editor .view-lines:visible")).toContainText("MEIN SUMMEN-CODE");

  // a file opened while Code is detached appears there as well
  await page.getByTestId("reference-file-row").click();
  await win!.getByTestId("reference-tab-close").click();
  await expect(win!.getByTestId("reference-tab")).toHaveCount(0);
  await expect(page.getByTestId("reference-section")).toHaveCount(0);
});

test.describe("exam mode", () => {
  let examDir: string;
  test.beforeEach(() => {
    examDir = mkdtempSync(join(tmpdir(), "jide-exam-"));
    writeFileSync(join(examDir, "exam.json"), JSON.stringify({ mode: "exam", title: "Probe", handInPath: "P:\\", jdkPath: null, allowTests: true }));
    cpSync(join(examplesDir, "summe"), join(examDir, "exercises", "summe"), { recursive: true });
    cpSync(join(examplesDir, "maximum"), join(examDir, "exercises", "maximum"), { recursive: true });
  });
  test.afterEach(() => rmSync(examDir, { recursive: true, force: true }));

  test("no button, and main refuses the calls", async () => {
    const { page } = await launch({ JIDE_EXAM_DIR: examDir });
    await page.getByLabel("Vor- und Nachname").fill("Max Muster");
    await page.getByRole("button", { name: "Prüfung starten" }).click();
    await expect(page.locator('[data-testid="file-list"]:visible')).toBeVisible();
    await expect(page.getByTestId("open-reference")).toHaveCount(0);

    const refused = await page.evaluate(async () => {
      const api = (window as unknown as Jide).jide;
      return { list: await api.listReferenceFiles("summe"), read: await api.readReferenceFile("maximum", "Maximum.java") };
    });
    expect(refused.list).toEqual({ ok: false, message: "Dateien anderer Aufgaben gibt es in der Prüfung nicht." });
    expect(refused.read).toEqual({ ok: false, message: "Dateien anderer Aufgaben gibt es in der Prüfung nicht." });
  });
});
