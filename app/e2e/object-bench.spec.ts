import { expect, test, type Page } from "@playwright/test";
import type { JideApi } from "../src/shared-types/api";
import { exitApp, launch, openExercise, setEditorText, useTempApp } from "./helpers";

useTempApp();

// examples/bankkonto: objectBench exercise without a main file (only check tests)
test("an objectBench exercise without main file has no Ausführen; F5 does nothing; Testen works", async () => {
  const { page } = await launch();
  await openExercise(page, "Bankkonto");

  await expect(page.getByTestId("run")).toHaveCount(0);
  // Stopp stays: it ends the object bench; nothing runs yet
  await expect(page.getByTestId("stop")).toBeVisible();
  await expect(page.getByTestId("stop")).toBeDisabled();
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
  await expect(win!.getByTestId("stop")).toBeVisible();
  await expect(win!.getByTestId("stop")).toBeDisabled();
});

/** What the object bench UI (T76) will do: ask main through the preload API. */
async function newKonto(page: Page, name: string) {
  return page.evaluate(
    async (n) => {
      const jide = (window as unknown as { jide: JideApi }).jide;
      const ex = await jide.openExercise("bankkonto");
      if (!ex.ok) throw new Error(ex.message);
      return jide.bench.new({
        exerciseId: "bankkonto",
        files: ex.exercise.files.map((f) => ({ path: f.path, content: f.content })),
        className: "Konto",
        paramTypes: ["String"],
        paramNames: ["inhaber"],
        args: [{ kind: "string", value: "Anna" }],
        argTexts: ['"Anna"'],
        name: n
      });
    },
    name
  );
}

test("the object bench echoes into the Konsole; Stopp ends it; a successful edit clears it; Testen keeps it", async () => {
  const { app, page } = await launch();
  await openExercise(page, "Bankkonto");
  const konsole = page.getByTestId("console").locator(".xterm-rows");
  await expect(page.getByTestId("stop")).toBeDisabled();

  expect(await newKonto(page, "konto1")).toMatchObject({ ok: true, name: "konto1" });
  await expect(page.getByTestId("stop")).toBeEnabled();
  await expect(konsole).toContainText('▶ new Konto("Anna")');
  await expect(konsole).toContainText("→ konto1");

  // Testen runs in its own JVM and does not touch the bench
  await page.getByTestId("test").click();
  await expect(page.getByTestId("tests-banner")).toContainText("von 8 Tests bestanden");
  await expect(page.getByTestId("stop")).toBeEnabled();

  // Stopp ends it
  await page.getByTestId("stop").click();
  await expect(page.getByTestId("stop")).toBeDisabled();
  await page.getByTestId("btab-Konsole").click(); // the tests tab is in front: a hidden terminal does not redraw
  await expect(konsole).toContainText("Objektbank beendet.");

  // a successful live compile of changed code clears it
  expect(await newKonto(page, "konto1")).toMatchObject({ ok: true });
  await expect(page.getByTestId("stop")).toBeEnabled();
  await page.getByTestId("file-list").getByRole("button", { name: /^J Konto\.java/ }).click();
  const original = await page.evaluate(async () => {
    const jide = (window as unknown as { jide: JideApi }).jide;
    const r = await jide.openExercise("bankkonto");
    return r.ok ? r.exercise.files.find((f) => f.path === "Konto.java")!.content : "";
  });
  await setEditorText(app, page, original + "\n// geändert\n");
  await expect(konsole).toContainText("Code geändert – Objektbank geleert.");
  await expect(page.getByTestId("stop")).toBeDisabled();
  await exitApp(app);
});
