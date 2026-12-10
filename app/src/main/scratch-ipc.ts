import { t } from "./i18n";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { app, BrowserWindow, dialog, ipcMain } from "electron";
import { context } from "./context";
import { examMode } from "./exam-state";
import { findRealExercise, workspaceRoot } from "./exercises";
import { saveProject } from "./project-save";
import { scratchHandlers } from "./scratch-handlers";

/** Scratch operations for the renderer. Not available in exam mode (the context has no Scratch there). */
export function registerScratchIpc(): void {
  const h = scratchHandlers(() => context().scratch, workspaceRoot, findRealExercise, async (id) => (await context().source.gradedView?.(id)) ?? null);
  ipcMain.handle("jide:scratch-create", (_e, title: unknown) => h.create(title));
  ipcMain.handle("jide:scratch-rename", (_e, id: unknown, title: unknown) => h.rename(id, title));
  ipcMain.handle("jide:scratch-delete", (_e, id: unknown) => h.delete(id));
  ipcMain.handle("jide:scratch-add-class", (_e, id: unknown, name: unknown) => h.addClass(id, name));
  ipcMain.handle("jide:scratch-delete-class", (_e, id: unknown, path: unknown) => h.deleteClass(id, path));
  ipcMain.handle("jide:scratch-choose-assignment", (e, id: unknown) =>
    h.chooseAssignment(id, async () => {
      const win = BrowserWindow.fromWebContents(e.sender);
      const options: Electron.OpenDialogOptions = {
        title: t("dialog.chooseAssignment"),
        properties: ["openFile"],
        filters: [{ name: "Markdown (.md)", extensions: ["md"] }]
      };
      const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
      return r.canceled ? undefined : r.filePaths[0];
    })
  );
  ipcMain.handle("jide:scratch-import", (e, kind: unknown) =>
    h.importExercise(kind, async (k) => {
      const win = BrowserWindow.fromWebContents(e.sender);
      const options: Electron.OpenDialogOptions =
        k === "folder"
          ? { title: t("dialog.chooseFolder"), properties: ["openDirectory"] }
          : { title: t("dialog.chooseZip"), properties: ["openFile"], filters: [{ name: t("dialog.zipFilter"), extensions: ["zip"] }] };
      const r = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
      return r.canceled ? undefined : r.filePaths[0];
    })
  );
  ipcMain.handle("jide:scratch-import-path", (_e, kind: unknown, path: unknown) => h.importPath(kind, path));
  ipcMain.handle("jide:scratch-copy-exercise", (_e, id: unknown, mode: unknown) => h.copyExercise(id, mode));
  // Hiding exercises (T54): choices per account, only on this laptop; refused in exam mode.
  // "Speichern unter …": the open project as an importable ZIP. Not in exam mode; the renderer only names the exercise.
  ipcMain.handle("jide:project-save", (e, id: unknown) =>
    saveProject(id, {
      examMode: () => !!examMode(),
      find: findRealExercise,
      workspaceRoot,
      gradedView: async (gid) => (await context().source.gradedView?.(gid)) ?? null,
      pick: async (defaultName) => {
        const win = BrowserWindow.fromWebContents(e.sender);
        const options: Electron.SaveDialogOptions = {
          title: t("dialog.saveAs"),
          defaultPath: join(app.getPath("documents"), defaultName),
          filters: [{ name: t("dialog.zipFilter"), extensions: ["zip"] }]
        };
        const r = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
        return r.canceled || !r.filePath ? undefined : r.filePath;
      },
      write: (path, bytes) => writeFile(path, bytes)
    })
  );
  ipcMain.handle("jide:hidden-get", () => context().hidden?.get() ?? {});
  ipcMain.handle("jide:hidden-set", (_e, id: unknown, mode: unknown) => context().hidden?.set(id, mode) ?? {});
  // Positions of the class boxes (T73): same scope as the hidden choices; in exam mode nothing is stored.
  ipcMain.handle("jide:class-positions-get", (_e, id: unknown) => context().positions?.get(id) ?? {});
  ipcMain.handle("jide:class-positions-set", (_e, id: unknown, positions: unknown) => context().positions?.set(id, positions) ?? {});
  ipcMain.handle("jide:scratch-pick-assignment", (_e, id: unknown, path: unknown) => h.pickAssignment(id, path));
}
