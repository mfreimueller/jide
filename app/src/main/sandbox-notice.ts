import { t } from "./i18n";
import type { AppNotice } from "../shared-types/api";

/** Shown once per start when the AppImage runs without the Chromium sandbox (M13). */
export const noSandboxNotice = (): AppNotice => ({ kind: "info", text: t("notice.noSandbox") });

export interface SandboxNoticeInput {
  platform: string;
  /** `process.env.APPIMAGE` (set only inside a running AppImage). */
  appImage: string | undefined;
  /** `app.commandLine.hasSwitch("no-sandbox")`. */
  noSandboxSwitch: boolean;
  /** Tests (user data override), smoke runs and exam mode never show it. */
  suppressed: boolean;
}

/** True when the notice should be shown: Linux AppImage started with `--no-sandbox`. */
export function shouldWarnNoSandbox(i: SandboxNoticeInput): boolean {
  return !i.suppressed && i.platform === "linux" && Boolean(i.appImage) && i.noSandboxSwitch;
}
