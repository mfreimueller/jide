import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { launch, openExercise, setEditorText, useTempApp } from "./helpers";

useTempApp();

// Debugger in the editor (T114): gutter breakpoints, paused line, debug bar, shortcuts, "Code geändert", Code window.

const TITLE = "Summe zweier Zahlen";

const PROGRAM = `void main() {
    int a = 4;
    int s = add(a, 5);
    IO.println("Summe: " + s);
}
int add(int x, int y) {
    int r = x + y;
    return r;
}
`;

const WAITING = `void main() {
    Scanner sc = new Scanner(System.in);
    String s = sc.nextLine();
    IO.println("fertig " + s);
}
`;

function consoleText(page: Page) {
  return page.getByTestId("console").locator(".xterm-rows");
}

/** Clicks the glyph margin of a line of the visible editor. */
async function clickGutter(page: Page, line: number): Promise<void> {
  const num = page.locator(".monaco-editor .margin-view-overlays .line-numbers:visible").getByText(String(line), { exact: true }).first();
  const margin = page.locator(".monaco-editor .glyph-margin:visible").first();
  const n = (await num.boundingBox())!;
  const m = (await margin.boundingBox())!;
  await page.mouse.click(m.x + 9, n.y + n.height / 2);
}

async function hoverGutter(page: Page, line: number): Promise<void> {
  const num = page.locator(".monaco-editor .margin-view-overlays .line-numbers:visible").getByText(String(line), { exact: true }).first();
  const margin = page.locator(".monaco-editor .glyph-margin:visible").first();
  const n = (await num.boundingBox())!;
  const m = (await margin.boundingBox())!;
  await page.mouse.move(m.x + 9, n.y + n.height / 2);
}

const dots = (page: Page) => page.locator(".monaco-editor .jide-bp:not(.jide-bp-ring)");
const rings = (page: Page) => page.locator(".monaco-editor .jide-bp-ring");
const pausedLine = (page: Page) => page.locator(".monaco-editor .jide-paused-line");

async function prepare(extraEnv: Record<string, string> = {}, text = PROGRAM): Promise<{ app: ElectronApplication; page: Page }> {
  const { app, page } = await launch(extraEnv);
  await openExercise(page, TITLE);
  await setEditorText(app, page, text);
  await expect(page.getByTestId("save-status")).toHaveText("Gespeichert");
  return { app, page };
}

test("a click in the gutter sets and removes a breakpoint; hover shows a pale dot and the tooltip", async () => {
  const { page } = await prepare();
  await hoverGutter(page, 3);
  await expect(page.locator(".monaco-editor .jide-bp-hover")).toHaveCount(1);
  await expect(page.getByTestId("bp-tip")).toHaveText("Haltepunkt setzen (F9)");
  await clickGutter(page, 3);
  await expect(dots(page)).toHaveCount(1);
  await expect(page.locator(".monaco-editor .jide-bp-hover")).toHaveCount(0);
  await page.mouse.move(400, 400);
  await hoverGutter(page, 3);
  await expect(page.getByTestId("bp-tip")).toHaveText("Haltepunkt entfernen (F9)");
  await clickGutter(page, 3);
  await expect(dots(page)).toHaveCount(0);
});

test("F9 toggles a breakpoint on the cursor line, and the breakpoint moves with the code", async () => {
  const { page } = await prepare();
  await page.locator(".monaco-editor .view-line", { hasText: "int s = add" }).click();
  await page.keyboard.press("F9");
  await expect(dots(page)).toHaveCount(1);
  // a line inserted above: the breakpoint stays on its statement (line 4), also in the stored lines
  await page.locator(".monaco-editor .view-line", { hasText: "void main" }).click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { jide: { debug: { breakpointsGet: (id: string) => Promise<unknown> } } }).jide.debug.breakpointsGet("summe")))
    .toEqual({ "Summe.java": [4] });
  await page.locator(".monaco-editor .view-line", { hasText: "int s = add" }).click();
  await page.keyboard.press("F9");
  await expect(dots(page)).toHaveCount(0);
});

test("run with a breakpoint: paused line, debug bar, step over / into / out, Weiter", async () => {
  const { page } = await prepare();
  await clickGutter(page, 3);
  await expect(page.getByTestId("debug-bar")).toHaveCount(0);
  await page.getByTestId("run").click();
  await expect(page.getByTestId("debug-bar")).toBeVisible();
  await expect(page.getByTestId("debug-status")).toContainText("Angehalten · Zeile 3");
  await expect(pausedLine(page)).toHaveCount(1);
  await expect(page.getByTestId("debug-continue")).toBeEnabled();
  await expect(page.getByTestId("console-paused")).toHaveText("Programm angehalten – wartet auf dich");

  await page.getByTestId("debug-stepOver").click();
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 4");
  await expect(pausedLine(page)).toHaveCount(1);

  // into / out on a second run
  await page.getByTestId("debug-continue").click();
  await expect(page.getByTestId("debug-bar")).toHaveCount(0);
  await expect(page.getByTestId("run")).toBeEnabled();
  await page.getByTestId("run").click();
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 3");
  await page.getByTestId("debug-stepInto").click();
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 7");
  await page.getByTestId("debug-stepOut").click();
  await expect(page.getByTestId("debug-status")).toContainText(/Zeile [34]/);

  await page.getByTestId("debug-continue").click();
  await expect(page.getByTestId("debug-bar")).toHaveCount(0);
  await expect(pausedLine(page)).toHaveCount(0);
  await expect(page.getByTestId("console-paused")).toHaveCount(0);
  await expect(page.getByTestId("run")).toBeEnabled();
});

test("the detached Konsole window says the program is paused", async () => {
  const { app, page } = await prepare();
  await clickGutter(page, 3);
  await page.getByTestId("btab-Konsole").click();
  await page.getByTestId("detach-bottom").click();
  let con: Page | undefined;
  await expect.poll(() => (con = app.windows().find((w) => w.url().includes("panel=console"))) !== undefined).toBe(true);
  await con!.waitForLoadState("domcontentloaded");
  await page.getByTestId("run").click();
  await expect(con!.getByTestId("console-paused")).toHaveText("Programm angehalten – wartet auf dich");
  await page.getByTestId("debug-continue").click();
  await expect(con!.getByTestId("console-paused")).toHaveCount(0);
});

test("F10, F11, Shift+F11 and F5 step while paused; F5 runs otherwise", async () => {
  const { page } = await prepare();
  await clickGutter(page, 3);
  await page.keyboard.press("F5"); // not paused: Ausführen
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 3");
  await page.keyboard.press("F11");
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 7");
  await page.keyboard.press("F10");
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 8");
  await page.keyboard.press("Shift+F11");
  await expect(page.getByTestId("debug-status")).toContainText(/Zeile [34]/);
  await page.keyboard.press("F5"); // paused: Weiter
  await expect(consoleText(page)).toContainText("Summe: 9");
  await expect(page.getByTestId("run")).toBeEnabled();
});

test("editing while paused shows the note and hides the paused line", async () => {
  const { page } = await prepare();
  await clickGutter(page, 3);
  await page.getByTestId("run").click();
  await expect(pausedLine(page)).toHaveCount(1);
  await expect(page.getByTestId("code-changed")).toHaveCount(0);
  await page.locator(".monaco-editor .view-lines:visible").click();
  await page.keyboard.type("//");
  await expect(page.getByTestId("code-changed")).toContainText("Du hast den Code geändert.");
  await expect(pausedLine(page)).toHaveCount(0);
  await page.getByTestId("stop").click();
  await expect(page.getByTestId("debug-bar")).toHaveCount(0);
  await expect(page.getByTestId("code-changed")).toHaveCount(0);
});

test("a breakpoint set while a program runs without the debugger is a ring until the run ends", async () => {
  const { page } = await prepare({}, WAITING);
  await page.getByTestId("run").click();
  await expect(page.getByTestId("stop")).toBeEnabled();
  await expect(page.getByTestId("debug-bar")).toHaveCount(0);
  await clickGutter(page, 4);
  await expect(rings(page)).toHaveCount(1);
  await hoverGutter(page, 4);
  await expect(page.getByTestId("bp-tip")).toHaveText("Gilt ab dem nächsten Ausführen");
  await page.getByTestId("stop").click();
  await expect(page.getByTestId("run")).toBeEnabled();
  await expect(rings(page)).toHaveCount(0);
  await expect(dots(page)).toHaveCount(1);
});

test("breakpoints are still there when the exercise is opened again", async () => {
  const { page } = await prepare();
  await clickGutter(page, 3);
  await expect(dots(page)).toHaveCount(1);
  await page.getByRole("button", { name: "← Aufgaben" }).click();
  await openExercise(page, TITLE);
  await expect(dots(page)).toHaveCount(1);
  await page.getByTestId("run").click();
  await expect(page.getByTestId("debug-status")).toContainText("Zeile 3");
  await page.getByTestId("stop").click();
});

test("Code window: breakpoints, debug bar and paused line work there too", async () => {
  const { app, page } = await prepare();
  await page.getByTestId("detach-code").click();
  let code: Page | undefined;
  await expect.poll(() => (code = app.windows().find((w) => w.url().includes("panel=code"))) !== undefined).toBe(true);
  const win = code!;
  await win.waitForLoadState("domcontentloaded");
  await expect(win.locator(".monaco-editor")).toBeVisible();

  await clickGutter(win, 3);
  await expect(dots(win)).toHaveCount(1);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { jide: { debug: { breakpointsGet: (id: string) => Promise<unknown> } } }).jide.debug.breakpointsGet("summe")))
    .toEqual({ "Summe.java": [3] });

  await page.getByTestId("run").click();
  await expect(win.getByTestId("debug-status")).toContainText("Angehalten · Zeile 3");
  await expect(pausedLine(win)).toHaveCount(1);
  await win.getByTestId("debug-stepOver").click();
  await expect(win.getByTestId("debug-status")).toContainText("Zeile 4");
  await win.keyboard.press("F5");
  await expect(consoleText(page)).toContainText("Summe: 9");
  await expect(win.getByTestId("debug-bar")).toHaveCount(0);
  await expect(pausedLine(win)).toHaveCount(0);
  await expect(dots(win)).toHaveCount(1);
});

test("breakpoints moved by editing while paused do not move in the running (old) program", async () => {
  const twice = `void main() {
    for (int i = 0; i < 2; i++) {
        IO.println(add(i, 5));
    }
}
int add(int x, int y) {
    int r = x + y;
    return r;
}
`;
  const { page } = await prepare({}, twice);
  await clickGutter(page, 7);
  await page.getByTestId("run").click();
  await expect(page.getByTestId("debug-status")).toContainText("Angehalten · Zeile 7");
  // a line inserted at the top: the dot moves to line 8 in the editor and in the store
  await page.locator(".monaco-editor .view-line", { hasText: "void main" }).click();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { jide: { debug: { breakpointsGet: (id: string) => Promise<unknown> } } }).jide.debug.breakpointsGet("summe")))
    .toEqual({ "Summe.java": [8] });
  // the program still runs the old code: the second call stops at old line 7 again, not at `return r` (old line 8)
  await page.getByTestId("debug-continue").click();
  await expect(page.getByTestId("debug-status")).toContainText("Angehalten · Zeile 7");
  await page.getByTestId("debug-continue").click();
  await expect(consoleText(page)).toContainText("6");
});

test("typing in the Code window keeps the breakpoints (also when the Code window goes back)", async () => {
  const { app, page } = await prepare();
  await page.locator(".monaco-editor .view-line", { hasText: "int s = add" }).click();
  await page.keyboard.press("F9");
  await page.getByTestId("detach-code").click();
  let code: Page | undefined;
  await expect.poll(() => (code = app.windows().find((w) => w.url().includes("panel=code"))) !== undefined).toBe(true);
  const win = code!;
  await win.waitForLoadState("domcontentloaded");
  await expect(dots(win)).toHaveCount(1);
  const stored = () =>
    page.evaluate(() => (window as unknown as { jide: { debug: { breakpointsGet: (id: string) => Promise<unknown> } } }).jide.debug.breakpointsGet("summe"));
  // a line inserted above in the Code window: the breakpoint moves along there and in the store
  await win.locator(".monaco-editor .view-line", { hasText: "void main" }).click();
  await win.keyboard.press("End");
  await win.keyboard.press("Enter");
  await win.keyboard.type("int z = 1;");
  await expect.poll(stored).toEqual({ "Summe.java": [4] });
  await win.waitForTimeout(1000); // the main window's own save delay has passed
  await expect.poll(stored).toEqual({ "Summe.java": [4] });
  await expect(dots(win)).toHaveCount(1);
  // back into the main window: the dot is there, on the moved line
  await win.close();
  await expect(page.locator(".monaco-editor .view-line", { hasText: "int z = 1;" })).toBeVisible();
  await expect(dots(page)).toHaveCount(1);
  expect(await stored()).toEqual({ "Summe.java": [4] });
});
