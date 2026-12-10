import { describe, expect, it } from "vitest";
import { buildInit, countLines, decideAvailability, decideRun, exerciseBreakpoints } from "./debug-plan";

describe("countLines", () => {
  it("counts like the helper: a trailing terminator does not start a line", () => {
    expect(countLines("")).toBe(0);
    expect(countLines("a")).toBe(1);
    expect(countLines("a\n")).toBe(1);
    expect(countLines("a\nb")).toBe(2);
    expect(countLines("a\nb\n")).toBe(2);
    expect(countLines("a\r\nb\r\n")).toBe(2);
    expect(countLines("a\rb")).toBe(2);
    expect(countLines("\n")).toBe(1);
    expect(countLines("\n\n")).toBe(2);
    expect(countLines("a\n\n")).toBe(2);
  });
});

describe("exerciseBreakpoints", () => {
  it("keeps the files of the exercise only", () => {
    expect(exerciseBreakpoints({ "A.java": [1], "Gone.java": [2], "B.java": [] }, ["A.java", "B.java"])).toEqual({ "A.java": [1] });
  });
});

describe("decideAvailability", () => {
  const env = (o: Partial<Parameters<typeof decideAvailability>[0]>) => ({
    exam: false,
    examAvailable: () => false,
    packaged: false,
    probe: async () => false,
    ...o
  });
  it("exam mode: the probe of the exam JDK, nothing else", async () => {
    expect(await decideAvailability(env({ exam: true, examAvailable: () => true, packaged: true }))).toBe(true);
    expect(await decideAvailability(env({ exam: true, examAvailable: () => false, packaged: true, probe: async () => true }))).toBe(false);
  });
  it("installed app: the bundled runtime has the modules, no probe", async () => {
    let probed = false;
    expect(await decideAvailability(env({ packaged: true, probe: async () => ((probed = true), false) }))).toBe(true);
    expect(probed).toBe(false);
  });
  it("dev and tests: the java found on this machine", async () => {
    expect(await decideAvailability(env({ probe: async () => true }))).toBe(true);
    expect(await decideAvailability(env({ probe: async () => false }))).toBe(false);
  });
});

describe("decideRun", () => {
  it("runs as always without breakpoints, whatever the availability", () => {
    expect(decideRun({}, true)).toEqual({ kind: "plain" });
    expect(decideRun({}, false)).toEqual({ kind: "plain" });
  });
  it("debugs with breakpoints when available", () => {
    expect(decideRun({ "A.java": [3] }, true)).toEqual({ kind: "debug", breakpoints: { "A.java": [3] } });
  });
  it("runs plainly with a note when breakpoints exist but the debugger is unavailable", () => {
    expect(decideRun({ "A.java": [3] }, false)).toEqual({ kind: "plain-with-note", reason: "modules" });
  });
});

describe("buildInit", () => {
  it("lists the Java files with / separators and the class dir", () => {
    const init = buildInit({ files: [{ path: "pkg\\Hello.java", content: "x" }, { path: "data.txt", content: "" }, { path: "Main.java", content: "y" }] }, "/run/1");
    expect(init).toEqual({ classDir: "/run/1", sources: [{ path: "pkg/Hello.java" }, { path: "Main.java" }] });
  });
  it("marks where the student's code ends in the file the harness is appended to", () => {
    const req = {
      files: [
        { path: "Summe.java", content: "class Summe {\n  int add(int a, int b) { return a + b; }\n}\n" },
        { path: "Other.java", content: "class Other {}\n\n\n" }
      ],
      harness: { appendTo: "Summe.java", content: "public static void main(String[] a) {}" }
    };
    expect(buildInit(req, "/r").harness).toEqual({ file: "Summe.java", afterLine: 3 });
  });
  it("counts a last line without terminator", () => {
    const req = { files: [{ path: "A.java", content: "class A {\n}" }], harness: { appendTo: "A.java", content: "" } };
    expect(buildInit(req, "/r").harness).toEqual({ file: "A.java", afterLine: 2 });
  });
  it("has no harness entry without a hidden main", () => {
    expect(buildInit({ files: [{ path: "A.java", content: "class A {}" }] }, "/r").harness).toBeUndefined();
  });
});
