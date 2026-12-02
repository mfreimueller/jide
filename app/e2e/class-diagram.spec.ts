import { join } from "node:path";
import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { launch, openExercise, setEditorText, useTempApp, screenshot } from "./helpers";

useTempApp();

// examples/bankkonto: objectBench exercise (Bank, Konto, Girokonto, Sparkonto)

const boxes = (page: Page) => page.getByTestId("class-box");
const box = (page: Page, name: string) => page.locator(`[data-testid="class-box"][data-class="${name}"]`);
const fileButton = (page: Page, name: string) => page.getByTestId("file-list").getByRole("button", { name: new RegExp(`^J ${name}\\.java`) });
const classesTab = (page: Page) => page.getByTestId("tabs").locator(".tab").filter({ hasText: "Klassen" });

const VALID_KONTO =
  "public class Konto {\n  public Konto(String i) {}\n  public Konto(String i, double s) {}\n  public static int getAnzahlKonten() { return 0; }\n  public void einzahlen(double b) {}\n  public void abheben(double b) {}\n  public double getStand() { return 0; }\n  public String getInhaber() { return \"\"; }\n}\n";

async function openBank(): Promise<{ app: ElectronApplication; page: Page }> {
  const l = await launch();
  await openExercise(l.page, "Bankkonto");
  await expect(boxes(l.page)).toHaveCount(4);
  return l;
}

async function dragBox(page: Page, name: string, dx: number, dy: number): Promise<void> {
  const b = (await box(page, name).boundingBox())!;
  const x = b.x + b.width / 2;
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + dx / 2, y + dy / 2, { steps: 4 });
  await page.mouse.move(x + dx, y + dy, { steps: 4 });
  await page.mouse.up();
}

test("the Klassen tab is first and the default; the diagram shows 4 boxes and the arrows", async () => {
  const { page } = await openBank();
  await expect(page.getByTestId("tabs").locator(".tab").first()).toContainText("▦ Klassen");
  await expect(classesTab(page)).toHaveClass(/active/);
  await expect(page.getByTestId("class-diagram")).toBeVisible();
  for (const n of ["Bank", "Konto", "Girokonto", "Sparkonto"]) await expect(box(page, n)).toBeVisible();
  // superclass above its subclasses
  const konto = (await box(page, "Konto").boundingBox())!;
  const giro = (await box(page, "Girokonto").boundingBox())!;
  expect(giro.y).toBeGreaterThan(konto.y + konto.height);
  // Girokonto and Sparkonto inherit from Konto, Bank uses Konto
  await expect(page.locator('[data-testid="class-arrow"][data-kind="extends"]')).toHaveCount(2);
  await expect(page.locator('[data-testid="class-arrow"][data-kind="uses"][data-from="Bank"][data-to="Konto"]')).toHaveCount(1);
  await expect(page.getByTestId("class-legend")).toContainText("benutzt");
  await expect(page.getByTestId("class-legend")).toContainText("erbt von");
  // a freshly opened exercise is compiled: nothing is "nicht übersetzt"
  await expect(page.locator('[data-testid="class-box"][data-uncompiled="true"]')).toHaveCount(0);
});

test("a file tab shows the editor, the Klassen tab the diagram again", async () => {
  const { page } = await openBank();
  await fileButton(page, "Konto").click();
  await expect(page.locator(".monaco-editor .view-lines:visible")).toBeVisible();
  await expect(page.getByTestId("class-diagram")).toBeHidden();
  await classesTab(page).click();
  await expect(page.getByTestId("class-diagram")).toBeVisible();
  await expect(boxes(page)).toHaveCount(4);
});

test("a changed class is 'nicht übersetzt' until the next successful compile", async () => {
  const { app, page } = await openBank();
  await fileButton(page, "Konto").click();
  // broken code: the compile fails, the file stays "nicht übersetzt"; the diagram keeps its classes
  await setEditorText(app, page, "public class Konto {\n  void x( {\n}\n");
  await classesTab(page).click();
  await expect(box(page, "Konto")).toHaveAttribute("data-uncompiled", "true");
  await expect(box(page, "Konto")).toContainText("nicht übersetzt");
  await expect(box(page, "Bank")).toHaveAttribute("data-uncompiled", "false");
  await expect(boxes(page)).toHaveCount(4);
  // fixed code: translated again
  await page.getByTestId("tabs").locator(".tab").filter({ hasText: "Konto.java" }).click();
  await setEditorText(app, page, VALID_KONTO);
  await classesTab(page).click();
  await expect(box(page, "Konto")).toHaveAttribute("data-uncompiled", "false");
  await expect(box(page, "Konto")).not.toContainText("nicht übersetzt");
});

test("dragging a box is kept when the exercise is opened again (only locally)", async () => {
  const { page } = await openBank();
  const before = (await box(page, "Bank").boundingBox())!;
  await dragBox(page, "Bank", 60, 140);
  await expect.poll(async () => (await box(page, "Bank").boundingBox())!.y).toBeGreaterThan(before.y + 100);
  const moved = (await box(page, "Bank").boundingBox())!;
  const stored = await page.evaluate(() =>
    (window as unknown as { jide: { classPositionsGet: (id: string) => Promise<Record<string, unknown>> } }).jide.classPositionsGet("bankkonto")
  );
  expect(stored["Bank"]).toBeDefined();

  await page.getByRole("button", { name: "← Aufgaben" }).click();
  await openExercise(page, "Bankkonto");
  await expect(boxes(page)).toHaveCount(4);
  const after = (await box(page, "Bank").boundingBox())!;
  expect(Math.abs(after.x - moved.x)).toBeLessThan(2);
  expect(Math.abs(after.y - moved.y)).toBeLessThan(2);
});

test("right click selects a class and lists constructors (disabled) and static methods", async () => {
  const { page } = await openBank();
  await box(page, "Konto").click({ button: "right" });
  await expect(page.getByTestId("class-menu")).toBeVisible();
  await expect(box(page, "Konto")).toHaveClass(/selected/);
  const ctors = page.getByTestId("class-menu-constructor");
  await expect(ctors).toHaveCount(2);
  await expect(ctors.nth(0)).toHaveText("new Konto(String inhaber)");
  await expect(ctors.nth(1)).toHaveText("new Konto(String inhaber, double stand)");
  await expect(ctors.nth(0)).toBeDisabled();
  await expect(page.getByTestId("class-menu-static")).toHaveText("int getAnzahlKonten()");
  await expect(page.getByTestId("class-menu-static")).toBeDisabled();
  await expect(page.getByTestId("class-menu")).toContainText("Objekt erzeugen");
  await expect(page.getByTestId("class-menu")).toContainText("Statische Methoden");
  await expect(page.getByTestId("class-menu-open")).toBeEnabled();

  // Bank has a constructor but no static methods: that section is left out
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("class-menu")).toHaveCount(0);
  await box(page, "Bank").click({ button: "right" });
  await expect(page.getByTestId("class-menu")).toContainText("Objekt erzeugen");
  await expect(page.getByTestId("class-menu")).not.toContainText("Statische Methoden");
});

test("Im Editor öffnen and a double click open the file of the class", async () => {
  const { page } = await openBank();
  await box(page, "Konto").click({ button: "right" });
  await page.getByTestId("class-menu-open").click();
  await expect(page.getByTestId("tabs").locator(".tab.active")).toHaveText("Konto.java");
  await expect(page.locator(".monaco-editor .view-lines:visible")).toContainText("public class Konto");

  await classesTab(page).click();
  await box(page, "Girokonto").dblclick();
  await expect(page.getByTestId("tabs").locator(".tab.active")).toHaveText("Girokonto.java");
});

test("the detached Code window has the Klassen tab too", async () => {
  const { app, page } = await openBank();
  await page.getByTestId("detach-code").click();
  let win: Page | undefined;
  await expect
    .poll(() => {
      win = app.windows().find((w) => w.url().includes("panel=code"));
      return win !== undefined;
    })
    .toBe(true);
  await win!.waitForLoadState("domcontentloaded");
  await expect(win!.getByTestId("tabs").locator(".tab").first()).toContainText("▦ Klassen");
  await expect(win!.getByTestId("class-box")).toHaveCount(4);
  await win!.getByTestId("class-box").filter({ hasText: "Konto" }).first().dblclick();
  await expect(win!.getByTestId("tabs").locator(".tab.active")).toHaveText(/\.java$/);
});

test("an exercise without objectBench has no Klassen tab", async () => {
  const { page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  await expect(page.getByTestId("tabs").locator(".tab").filter({ hasText: "Klassen" })).toHaveCount(0);
  await expect(page.getByTestId("class-diagram")).toHaveCount(0);
});

const DIR = process.env["THEME_SCREENSHOTS"];
test("screenshots light and dark", async () => {
  test.skip(!DIR, "THEME_SCREENSHOTS is not set");
  const { app, page } = await openBank();
  await fileButton(page, "Konto").click();
  await setEditorText(app, page, "public class Konto {\n  void x( {\n}\n");
  await classesTab(page).click();
  await box(page, "Konto").click({ button: "right" });
  await expect(page.getByTestId("class-menu")).toBeVisible();
  await page.emulateMedia({ colorScheme: null });
  for (const theme of ["light", "dark"] as const) {
    await app.evaluate(({ nativeTheme }, t) => (nativeTheme.themeSource = t), theme);
    await expect.poll(() => page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches)).toBe(theme === "dark");
    await page.waitForTimeout(250);
    await screenshot(page, { path: join(DIR!, `t73-klassen-${theme}.png`) });
  }
});
