import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { launch, openExercise, setEditorText, useTempApp } from "./helpers";

useTempApp();

// Variablen tab of the right panel (T115). Breakpoints are set through the preload API: the gutter belongs to T114.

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
    int[] gross = new int[150];
    int summe = addiere(3, 4);
    summe = summe + 1;
    IO.println("Summe: " + summe);
}
`;
const LINE_IN_ADDIERE = 8;
const LINE_AFTER_SUMME = 16;

async function setBreakpoints(page: Page, lines: number[]): Promise<void> {
  await page.evaluate(
    (l) => (window as unknown as { jide: { debug: { breakpointsSet: (id: string, f: string, l: number[]) => Promise<unknown> } } }).jide.debug.breakpointsSet("summe", "Summe.java", l),
    lines
  );
}

async function control(page: Page, op: string): Promise<void> {
  await page.evaluate((o) => (window as unknown as { jide: { debug: { control: (op: string) => void } } }).jide.debug.control(o), op);
}

async function start(app: ElectronApplication, page: Page, lines: number[]): Promise<void> {
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(app, page, PROGRAM);
  await setBreakpoints(page, lines);
  await page.getByTestId("run").click();
  await expect(page.getByTestId("tab-vars")).toBeVisible({ timeout: 20_000 }); // JVM + agent start can be slow under load
}

const row = (page: Page, name: string) => page.locator(`[data-testid="vars-row"][data-name="${name}"]`);

test("a pause opens the Variablen tab with the call stack and the locals of the top frame", async () => {
  const { app, page } = await launch();
  await start(app, page, [LINE_IN_ADDIERE]);

  await expect(page.getByTestId("tab-vars")).toHaveAttribute("aria-selected", "true");
  await expect(page.getByTestId("vars-dot")).toBeVisible();
  const frames = page.getByTestId("vars-frame");
  await expect(frames).toHaveCount(2);
  await expect(frames.nth(0)).toContainText("addiere(x, y)");
  await expect(frames.nth(0)).toContainText("Summe.java, Zeile 8");
  await expect(frames.nth(1)).toContainText("main()");
  await expect(page.getByTestId("vars-heading")).toHaveText(/Variablen in addiere\(x, y\)/i);
  await expect(row(page, "x")).toContainText("int");
  await expect(row(page, "x")).toContainText("3");
  await expect(row(page, "y")).toContainText("4");
  // ergebnis is declared on the line the program stopped at
  await expect(page.getByTestId("vars-notyet")).toHaveText("ergebnis erscheint hier, sobald Zeile 8 ausgeführt ist.");
  // nothing was seen before: nothing is yellow, no legend
  await expect(page.getByTestId("vars-legend")).toHaveCount(0);

  // back to the Angabe by hand, the tab bar stays during the run
  await page.getByTestId("tab-assign").click();
  await expect(page.getByTestId("vars")).toHaveCount(0);
  await page.getByTestId("tab-vars").click();
  await expect(row(page, "x")).toBeVisible();

  await control(page, "continue");
  await expect(page.getByTestId("tab-vars")).toHaveCount(0);
  await expect(page.getByTestId("assignment")).toContainText("Summe");
});

test("clicking a frame shows its locals; objects and arrays open lazily; big arrays load more", async () => {
  const { app, page } = await launch();
  await start(app, page, [LINE_IN_ADDIERE]);
  await expect(page.getByTestId("vars-frame")).toHaveCount(2);

  await page.getByTestId("vars-frame").nth(1).click();
  await expect(page.getByTestId("vars-frame").nth(1)).toHaveAttribute("aria-current", "true");
  await expect(page.getByTestId("vars-heading")).toHaveText(/Variablen in main\(\)/i);
  await expect(row(page, "k")).toContainText("Konto");
  await expect(row(page, "k")).toContainText(/Objekt\s*›/);
  await expect(row(page, "summe")).toHaveCount(0);
  await expect(page.getByTestId("vars-notyet")).toHaveText("summe erscheint hier, sobald Zeile 15 ausgeführt ist.");

  await row(page, "k").click();
  await expect(row(page, "inhaber")).toContainText('"Anna"');
  await expect(row(page, "stand")).toContainText("150.0");
  await expect(row(page, "buchungen")).toContainText("int[3]");
  await expect(row(page, "k")).not.toContainText("›");
  await row(page, "buchungen").click();
  await expect(page.locator('[data-testid="vars-row"][data-name="[0]"]')).toContainText("100");
  await expect(page.locator('[data-testid="vars-row"][data-name="[2]"]')).toContainText("0");

  // 150 elements: 100 first, then "… 50 weitere" appends the rest
  await row(page, "gross").click();
  await expect(page.locator('[data-testid="vars-row"][data-path^="gross/"]')).toHaveCount(100);
  await expect(page.getByTestId("vars-more")).toHaveText("… 50 weitere");
  await page.getByTestId("vars-more").click();
  await expect(page.locator('[data-testid="vars-row"][data-path^="gross/"]')).toHaveCount(150);
  await expect(page.getByTestId("vars-more")).toHaveCount(0);

  // collapse again
  await row(page, "gross").click();
  await expect(page.locator('[data-testid="vars-row"][data-path^="gross/"]')).toHaveCount(0);

  await control(page, "continue");
  await expect(page.getByTestId("tab-vars")).toHaveCount(0);
});

test("after a step the changed values are yellow, open rows stay open, the legend explains the colour", async () => {
  const { app, page } = await launch();
  await start(app, page, [LINE_IN_ADDIERE, LINE_AFTER_SUMME]);
  await expect(page.getByTestId("vars-frame")).toHaveCount(2);

  // look at main at the first pause: k open, summe not there yet
  await page.getByTestId("vars-frame").nth(1).click();
  await row(page, "k").click();
  await expect(row(page, "inhaber")).toBeVisible();

  await control(page, "continue");
  // second pause: only main is left, the top frame is selected again
  await expect(page.getByTestId("vars-frame")).toHaveCount(1);
  await expect(page.getByTestId("vars-heading")).toHaveText(/Variablen in main\(\)/i);
  await expect(row(page, "summe")).toContainText("7");
  await expect(row(page, "summe")).toHaveAttribute("data-changed", "true");
  await expect(row(page, "summe")).toHaveCSS("background-color", "rgb(255, 248, 225)");
  await expect(row(page, "k")).toHaveAttribute("data-changed", "false");
  // k was open at the last stop and is opened again, its fields did not change
  await expect(row(page, "inhaber")).toContainText('"Anna"');
  await expect(row(page, "inhaber")).toHaveAttribute("data-changed", "false");
  await expect(page.getByTestId("vars-legend")).toHaveText("Gelb: hat sich seit dem letzten Halt geändert.");

  await control(page, "stepOver");
  // line 17: summe is now 8
  await expect(row(page, "summe")).toContainText("8");
  await expect(row(page, "summe")).toHaveAttribute("data-changed", "true");
  await expect(row(page, "k")).toHaveAttribute("data-changed", "false");

  await control(page, "continue");
  await expect(page.getByTestId("tab-vars")).toHaveCount(0);
});

test("while the program runs between stops the tab says so, and Stopp goes back to the Angabe", async () => {
  const { app, page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(
    app,
    page,
    `void main() {
    int a = 4;
    Scanner sc = new Scanner(System.in);
    int b = sc.nextInt();
    IO.println(a + b);
}
`
  );
  await setBreakpoints(page, [3]);
  await page.getByTestId("run").click();
  await expect(page.getByTestId("tab-vars")).toBeVisible({ timeout: 20_000 }); // JVM + agent start can be slow under load
  await expect(row(page, "a")).toContainText("4");

  // Weiter: the program waits for input, not stopped, no table
  await control(page, "continue");
  await expect(page.getByTestId("vars-running")).toHaveText("Programm läuft – Werte erscheinen beim nächsten Halt.");
  await expect(page.getByTestId("vars-dot")).toHaveCount(0);
  await expect(page.getByTestId("vars-table")).toHaveCount(0);
  await expect(page.getByTestId("tab-vars")).toBeVisible();

  await page.getByTestId("stop").click();
  await expect(page.getByTestId("tab-vars")).toHaveCount(0);
  await expect(page.getByTestId("tab-assign")).toHaveCount(0);
  await expect(page.getByTestId("assignment")).toContainText("Summe");
});

test("in the detached Angabe window the tab works the same and a frame click selects it in the main window", async () => {
  const { app, page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(app, page, PROGRAM);
  await page.getByTestId("detach-assign").click();
  let win: Page | undefined;
  await expect
    .poll(() => {
      win = app.windows().find((w) => w.url().includes("panel=assign"));
      return win !== undefined;
    })
    .toBe(true);
  const panel = win!;
  await panel.waitForLoadState("domcontentloaded");

  await setBreakpoints(page, [LINE_IN_ADDIERE]);
  await page.getByTestId("run").click();
  await expect(panel.getByTestId("tab-vars")).toBeVisible({ timeout: 20_000 });

  await expect(panel.getByTestId("tab-vars")).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByTestId("vars-frame")).toHaveCount(2);
  await expect(panel.locator('[data-testid="vars-row"][data-name="x"]')).toContainText("3");
  await panel.getByTestId("vars-frame").nth(1).click();
  await expect(panel.getByTestId("vars-heading")).toHaveText(/Variablen in main\(\)/i);
  await panel.locator('[data-testid="vars-row"][data-name="k"]').click();
  await expect(panel.locator('[data-testid="vars-row"][data-name="inhaber"]')).toContainText('"Anna"');

  await control(page, "continue");
  await expect(panel.getByTestId("tab-vars")).toHaveCount(0);
});

test("a pause opens an Angabe panel that was collapsed; collapsing it again sticks until the next pause", async () => {
  const { app, page } = await launch();
  await openExercise(page, "Summe zweier Zahlen");
  await setEditorText(app, page, PROGRAM);
  await page.getByTestId("assign-collapse").click();
  await expect(page.getByTestId("assignment")).toBeHidden();

  await setBreakpoints(page, [LINE_IN_ADDIERE, LINE_AFTER_SUMME]);
  await page.getByTestId("run").click();
  await expect(page.getByTestId("assignment")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("tab-vars")).toHaveAttribute("aria-selected", "true");

  // collapsed by hand while paused: stays so ...
  await page.getByTestId("assign-collapse").click();
  await expect(page.getByTestId("assignment")).toBeHidden();
  await page.waitForTimeout(300);
  await expect(page.getByTestId("assignment")).toBeHidden();

  // ... until the next pause
  await control(page, "continue");
  await expect(page.getByTestId("assignment")).toBeVisible();
  await expect(page.getByTestId("vars-heading")).toHaveText(/Variablen in main\(\)/i);

  await control(page, "continue");
  await expect(page.getByTestId("tab-vars")).toHaveCount(0);
});
