import { expect, test, type Page } from "@playwright/test";
import { launch, openExercise, setEditorText, useTempApp } from "./helpers";

useTempApp();

// Debugger, main process side (T113). The UI (gutter, debug bar, Variablen panel) comes with T114/T115, so the
// breakpoint and the commands go through the preload API.

const PROGRAM = `void main() {
    int a = 4;
    int b = 5;
    IO.println("Summe: " + (a + b));
}
`;

function consoleText(page: Page) {
  return page.getByTestId("console").locator(".xterm-rows");
}

/** Records the debug events of the page in window.__debugEvents. */
async function recordDebugEvents(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __debugEvents: { kind: string; frames?: { method: string; line: number }[]; reason?: string }[]; jide: { debug: { onEvent: (h: (e: never) => void) => void } } };
    w.__debugEvents = [];
    w.jide.debug.onEvent((e) => w.__debugEvents.push(e as never));
  });
}

async function waitForEvent(page: Page, kind: string, count = 1): Promise<void> {
  await page.waitForFunction(
    ([k, n]) => (window as unknown as { __debugEvents: { kind: string }[] }).__debugEvents.filter((e) => e.kind === k).length >= (n as number),
    [kind, count] as const
  );
}

test("a breakpoint pauses the run, Weiter finishes it", async () => {
  const { app, page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(app, page, PROGRAM);
  await recordDebugEvents(page);
  await page.evaluate(() => (window as unknown as { jide: { debug: { breakpointsSet: (id: string, f: string, l: number[]) => Promise<unknown> } } }).jide.debug.breakpointsSet("summe", "Summe.java", [3]));

  await page.getByTestId("run").click();
  await waitForEvent(page, "paused");
  const paused = await page.evaluate(() => (window as unknown as { __debugEvents: { kind: string; reason?: string; frames?: { method: string; line: number }[] }[] }).__debugEvents.find((e) => e.kind === "paused"));
  expect(paused?.reason).toBe("breakpoint");
  expect(paused?.frames?.[0]).toMatchObject({ line: 3 });
  // paused: the program has not printed yet and still counts as running
  await expect(page.getByTestId("run")).toBeDisabled();
  await expect(page.getByTestId("stop")).toBeEnabled();
  await expect(consoleText(page)).not.toContainText("Summe: 9");

  // the variables of the paused frame: a is set, b is not yet
  const vars = await page.evaluate(() => (window as unknown as { jide: { debug: { variables: (f: number) => Promise<{ ok: boolean; vars?: { name: string; value?: string }[]; notYet?: { name: string }[] }> } } }).jide.debug.variables(0));
  expect(vars.ok).toBe(true);
  expect(vars.vars?.find((v) => v.name === "a")?.value).toBe("4");
  expect(vars.notYet?.map((n) => n.name)).toContain("b");

  await page.evaluate(() => (window as unknown as { jide: { debug: { control: (op: string) => void } } }).jide.debug.control("continue"));
  await expect(consoleText(page)).toContainText("Summe: 9");
  await expect(consoleText(page)).toContainText("■ Programm beendet.");
  await expect(page.getByTestId("run")).toBeEnabled();
  await expect(consoleText(page)).not.toContainText(/jdwp|Listening for transport/i);
});

test("Stopp while paused ends the program", async () => {
  const { app, page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(app, page, PROGRAM);
  await recordDebugEvents(page);
  await page.evaluate(() => (window as unknown as { jide: { debug: { breakpointsSet: (id: string, f: string, l: number[]) => Promise<unknown> } } }).jide.debug.breakpointsSet("summe", "Summe.java", [3]));

  await page.getByTestId("run").click();
  await waitForEvent(page, "paused");
  await page.getByTestId("stop").click();
  await expect(consoleText(page)).toContainText("■ Programm wurde gestoppt.");
  await expect(page.getByTestId("run")).toBeEnabled();
  await expect(consoleText(page)).not.toContainText("Summe: 9");
});

test("without breakpoints the program runs as always, without the debugger", async () => {
  const { app, page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(app, page, PROGRAM);
  await page.getByTestId("run").click();
  await expect(consoleText(page)).toContainText("Summe: 9");
  await expect(consoleText(page)).toContainText("■ Programm beendet.");
  await expect(consoleText(page)).not.toContainText("Debugger");
});

test("when the debugger cannot start the program runs plainly and the Konsole says why", async () => {
  const { app, page } = await launch({ JIDE_DEBUG_AGENT_JAR: "/nonexistent/debug-agent.jar" });
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(app, page, PROGRAM);
  await recordDebugEvents(page);
  await page.evaluate(() => (window as unknown as { jide: { debug: { breakpointsSet: (id: string, f: string, l: number[]) => Promise<unknown> } } }).jide.debug.breakpointsSet("summe", "Summe.java", [3]));

  await page.getByTestId("run").click();
  await expect(consoleText(page)).toContainText("⚠ Der Debugger konnte nicht starten – dein Programm läuft ohne Haltepunkte.");
  await expect(consoleText(page)).toContainText("(Grund:");
  await expect(consoleText(page)).toContainText("Summe: 9");
  await expect(consoleText(page)).toContainText("■ Programm beendet.");
  await expect(consoleText(page)).not.toContainText(/jdwp|Listening for transport/i);
  expect(await page.evaluate(() => (window as unknown as { __debugEvents: unknown[] }).__debugEvents.length)).toBe(0);
});

test("breakpoints stay on this laptop between starts", async () => {
  const { page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  const stored = await page.evaluate(async () => {
    const d = (window as unknown as { jide: { debug: { breakpointsSet: (id: string, f: string, l: number[]) => Promise<unknown>; breakpointsGet: (id: string) => Promise<unknown> } } }).jide.debug;
    await d.breakpointsSet("summe", "Summe.java", [9, 3, 3]);
    return d.breakpointsGet("summe");
  });
  expect(stored).toEqual({ "Summe.java": [3, 9] });
});
