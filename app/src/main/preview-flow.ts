import { t } from "./i18n";
import { MAX_PACKAGE_BYTES, type PreviewPayload } from "@jide/shared";
import type { AppNotice, PreviewInfo } from "../shared-types/api";
import { MSG_PREVIEW_EXAM_MODE, type DeepLink } from "./deep-link";
import { DOWNLOAD_TIMEOUT_MS, messageHttpStatus, MSG_OFFLINE, MSG_TOO_BIG } from "./practice-import";
import type { PreviewStore } from "./preview";

/** Electron-free handling of a `jide://preview` link (unit-tested with stubs). */
export const MSG_PREVIEW_GONE = (): string => t("msg.previewGone");

/** The answer is the base64 package (4/3 of the zip) plus the solution files as JSON text. */
export const MAX_PREVIEW_BYTES = Math.ceil((MAX_PACKAGE_BYTES * 4) / 3) + 4 * 1024 * 1024;

export type FetchPreviewResult = { ok: true; payload: unknown } | { ok: false; gone: boolean; message: string };

export interface FetchPreviewOptions {
  fetch?: typeof fetch;
  timeoutMs?: number;
  maxBytes?: number;
}

/**
 * `GET {apiBase}/api/preview/<token>`. No personal code and no other credential: the one-time token in the path is
 * the credential. Timeout and size limit like the practice download; redirects are not followed (the answer comes
 * from the configured server itself). Never throws.
 */
export async function fetchPreview(apiBase: string, token: string, opts: FetchPreviewOptions = {}): Promise<FetchPreviewResult> {
  const doFetch = opts.fetch ?? fetch;
  const maxBytes = opts.maxBytes ?? MAX_PREVIEW_BYTES;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? DOWNLOAD_TIMEOUT_MS);
  try {
    const url = `${apiBase.replace(/\/+$/, "")}/api/preview/${encodeURIComponent(token)}`;
    const res = await doFetch(url, { redirect: "manual", signal: ctrl.signal, headers: { accept: "application/json" } });
    if (res.status === 410) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, gone: true, message: MSG_PREVIEW_GONE() };
    }
    if (res.status < 200 || res.status >= 300) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, gone: false, message: messageHttpStatus(res.status) };
    }
    const announced = Number(res.headers.get("content-length"));
    if (Number.isFinite(announced) && announced > maxBytes) {
      await res.body?.cancel().catch(() => undefined);
      return { ok: false, gone: false, message: MSG_TOO_BIG() };
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (res.body) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) {
          await reader.cancel().catch(() => undefined);
          return { ok: false, gone: false, message: MSG_TOO_BIG() };
        }
        chunks.push(value);
      }
    }
    try {
      return { ok: true, payload: JSON.parse(Buffer.concat(chunks).toString("utf8")) as PreviewPayload };
    } catch {
      return { ok: false, gone: false, message: t("msg.packageInvalid") };
    }
  } catch {
    return { ok: false, gone: false, message: MSG_OFFLINE() }; // network failure, abort (timeout), body read error
  } finally {
    clearTimeout(timer);
  }
}

export interface PreviewFlowDeps {
  examMode: boolean;
  /** API base URL of the configured server (also in local `JIDE_EXERCISES_DIR` mode). */
  apiUrl: () => string;
  store: Pick<PreviewStore, "open">;
  download?: FetchPreviewOptions;
}

export type PreviewFlowOutcome = { kind: "preview"; info: PreviewInfo } | { kind: "notice"; notice: AppNotice };

const error = (text: string): PreviewFlowOutcome => ({ kind: "notice", notice: { kind: "error", text } });

/** exam mode -> notice, nothing fetched; fetch (no sign-in needed); unpack into the temp folder, replacing an open preview. */
export async function runPreviewFlow(link: Extract<DeepLink, { kind: "preview" }>, d: PreviewFlowDeps): Promise<PreviewFlowOutcome> {
  if (d.examMode) return { kind: "notice", notice: { kind: "info", text: MSG_PREVIEW_EXAM_MODE() } };
  const r = await fetchPreview(d.apiUrl(), link.token, d.download);
  if (!r.ok) return error(r.message);
  const opened = await d.store.open(r.payload);
  return opened.ok ? { kind: "preview", info: opened.info } : error(opened.message);
}
