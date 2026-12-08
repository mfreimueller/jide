# bench-agent

Java agent of the object bench (M15). Student objects live in a **separate JVM** that the app starts; student code never runs inside `java-helper`. Java 25, no runtime dependencies (the jar sits on the student's class path), output `target/bench-agent.jar`.

```
mvn -q -B verify          # or: npm run build -w bench-agent / npm test -w bench-agent
```

## Starting

```
java -cp <runDir><pathSep><bench-agent.jar> at.jide.bench.Agent <port> <token> [<studentFile>...]
```

Optional JVM option `-Djide.lang=de|en`: language of the agent's messages until a request says otherwise (default `de`).

- `<runDir>`: the directory with the compiled student classes (default package).
- `<port>`: the app listens on `127.0.0.1:<port>`; the agent connects (loopback only) and sends `hello`.
- `<token>`: random per start; the app must close the connection if the token in `hello` is wrong.
- `<studentFile>...`: the student's source files (paths or plain names; only the file name is used). Exceptions are mapped to the first stack frame whose file name is one of these.
- stdin/stdout/stderr stay the student program's: a method reading `System.in` reads the process stdin, prints go to the process stdout/stderr. Before each response the agent flushes `System.out` and `System.err`, so output is written to the pipes before the result is sent (the pipes and the socket are different file descriptors: the app should drain stdout/stderr before it prints a result). To make that deterministic, after the flush and before the response the agent writes the **sync marker** `\u0001JIDESYNC:<id>\u0002` to the real stdout and stderr; the app strips it from the output and waits for it on both pipes before it handles the response of request `<id>`.
- When the control connection closes (app ended or killed it), the agent halts. Stopping = the app kills the process. `System.exit` in student code ends the JVM (the socket closes; the app reports it, T75).

## Protocol

One JSON object per line (UTF-8, `\n`), both directions. U+2028/2029 are escaped in output.

Agent to app, first line: `{"op":"hello","token":"<token>"}`.

Requests: `{"id":<number>,"op":"...", ...}`. Responses carry the same `id`:

- success: `{"id":1,"ok":true, ...}`
- error: `{"id":1,"ok":false,"error":"<code>","message":"<text>", ...}`

**Language.** The texts the agent writes itself (`message` of errors; not the message of a student exception) are German or English. Start with `-Djide.lang=en` (default German); every request may carry `"lang":"de"|"en"`, which switches the language from then on (the app sends it with every request, so a language switch applies to a running bench). Unknown values are ignored. The examples below show German texts.

Calls run one at a time on a worker thread. A request that arrives while one is running is answered immediately with `busy`; the control thread stays responsive. Every op (also `inspect`/`release`) goes through the worker.

### Typed arguments

`args` is a list parallel to `paramTypes`: `{"kind":"int"|"long"|"double"|"float"|"boolean"|"char"|"string"|"null"|"ref","value":...}`. `value`: number (dot as decimal separator; the app converts `100,5` to `100.5`), boolean, a one-character string for `char`, text for `string`, the handle number for `ref`; none for `null`. Conversion follows Java's method invocation rules: widening only (`int` to `long`/`float`/`double`, `long` to `float`/`double`, `float` to `double`, `char` to `int` and wider), boxing to `Object`/`Integer`/... , `null` for any reference type, a `ref` must be an instance of the parameter type. Anything else gives an `argument` error `Parameter 1 'betrag' (double): Erwartet wird double, übergeben wurde aber ein String.` (the name comes from the optional `paramNames` list, otherwise only the position).

`paramTypes` are type names as the outline shows them: `String`, `double`, `Konto`, `ArrayList<Konto>` (generics and spaces are ignored, matched by erasure against simple name or qualified name), `int[]`, `String...` (= `String[]`). The signature must match exactly (no overload resolution).

### Values

Every value (results, fields) is one of:

| kind    | shape | meaning |
|---------|-------|---------|
| `value` | `{"kind":"value","type":"double","text":"150.0"}` | primitive or boxed primitive, printed like Java; `type` is `int long double float boolean short byte char String` |
| `value` | `{"kind":"value","type":"String","text":"\"Anna\""}` | String as a Java literal in double quotes; `char` as `'a'` (escapes like Java) |
| `null`  | `{"kind":"null","text":"null"}` | |
| `ref`   | `{"kind":"ref","ref":3,"className":"Konto"}` | any other object (also arrays, collections); `className` is the simple name (`int[]`, `ArrayList`) |

The agent keeps a handle for every object it handed out (the same object always gets the same `ref`) until `release`.

### Ops

| op | request fields | success response |
|----|----------------|------------------|
| `new` | `class`, `paramTypes`, `args`, opt. `paramNames` | `value` (a `ref`) |
| `call` | `ref` (instance) or `class` (static), `method`, `paramTypes`, `args`, opt. `paramNames` | `value` (absent for `void`) |
| `inspect` | `ref` | `className`, `fields`: `[{"type","name","value","declaringClass"}]`, own class first, then superclasses; all non-static fields incl. private. Arrays: elements `[0]`, `[1]` ... JDK collections/maps: elements `[0]`... / `[key]` (their internals are not accessible) |
| `statics` | `class` | `className`, `fields` as above for the static fields of the class and its superclasses |
| `release` | `refs`: `[n, ...]` | `released`: number of dropped handles |

`call` finds methods of any visibility declared in the object's class, its superclasses and interface default methods. A static method can be called with `ref` or `class`; an instance method needs `ref`.

### Errors

| `error` | when |
|---------|------|
| `bad_request` | invalid JSON, missing/ill-typed field, unknown `op` (message starts with `Ungültige Anfrage:`) |
| `not_found` | unknown class, constructor, method, or released/unknown `ref` |
| `argument` | wrong argument count/kind/type, abstract class, non-static method via `class` |
| `busy` | another call is running |
| `exception` | the student's code threw: `exception` (simple name), `exceptionClass` (full name), `message` (empty string if none), `file`, `line`, `frameClass` (simple name, `Outer.Inner` for nested) and `frameMethod` (a constructor is reported as the class name) of the first stack frame in a student file; all four absent if none. `InvocationTargetException` and `ExceptionInInitializerError` are unwrapped to the cause; `StackOverflowError` etc. are reported too |
| `internal` | bug in the agent |

### Example

```
agent -> {"op":"hello","token":"s3cret"}
app   -> {"id":1,"op":"new","class":"Konto","paramTypes":["String","double"],"args":[{"kind":"string","value":"Anna"},{"kind":"double","value":100.5}]}
agent -> {"id":1,"ok":true,"value":{"kind":"ref","ref":1,"className":"Konto"}}
app   -> {"id":2,"op":"call","ref":1,"method":"getStand","paramTypes":[],"args":[]}
agent -> {"id":2,"ok":true,"value":{"kind":"value","type":"double","text":"100.5"}}
app   -> {"id":3,"op":"call","ref":1,"method":"einzahlen","paramTypes":["double"],"args":[{"kind":"double","value":-5}]}
agent -> {"id":3,"ok":false,"error":"exception","message":"Betrag muss positiv sein","exception":"IllegalArgumentException","exceptionClass":"java.lang.IllegalArgumentException","file":"Konto.java","line":22}
app   -> {"id":4,"op":"inspect","ref":1}
agent -> {"id":4,"ok":true,"className":"Konto","fields":[{"type":"String","name":"inhaber","value":{"kind":"value","type":"String","text":"\"Anna\""},"declaringClass":"Konto"}, ...]}
```
