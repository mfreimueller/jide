import { app, ipcMain } from "electron";
import type { OpenResult, PreviewInfo } from "../shared-types/api";
import { examMode } from "./exam-state";
import { t } from "./i18n";
import { installAppMenu } from "./menu";
import { previewStore } from "./preview";

/**
 * IPC of the teacher preview (T119). The preview is opened by a `jide://preview` link (deep-link-handler.ts, event
 * "jide:open-preview"); the page then uses the normal exercise calls with the preview's id (exercises.ts routes them
 * to the preview store). Here: info, switching between Musterlösung and Schüleransicht, closing.
 */
export function registerPreviewIpc(): void {
  ipcMain.handle("jide:preview-info", (): PreviewInfo | null => previewStore().info());
  ipcMain.handle("jide:preview-switch-mode", async (_e, mode: unknown): Promise<OpenResult> => {
    if (examMode()) return { ok: false, message: t("msg.previewNotInExam") };
    return previewStore().switchMode(mode);
  });
  ipcMain.handle("jide:preview-close", (): Promise<void> => previewStore().close());

  // Datei > "Speichern unter …" is disabled while a preview is open.
  previewStore().onChange(installAppMenu);

  // Quit: the folder goes away with the app (the next start also removes what a crash left behind).
  app.on("will-quit", () => previewStore().closeSync());
  if (!examMode()) void previewStore().cleanupLeftovers().catch(() => undefined);
}
