import { describe, expect, it, vi } from "vitest";

vi.mock("./scratch", () => ({ isScratchId: (id: unknown) => typeof id === "string" && id.startsWith("scratch-") }));

import type { Exercise } from "@jide/shared";
import { chooseMainClass, declaresMain } from "./main-class";

const files = [
  { path: "Main.java", content: "void main() {\n}\n" },
  { path: "Spiel.java", content: "class Spiel {\n  public static void main(String[] args) {}\n}\n" },
  { path: "Hund.java", content: "class Hund {\n  // void main() only in a comment\n  String s = \"void main(\";\n}\n" }
];
const req = { files };
const ex = (id: string): Exercise & { mainFile: string } => ({ id, mainFile: "Main.java" }) as Exercise & { mainFile: string };

describe("declaresMain", () => {
  it("finds classic and Java 25 main methods", () => {
    expect(declaresMain("void main() {}")).toBe(true);
    expect(declaresMain("class A { public static void main(String[] a) {} }")).toBe(true);
    expect(declaresMain("class A { static void  main (String... a) {} }")).toBe(true);
  });
  it("ignores comments, strings, text blocks and other names", () => {
    expect(declaresMain("// void main()\nclass A {}")).toBe(false);
    expect(declaresMain("/* void main() */ class A {}")).toBe(false);
    expect(declaresMain('class A { String s = "void main()"; String t = """\nvoid main()\n"""; }')).toBe(false);
    expect(declaresMain("class A { void mainLoop() {} int main; }")).toBe(false);
  });
});

describe("chooseMainClass", () => {
  it("Scratch: runs the open class when it declares main", () => {
    expect(chooseMainClass(ex("scratch-abc"), req, "Spiel.java")).toBe("Spiel");
  });
  it("Scratch: falls back to the main file when the open class has no main", () => {
    expect(chooseMainClass(ex("scratch-abc"), req, "Hund.java")).toBe("Main");
    expect(chooseMainClass(ex("scratch-abc"), req, "Main.java")).toBe("Main");
    expect(chooseMainClass(ex("scratch-abc"), req, undefined)).toBe("Main");
    expect(chooseMainClass(ex("scratch-abc"), req, "Fehlt.java")).toBe("Main");
    expect(chooseMainClass(ex("scratch-abc"), req, 42)).toBe("Main");
  });
  it("course exercises always run the main file", () => {
    expect(chooseMainClass(ex("summe"), req, "Spiel.java")).toBe("Main");
  });
});
