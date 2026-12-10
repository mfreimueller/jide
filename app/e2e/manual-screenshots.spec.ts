import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch, openExercise, screenshot, setEditorText, useTempApp } from "./helpers";

useTempApp();

/**
 * Screenshot helper, not a test: with MANUAL_SCREENSHOTS=<dir> it writes the debugger images of the manual
 * (manual/public/images: debugger-angehalten, debugger-objekt, debugger-code-geaendert). See manual/scripts/screenshots.mjs.
 */
const DIR = process.env["MANUAL_SCREENSHOTS"];
test.skip(!DIR, "MANUAL_SCREENSHOTS is not set");

const PROGRAM = `class Konto {
    String inhaber = "Anna";
    double stand = 150.0;
    int[] buchungen = {100, 50, 0};
}

int addiere(int x, int y) {
    int ergebnis = x + y;
    return ergebnis;
}

void main() {
    Konto k = new Konto();
    int summe = addiere(3, 4);
    summe = summe + 1;
    IO.println("Summe: " + summe);
}
`;

/** Clicks the glyph margin of a line of the visible editor. */
async function clickGutter(page: Page, line: number): Promise<void> {
  const num = page.locator(".monaco-editor .margin-view-overlays .line-numbers:visible").getByText(String(line), { exact: true }).first();
  const margin = page.locator(".monaco-editor .glyph-margin:visible").first();
  const n = (await num.boundingBox())!;
  const m = (await margin.boundingBox())!;
  await page.mouse.click(m.x + 9, n.y + n.height / 2);
}

const row = (page: Page, name: string) => page.locator(`[data-testid="vars-row"][data-name="${name}"]`);

test("debugger images of the manual", async () => {
  mkdirSync(DIR!, { recursive: true });
  const { app, page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(app, page, PROGRAM);
  await clickGutter(page, 14);
  await clickGutter(page, 16);
  await expect(page.locator(".monaco-editor .jide-bp")).toHaveCount(2);
  await page.getByTestId("run").click();
  await expect(page.getByTestId("tab-vars")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 14");
  await expect(row(page, "k")).toBeVisible();
  // second stop, so that "summe" is highlighted as changed
  await page.getByTestId("debug-continue").click();
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 16");
  await expect(row(page, "summe")).toHaveAttribute("data-changed", "true");
  await page.waitForTimeout(400);
  await screenshot(page, { path: join(DIR!, "debugger-angehalten.png") });

  // expanded object and array
  await row(page, "k").click();
  await row(page, "buchungen").click();
  await expect(page.locator('[data-testid="vars-row"][data-name="[2]"]')).toBeVisible();
  await page.waitForTimeout(300);
  await screenshot(page, { path: join(DIR!, "debugger-objekt.png") });

  // code edited while paused
  await page.locator(".monaco-editor .view-lines:visible").click();
  await page.keyboard.press("ControlOrMeta+ArrowDown");
  await page.keyboard.type("// Kommentar");
  await expect(page.getByTestId("code-changed")).toBeVisible();
  await page.waitForTimeout(300);
  await screenshot(page, { path: join(DIR!, "debugger-code-geaendert.png") });
});
