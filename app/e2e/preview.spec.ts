import { mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, type ElectronApplication, type Page } from "@playwright/test";
import { exitApp, launch, newUserData, setEditorText, useTempApp } from "./helpers";
import { dbReachable, login, startBackend, stopAllBackends } from "./online-helpers";

// T120: the Vorschau UI ("In J;DE testen" from the teacher web). The link is delivered like in deep-link.spec.ts
// (second-instance); the fixture backend (e2e/fixture/server.mts) answers GET /api/preview/:token.
useTempApp();

test.beforeAll(async () => {
  test.skip(!(await dbReachable()), "MariaDB (docker compose up -d) is not running");
});
test.afterEach(stopAllBackends);

const TOKEN = "A".repeat(43);
const TOKEN2 = "B".repeat(43);
const GONE = "G".repeat(43);
const link = (token: string): string => `jide://preview?token=${token}`;
const SHOTS = process.env["JIDE_T120_SHOTS"]; // optional: folder for the screenshots compared with the Figma frames

async function sendLink(app: ElectronApplication, token: string): Promise<void> {
  await app.evaluate(({ app: a }, l) => a.emit("second-instance", {}, ["x", l], process.cwd(), {}), link(token));
}

const saveAsEnabled = (app: ElectronApplication): Promise<boolean | undefined> =>
  app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById("save-as")?.enabled);

const previewDirs = (): string[] => readdirSync(tmpdir()).filter((n) => n.startsWith("jide-preview-"));

async function runTests(page: Page): Promise<void> {
  await page.getByTestId("test").click();
  await expect(page.getByTestId("tests-banner")).toBeVisible();
}

async function shot(page: Page, name: string): Promise<void> {
  if (!SHOTS) return;
  mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
}

test("signed out: the preview shows above the login; Musterlösung green, Schüleransicht red, close removes the folder and returns to the login", async () => {
  const backend = await startBackend();
  const before = new Set(previewDirs());
  const { app, page } = await launch({ JIDE_EXERCISES_DIR: "", JIDE_API_URL: backend.url });
  await expect(page.getByTestId("code-input")).toBeVisible();
  const pageErrors: string[] = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  await sendLink(app, TOKEN);

  await expect(page.getByTestId("preview-chip")).toHaveText("Vorschau");
  await expect(page.getByTestId("preview-close")).toHaveText("← Vorschau schließen");
  await expect(page.getByTestId("preview-strip")).toContainText("nichts wird gespeichert oder abgegeben");
  await expect(page.getByTestId("preview-info")).toContainText("aus dem Editor, ");
  await expect(page.getByTestId("hand-in")).toHaveCount(0);
  await expect(page.getByTestId("save-status")).toHaveCount(0);
  await expect(page.getByTestId("save-as")).toHaveCount(0);
  await expect(page.getByTestId("preview-mode-solution")).toHaveAttribute("aria-pressed", "true");
  const created = previewDirs().filter((n) => !before.has(n));
  expect(created).toHaveLength(1);
  expect(await saveAsEnabled(app)).toBe(false); // Datei > Speichern unter … is off while a preview is open

  // Musterlösung: green
  await runTests(page);
  await expect(page.getByTestId("tests-banner")).toContainText("3 von 3 Tests bestanden");
  await shot(page, "48-solution-light");

  // Schüleransicht: the starter, red
  await page.getByTestId("preview-mode-starter").click();
  await expect(page.getByTestId("preview-mode-starter")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".monaco-editor .view-lines").first()).not.toContainText("sc.nextInt");
  await runTests(page);
  await expect(page.getByTestId("tests-banner")).not.toContainText("3 von 3 Tests bestanden");
  await shot(page, "48b-starter-light");

  // edits are discarded by the switch back
  await setEditorText(app, page, "void main() {}\n");
  await page.getByTestId("preview-mode-solution").click();
  await expect(page.locator(".monaco-editor .view-lines").first()).toContainText("nextInt");

  await page.getByTestId("preview-close").click();
  await expect(page.getByTestId("code-input")).toBeVisible();
  expect(pageErrors).toEqual([]);
  await expect.poll(() => saveAsEnabled(app)).toBe(true);
  await expect(page.getByTestId("preview-strip")).toHaveCount(0);
  await expect.poll(() => previewDirs().filter((n) => !before.has(n))).toEqual([]);
  await exitApp(app);
});

test("signed in: a new link replaces the open preview without a save error; close returns to the list", async () => {
  const backend = await startBackend();
  const { app, page } = await launch({ JIDE_EXERCISES_DIR: "", JIDE_API_URL: backend.url });
  await login(page, backend.code);
  await expect(page.getByTestId("exercise").first()).toBeVisible();
  const before = new Set(previewDirs());

  await sendLink(app, TOKEN);
  await expect(page.getByTestId("preview-chip")).toBeVisible();
  const first = previewDirs().filter((n) => !before.has(n));
  expect(first).toHaveLength(1);
  await setEditorText(app, page, "void main() {}\n"); // pending edit while the new link arrives

  await sendLink(app, TOKEN2);
  await expect.poll(() => previewDirs().filter((n) => !before.has(n) && !first.includes(n)).length).toBe(1);
  await expect(page.getByTestId("preview-chip")).toBeVisible();
  await expect(page.getByTestId("app-notice")).toHaveCount(0);
  await expect(page.locator(".monaco-editor .view-lines").first()).toContainText("nextInt"); // the new preview, not the edited old one
  await expect(page.getByTestId("preview-mode-solution")).toHaveAttribute("aria-pressed", "true");
  expect(previewDirs().filter((n) => !before.has(n))).toHaveLength(1); // the old folder is gone

  await page.getByTestId("preview-close").click();
  await expect(page.getByTestId("exercise").first()).toBeVisible();
  await expect.poll(() => previewDirs().filter((n) => !before.has(n))).toEqual([]);
  await exitApp(app);
});

test("local exercises folder mode: the preview works too; an expired link shows the notice", async () => {
  const backend = await startBackend();
  const { app, page } = await launch({ JIDE_API_URL: backend.url });
  await expect(page.getByTestId("exercise").first()).toBeVisible();
  await sendLink(app, GONE);
  await expect(page.getByTestId("app-notice")).toContainText("abgelaufen");
  await expect(page.getByTestId("preview-chip")).toHaveCount(0);
  await sendLink(app, TOKEN);
  await expect(page.getByTestId("preview-chip")).toBeVisible();
  await runTests(page);
  await expect(page.getByTestId("tests-banner")).toContainText("3 von 3 Tests bestanden");
  await page.getByTestId("preview-close").click();
  await expect(page.getByTestId("exercise").first()).toBeVisible();
  await exitApp(app);
});

test("dark mode screenshot of the Musterlösung and the Schüleransicht", async () => {
  test.skip(!SHOTS, "screenshots only with JIDE_T120_SHOTS");
  const backend = await startBackend();
  const { app, page } = await launch({ JIDE_EXERCISES_DIR: "", JIDE_API_URL: backend.url });
  await page.emulateMedia({ colorScheme: "dark" });
  await sendLink(app, TOKEN);
  await expect(page.getByTestId("preview-chip")).toBeVisible();
  await runTests(page);
  await expect(page.getByTestId("tests-banner")).toContainText("3 von 3 Tests bestanden");
  await shot(page, "48d-solution-dark");
  await page.getByTestId("preview-mode-starter").click();
  await runTests(page);
  await expect(page.getByTestId("tests-banner")).not.toContainText("3 von 3 Tests bestanden");
  await shot(page, "48bd-starter-dark");
  await exitApp(app);
});

test("the detached Angabe window shows the preview chip and time", async () => {
  const backend = await startBackend();
  const { app, page } = await launch({ JIDE_EXERCISES_DIR: "", JIDE_API_URL: backend.url });
  await sendLink(app, TOKEN);
  await expect(page.getByTestId("preview-chip")).toBeVisible();
  await page.getByTestId("detach-assign").click();
  const win = await expect
    .poll(async () => app.windows().length)
    .toBe(2)
    .then(() => app.windows().find((w) => w !== page)!);
  await expect(win.getByTestId("preview-info")).toContainText("aus dem Editor, ");
  await expect(win.getByTestId("preview-info")).toContainText("Vorschau");
  await exitApp(app);
});

test("exam mode ignores the link", async () => {
  const backend = await startBackend();
  const { mkdtempSync, writeFileSync, cpSync, rmSync } = await import("node:fs");
  const { examplesDir } = await import("./helpers");
  const examDir = mkdtempSync(join(tmpdir(), "jide-exam-"));
  try {
    writeFileSync(join(examDir, "exam.json"), JSON.stringify({ mode: "exam", title: "Probe", handInPath: "P:\\", jdkPath: null, allowTests: true }));
    cpSync(join(examplesDir, "summe"), join(examDir, "exercises", "summe"), { recursive: true });
    const before = new Set(previewDirs());
    const { app, page } = await launch({ JIDE_EXAM_DIR: examDir, JIDE_API_URL: backend.url }, newUserData());
    await expect(page.getByTestId("exam-start")).toBeVisible();
    await sendLink(app, TOKEN);
    await expect(page.getByTestId("app-notice")).toBeVisible();
    await expect(page.getByTestId("preview-chip")).toHaveCount(0);
    expect(previewDirs().filter((n) => !before.has(n))).toEqual([]);
    await exitApp(app);
  } finally {
    rmSync(examDir, { recursive: true, force: true });
  }
});
