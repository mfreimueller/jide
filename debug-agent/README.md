# debug-agent

Debugger of M23 (SPEC §3.2a). A **separate JVM** (JDI, module `jdk.jdi`) that attaches to the student's program over JDWP on `127.0.0.1` and is driven by the Electron main process with JSON lines. Java 25, no third-party runtime dependencies. The program's stdin/stdout/stderr never go through the agent.

```
mvn -q -B verify          # or: npm run build -w debug-agent / npm test -w debug-agent 
```

Result: `target/debug-agent.jar` (runnable). Tests start a real agent and a real child JVM (`javac -g --release 25` fixtures); they need a JDK with `jdk.jdi`.

## Starting

```
java -jar debug-agent.jar [--timeout <ms>]
```

- `--timeout`: how long the agent waits for the program to attach (default 10000).
- The agent's stdin/stdout are the control channel (JSON lines, UTF-8, `\n`). stderr is for internal diagnostics only.
- Sequence:
  1. The agent prints `{"event":"listening","port":N}` (JDI `SocketListen`, `127.0.0.1`, random port).
  2. The main process starts the program (stdio stays with it) with `-agentlib:jdwp=transport=dt_socket,server=n,suspend=y,address=127.0.0.1:N` and the class dir as class path. The program stays suspended until `start`.
  3. The agent prints `{"event":"attached"}`, or `{"event":"error","message":"..."}` and exits with code 1 (timeout, no JDI, cannot listen).
  4. `init` and `breakpoints` may be sent before or after `attached` (even before `listening` is read: requests are queued by the pipe). `start` resumes the program; if it arrives before the attach, it is remembered and executed on attach.
- The agent exits with code 0 when the program ends (after the `exited` event), after `stop`, and when stdin reaches EOF (the VM is disposed then; the main process must kill the program itself if it is still alive).

## Protocol

Requests: `{"id":<number>,"op":"...",...}`. Replies carry the same `id`:

- success: `{"id":1,"ok":true, ...}`
- error: `{"id":1,"error":"<English text>"}` (no `ok`). A line that is not valid JSON gets `{"id":null,"error":"..."}`. The agent keeps running after every error.

Events have no `id` and arrive at any time (a request reply and an event may interleave; for `continue`/`step*` the order is: reply, `resumed`, then `paused`/`exited` later).

Error texts are English diagnostics; the app maps or shows them as it sees fit.

### Setup requests

| op | fields | reply |
|----|--------|-------|
| `init` | `sources: [{"path":"Summe.java"}, ...]` (relative to the class dir, `/` separators, package folders allowed: `pkg/Hello.java`), optional `harness: {"file":"Summe.java","afterLine":7}`, optional `classDir: "/abs/path/to/run/dir"` | `{}` |
| `breakpoints` | `file`, `lines: [7,13]` | `{"breakpoints":[{"line":7,"effective":7,"state":"verified"},...]}` |
| `start` | | `{}` (resumes the VM) |

`init`: only classes whose source file is one of `sources` are *student code*. The harness is appended to `harness.file` after the student's `afterLine` lines; lines `> afterLine` of that file are hidden (no breakpoints, never reported, never stopped at). `classDir` is the directory with the compiled `.class` files; the agent reads the class files of paused frames from there (`java.lang.classfile`) to make `notYet` precise (see below). Without it, or if a class file cannot be read, `notYet` falls back to names only (`line: null`). Send `init` before `start`. Without `init` every non-JDK class counts as student code and nothing is hidden.

`breakpoints` replaces the whole set of that file (`lines: []` clears it). It works before the class is loaded (the agent watches class preparation). One entry per requested line, in request order:

- `state: "verified"`: set; `effective` is the line the breakpoint stops at. A line without code is mapped to the next line with code at or after it: the smallest such line over all loaded classes of that file (a comment between or before statements, a blank line between methods, a class header or a closing brace map to the next executable line, also in another method). If there is none (behind the last line with code), or the next code line is a hidden harness line, it stays `pending` (a class loaded later may still provide one). A line with code in several methods (a lambda on the same line) gets a breakpoint in each.
- `state: "pending"`: no loaded class has code there (yet); `effective` is `null`. When a class is prepared later and the line resolves, an event is sent: `{"event":"breakpoint","file":"Summe.java","line":8,"effective":9,"state":"verified"}`. Lines that never resolve stay pending without further events.
- `state: "ignored"`: hidden harness line, or `file` is not one of the `sources`; `effective` is `null`; no breakpoint exists.

Two requested lines mapping to the same effective line share one breakpoint.

### Execution requests

`continue`, `stepOver`, `stepInto`, `stepOut` (reply `{}`; error `"The program is not paused."` if not paused), `stop` (reply `{}`, then the VM is killed, event `exited`, the agent exits 0).

Step granularity is the line. All threads are suspended on every stop. **The debugger only stops in student code**: stepping that lands in a JDK class (`java.*`, `javax.*`, `jdk.*`, `sun.*`, `com.sun.*` are never entered: step filters) or on a hidden harness line keeps stepping (`stepInto` semantics) until student code is reached again or the program ends. Example: `stepOut` of the first student method that was called from the hidden `main` stops at the first line of the second student method that the harness calls; if there is none, the program runs to its end.

### Events

| event | shape |
|-------|-------|
| `listening` | `{"event":"listening","port":N}` |
| `attached` | `{"event":"attached"}` |
| `breakpoint` | see above (a pending breakpoint resolved) |
| `paused` | `{"event":"paused","reason":"breakpoint"\|"step","frames":[{"index":0,"method":"addiere","display":"addiere(x, y)","file":"Summe.java","line":13},...]}` |
| `resumed` | `{"event":"resumed"}` (sent for every `continue`/`step*`, before the VM runs; automatic re-stepping through hidden code does not produce events) |
| `exited` | `{"event":"exited"}` then the agent exits 0 |
| `error` | `{"event":"error","message":"..."}` then the agent exits 1 (attach failed) |

`frames`: student frames only, innermost first (`index` 0 is where the program stopped). Frames in JDK classes (e.g. a student lambda called by `forEach` shows the student frames, not `forEach`) and on hidden harness lines are left out, so `index` is the position in this list, not the JVM stack depth. `file` is the matching `sources` path. `method` is the method name (constructors: the simple class name); `display` is `method(argName, ...)` (parameter names; empty parentheses if there is no variable table). `reason` is `breakpoint` if a student breakpoint was hit (also when a step ended there at the same time), else `step`.

The exit code of the program is **not** reported (JDI does not provide it); `exited` has no `code`.

### Inspection (only while paused)

`variables {"frame":i}` (`i` = `index` from `frames`):

```json
{"id":5,"ok":true,"vars":[ {...}, ... ],"notYet":["ergebnis"]}
```

`vars` order: `this` first (instance methods and constructors), then parameters and visible locals in declaration order (the order of the class file's variable table). Variable shape:

| field | meaning |
|-------|---------|
| `name` | variable name |
| `type` | simple Java type name (no package, no outer class): `int`, `double`, `String`, `Item`, `Integer`; arrays with the length of the first dimension: `int[3]`, `int[2][]`, `Item[0]` |
| `kind` | `primitive`, `string`, `null`, `object`, `array` |
| `value` | `primitive`/`string`: formatted like Java prints it: `150.0`, `true`, `-3`, `1.5E10`, `'a'` (char with single quotes, Java escapes), strings as a Java literal with double quotes and escapes (`"a\"b\n"`). Also present for **enum constants** (`kind` `object`): the constant name, e.g. `ROT`. Not present for other objects |
| `ref` | `object`/`array`: handle for `expand` |
| `length` | `array`: element count; `string` that was cut (see below): the original number of characters |

Choices: **boxed types** (`Integer`, `Double`, `Character`, `Boolean`, `Long`, `Short`, `Byte`, `Float`) are shown like primitives (`kind` `primitive`, `type` `Integer`, `value` `77`; a null box is `kind` `null`), as in the object bench. **Strings** carry their value and are not expandable (no `ref`). The `value` literal is capped at 1000 characters (including the opening quote): a longer one is cut there and ends with `…"` (so at most 1002 characters), and `length` holds the original string length; strings that were not cut have no `length`. Other objects (also collections, `StringBuilder`, ...) have no value; they are expanded to their fields. The agent never calls `toString()` or any method of the program.

`notYet`: `[{"name":"ergebnis","line":13}, ...]`, the method's locals that are declared **later** in the method: their scope starts after the current instruction (`start_pc > codeIndex` in the class file's LocalVariableTable) and they are not visible now. Locals whose scope has already ended (a `for` variable after the loop, a variable of a finished block) are **not** listed. `line` is the source line of the instruction immediately before the scope start, i.e. the line whose execution makes the variable visible (the UI: "ergebnis erscheint hier, sobald Zeile 13 ausgeführt ist"). A name that has several later scopes is listed once with the earliest. Entries are ordered by scope start. Variables whose line is a hidden harness line are left out. If the class file is not available (`classDir` missing or unreadable), `notYet` falls back to the names JDI knows (all declared locals that are not visible, including ones whose scope ended) and every `line` is `null`; `line` is also `null` if no line number can be found.

`expand {"ref":r,"offset":0}`:

- object: `{"vars":[...]}`: its instance fields (private and inherited ones too, no static and no synthetic fields), superclass fields first, each class in declaration order, same variable shape.
- array: `{"vars":[...],"more":N}`: elements `[offset]`, `[offset+1]`, ... (names `"[i]"`, at most 100 per call), `more` = elements after the returned ones (0 if none). Page through with `offset`.

Refs are valid only while paused: **all refs are invalidated on every `continue`/`step*`** (and the next `paused` hands out refs again; the same object may get the same number, do not rely on it). Using an old ref gives an error.

## Notes

- Compile the program with `-g` (variable names); without it `variables` answers with an error and frames show `display` without argument names.
- Needs the modules `jdk.jdi` (agent) and `jdk.jdwp.agent` (program JVM) in the runtime.
- Student code is identified by source file, not by class name: nested classes, lambdas and anonymous classes of a student file are student code.
