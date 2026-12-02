import { describe, expect, it } from "vitest";
import { SyncFilter } from "./bench-link";

function run(chunks: string[]): { out: string; ids: number[] } {
  let out = "";
  const ids: number[] = [];
  const f = new SyncFilter(
    (d) => (out += d.toString("utf8")),
    (id) => ids.push(id)
  );
  for (const c of chunks) f.push(Buffer.from(c, "utf8"));
  f.flush();
  return { out, ids };
}

describe("SyncFilter", () => {
  it("passes plain output through", () => {
    expect(run(["Hallo\n", "Welt"])).toEqual({ out: "Hallo\nWelt", ids: [] });
  });

  it("strips a marker and reports its id", () => {
    expect(run(["Hallo\n\u0001JIDESYNC:12\u0002"])).toEqual({ out: "Hallo\n", ids: [12] });
    expect(run(["a\u0001JIDESYNC:1\u0002b\u0001JIDESYNC:2\u0002c"])).toEqual({ out: "abc", ids: [1, 2] });
  });

  it("finds a marker that is split between reads at any position", () => {
    const text = "x\u0001JIDESYNC:345\u0002y";
    for (let i = 1; i < text.length; i++) {
      expect(run([text.slice(0, i), text.slice(i)]), `split at ${i}`).toEqual({ out: "xy", ids: [345] });
    }
  });

  it("keeps multi-byte characters and lone control characters", () => {
    expect(run(["Grüße \u0001 ende"])).toEqual({ out: "Grüße \u0001 ende", ids: [] });
    expect(run(["\u0001JIDESYNC:x\u0002"])).toEqual({ out: "\u0001JIDESYNC:x\u0002", ids: [] });
  });

  it("releases a held back start of a marker when the stream ends", () => {
    expect(run(["ab\u0001JIDE"])).toEqual({ out: "ab\u0001JIDE", ids: [] });
  });
});
