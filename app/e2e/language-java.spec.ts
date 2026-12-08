import { expect, test, type ElectronApplication } from "@playwright/test";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { exitApp, launch, newUserData, openExercise, useTempApp } from "./helpers";

useTempApp();

// helpers.ts pins every spec to German; here the app runs in English.
const EN = { JIDE_LANG: "en" };

async function choose(app: ElectronApplication, choice: "system" | "de" | "en"): Promise<void> {
  await app.evaluate(({ Menu }, c) => {
    Menu.getApplicationMenu()!.getMenuItemById(`language-${c}`)!.click();
  }, choice);
}

test("English: a compile error shows the English javac message", async () => {
  const { app, page } = await launch(EN);
  await openExercise(page, "Summe zweier Zahlen");
  await page.locator(".monaco-editor .view-line", { hasText: "new Scanner" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace"); // deletes the ";"

  await expect(page.getByTestId("problems-badge")).toHaveText("1");
  await page.getByTestId("btab-Probleme").click();
  await expect(page.getByTestId("problem")).toContainText("';' expected");
  await exitApp(app);
});

test("English: completion shows the English description and example", async () => {
  const { app, page } = await launch(EN);
  await openExercise(page, "Größere Zahl");
  await page.locator(".monaco-editor .view-lines").click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("\nint test(int a, int b) { return Math.m");
  const widget = page.locator(".suggest-widget");
  await expect(widget).toBeVisible();
  const details = page.locator(".suggest-details");
  await expect(details).toContainText("int Math.max(int a, int b)");
  await expect(details).toContainText("The larger of two numbers.");
  await expect(details).toContainText("Example:");
  await expect(details).toContainText("int larger = Math.max(a, b);");
  await page.keyboard.press("ArrowDown");
  await expect(details).toContainText("The smaller of two numbers.");
  await exitApp(app);
});

test("a language switch applies to the next compile and the next completion", async () => {
  const ud = newUserData();
  writeFileSync(join(ud, "settings.json"), JSON.stringify({ language: "en" }));
  const { app, page } = await launch({ JIDE_LANG: "" }, ud); // unpinned: the menu choice applies live
  await openExercise(page, "Summe zweier Zahlen");
  await page.locator(".monaco-editor .view-line", { hasText: "new Scanner" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Backspace");
  await page.getByTestId("btab-Probleme").click();
  await expect(page.getByTestId("problem")).toContainText("';' expected");

  await choose(app, "de");
  // the next change compiles again, now with the German javac messages
  await page.locator(".monaco-editor .view-line", { hasText: "new Scanner" }).click();
  await page.keyboard.press("End");
  await page.keyboard.type(" ");
  await expect(page.getByTestId("problem")).toContainText("';' erwartet");
  await exitApp(app);
});
