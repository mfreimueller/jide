import { expect, test, type Page } from "@playwright/test";
import { launch, openExercise, useTempApp } from "./helpers";

useTempApp();

// examples/bankkonto: objectBench exercise without a main file (only check tests)
test("an objectBench exercise without main file has no Ausführen; F5 does nothing; Testen works", async () => {
  const { page } = await launch();
  await openExercise(page, "Bankkonto");

  await expect(page.getByTestId("run")).toHaveCount(0);
  await expect(page.getByTestId("stop")).toHaveCount(0);
  await expect(page.getByTestId("test")).toBeVisible();

  // F5 would start the program: nothing happens (no button, no console line)
  await page.keyboard.press("F5");
  await page.waitForTimeout(300);
  await expect(page.getByTestId("test")).toBeEnabled();
  await expect(page.getByTestId("tests-banner")).toHaveCount(0);

  // the starter has no abheben yet: 4 of the 8 check tests fail, the rest pass
  await page.getByTestId("test").click();
  await expect(page.getByTestId("tests-banner")).toContainText("4 von 8 Tests bestanden");
  const rows = page.getByTestId("test-row");
  await expect(rows).toHaveCount(8);
  await expect(rows.filter({ hasText: "einzahlen erhöht den Stand" })).toHaveAttribute("data-status", "passed");
  await expect(rows.filter({ hasText: "abheben bis genau 0" })).toHaveAttribute("data-status", "failed");
});

test("Shift+F5 tests an objectBench exercise without main file", async () => {
  const { page } = await launch();
  await openExercise(page, "Bankkonto");
  await page.keyboard.press("Shift+F5");
  await expect(page.getByTestId("tests-banner")).toContainText("von 8 Tests bestanden");
});

test("the detached Code window of an exercise without main file has no Ausführen either", async () => {
  const { app, page } = await launch();
  await openExercise(page, "Bankkonto");
  await page.getByTestId("detach-code").click();
  let win: Page | undefined;
  await expect
    .poll(() => {
      win = app.windows().find((w) => w.url().includes("panel=code"));
      return win !== undefined;
    })
    .toBe(true);
  await win!.waitForLoadState("domcontentloaded");
  await expect(win!.getByTestId("test")).toBeVisible();
  await expect(win!.getByTestId("run")).toHaveCount(0);
  await expect(win!.getByTestId("stop")).toHaveCount(0);
});
