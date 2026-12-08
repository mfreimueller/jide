import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { _electron as electron, expect, test, type ElectronApplication, type Locator, type Page } from "@playwright/test";

export const appDir = resolve(__dirname, "..");
export const examplesDir = resolve(appDir, "..", "examples");
export const screenshotDir = join(appDir, "e2e", "screenshots");

let userData: string;
const running: ElectronApplication[] = [];

/** Registers the per-test temp user data folder and app cleanup. Call once per spec file. */
export function useTempApp(): void {
  test.beforeEach(() => {
    userData = mkdtempSync(join(tmpdir(), "jide-e2e-"));
    mkdirSync(screenshotDir, { recursive: true });
  });
  test.afterEach(async () => {
    // exit first: an exam-mode app with changes that were not handed in asks before it closes
    for (const app of running.splice(0)) {
      await exitApp(app);
      await app.close().catch(() => undefined);
    }
    rmSync(userData, { recursive: true, force: true });
    for (const d of extraDirs.splice(0)) rmSync(d, { recursive: true, force: true });
  });
}

/**
 * Ends the app right away (no close handshake, so exam mode does not ask). Windows that are still
 * opening finish first: exiting while a window's ready-to-show → show() is pending crashes Electron
 * on macOS (EXC_BAD_ACCESS in makeKeyAndOrderFront), and the next launch then never gets ready.
 */
export async function exitApp(app: ElectronApplication): Promise<void> {
  await app
    .evaluate(async ({ BrowserWindow }) => {
      const until = Date.now() + 3000;
      const opening = (): boolean => BrowserWindow.getAllWindows().some((w) => !w.isDestroyed() && !w.isVisible());
      while (opening() && Date.now() < until) await new Promise((r) => setTimeout(r, 25));
    })
    .catch(() => undefined);
  await app.evaluate(({ app: a }) => a.exit(0)).catch(() => undefined);
}

/** Another empty user data folder (a second laptop), removed after the test. */
export function newUserData(): string {
  const dir = mkdtempSync(join(tmpdir(), "jide-e2e-"));
  extraDirs.push(dir);
  return dir;
}
const extraDirs: string[] = [];

/** `userDataDir` defaults to the test's own folder. An empty JIDE_EXERCISES_DIR switches to online mode. */
export async function launch(
  extraEnv: Record<string, string> = {},
  userDataDir?: string,
  extraArgs: string[] = []
): Promise<{ app: ElectronApplication; page: Page }> {
  const app = await electron.launch({
    args: [appDir, ...extraArgs],
    env: { ...process.env, JIDE_LANG: "de", JIDE_USER_DATA_DIR: userDataDir ?? userData, JIDE_EXERCISES_DIR: examplesDir, ...extraEnv }
  });
  running.push(app);
  const page = await app.firstWindow();
  await page.setViewportSize({ width: 1280, height: 800 });
  return { app, page };
}

export function userDataDir(): string {
  return userData;
}

export function card(page: Page, title: string) {
  return page.getByTestId("exercise").filter({ hasText: title });
}

export async function openExercise(page: Page, title: string): Promise<void> {
  await card(page, title)
    .getByRole("button", { name: /Öffnen|Weiterarbeiten|Ansehen|Open|Continue|View/ })
    .click();
  // objectBench exercises open on the "▦ Klassen" tab: the editor is there but hidden
  await expect(page.locator('.monaco-editor .view-lines, [data-testid="class-diagram"]').filter({ visible: true }).first()).toBeVisible();
}

/** Replaces the whole content of the active editor with `text`. */
export async function setEditorText(app: ElectronApplication, page: Page, text: string): Promise<void> {
  await page.locator(".monaco-editor .view-lines:visible").click();
  await page.keyboard.press("ControlOrMeta+A");
  await page.keyboard.press("Delete");
  // Monaco auto-closes brackets/quotes and auto-indents when typing; paste instead.
  await app.evaluate(({ clipboard }, t) => clipboard.writeText(t), text);
  await page.keyboard.press("ControlOrMeta+V");
}

/**
 * Clicks a button that closes its own window. On Linux the window can be gone before Playwright's
 * click call returns ("Target page, context or browser has been closed"); that error is fine, any
 * other one is not. Callers assert the effect (window count, chip, panel) afterwards.
 */
export async function clickClosingButton(locator: Locator): Promise<void> {
  const page = locator.page();
  try {
    await locator.click();
  } catch (err) {
    if (!page.isClosed()) {
      // the close event may land just after the failing call
      await page.waitForEvent("close", { timeout: 1000 }).catch(() => undefined);
    }
    if (!page.isClosed()) throw err;
  }
}

/**
 * page.screenshot with one retry: the very first capture of a cold Electron launch under xvfb
 * (no GPU) can fail with "Unable to capture screenshot"; after two animation frames it works.
 */
export async function screenshot(page: Page, options?: Parameters<Page["screenshot"]>[0]): Promise<Buffer> {
  try {
    return await page.screenshot(options);
  } catch (err) {
    if (!(err instanceof Error) || !err.message.includes("Unable to capture screenshot")) throw err;
    await page.evaluate(
      () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(undefined)))),
    );
    return await page.screenshot(options);
  }
}
