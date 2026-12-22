# J;DE – Spec (Draft v0.1, 2026-10-30)

A minimal Java IDE for Java beginners, preferably first-year (1. Jahrgang) Informatik classes at HTLs (POS 1xHIF), with exercises distributed by a thin backend and an offline exam mode.

J;DE (for "Java IDE"); the technical name is "JDE" where a semicolon cannot be used (installer file, app data folder). Internal identifiers (npm packages @jide/*, IPC channels, JIDE_* env vars, Java package at.jide.helper, repo name "jide") stay "jide".

## 1. Objective

Students should be able to start working on an exercise without downloading, extracting or opening projects.
They enter a personal code once. From then on they see the exercises the teacher has unlocked, write code, test it against teacher-provided tests and hand it in with one click.

**Users**
- *Students*: beginner programmers, preferably in 1st-year (1. Jahrgang) Informatik classes at HTLs; own Windows or Linux laptops, no admin rights assumed.
- *Teacher*: manages courses, students and exercises, collects hand-ins.

**Scope note**: Prefer the simplest thing that works and low maintenance over generality or scalability.

**Success criteria**
- A student goes from "app installed" to "running their first exercise" in under 2 minutes, with no file handling.
- A hand-in reaches the backend with a server-side timestamp and is visible in the teacher view.
- In exam mode the app runs from a read-only network share, with no installation and no internet.

## 2. Modes

| | Online mode | Exam mode |
|---|---|---|
| Runs on | Student laptops (Windows, Linux x64 AppImage) | School exam PCs (Windows), started from the Angabelaufwerk |
| Distribution | Per-user installer (no admin), auto-update | Unpacked folder copied to the Angabelaufwerk, no installation |
| Activated by | default | `exam.json` next to the exe |
| Identity | Personal code (one per student) | Student types their name at start |
| Exercises from | Backend | `exercises/` folder next to the exe |
| JDK | Bundled JDK 25 | JDK 25 installed on the exam PC, found via `JAVA_HOME` (override: `jdkPath` in `exam.json`) |
| "Testen" | on | on |
| "Abgeben" | Upload to backend | Copy to the configured hand-in drive (default `P:\`, a per-student drive) |
| Autosave | local | to the hand-in drive, every ~60 s and on every run/test |

`exam.json` (example):
```json
{
  "mode": "exam",
  "title": "1. Test POS – Jänner",
  "handInPath": "P:\\",
  "jdkPath": null,
  "allowTests": true,
  "language": "de"
}
```

`language` is optional (`"de"` or `"en"`, anything else is a validation error). If set, it fixes the UI language of the exam and the student cannot change it (see "Language (M19)"); if absent, the usual language resolution applies.

## 3. Functional requirements

### 3.1 Editor (both modes)
- Monaco editor, UI in the app language (German or English, see "Language (M19)"). Code font: JetBrains Mono, bundled with the app, ligatures off (editor, assignment code, console).
- Syntax colors as in the design; identifiers starting with an uppercase letter are colored as types (Monaco's Java grammar has no type tokens).
- Autosave; if saving fails the student stays in the exercise and sees "Speichern fehlgeschlagen" (no code is ever discarded).
- Syntax highlighting for Java.
- File tree for multi-file exercises. Files can be marked read-only (e.g. a given class).
- **Auto-compile**: compiles ~500 ms after the student stops typing. Errors and warnings show as red/yellow squiggles and in a "Probleme" list. javac messages are in the UI language (German or English).
- **Auto-completion (Option A, no real code analysis)**:
  - Java keywords and snippets (`if`, `for`, `while`, `do`, `switch`, `void main()`, …).
  - A curated catalogue of standard classes and methods used in the slides: `IO`, `System.out`, `String`, `Math`, `Scanner`, `Random`, `Integer`, `Double`, `Character`, `Arrays`, `ArrayList`, `Files`/`Path` (file operations), etc., with short descriptions in the UI language (`doc` / `example` German, `doc_en` / `example_en` English).
  - Identifiers already present in the current file.
  - Heuristic member completion: `sc.` → `Scanner` methods if `Scanner sc = …` is declared in the file.
- Assignment text is shown rendered (Markdown → HTML, never raw) in a side panel.

### 3.2 Running programs
- "Ausführen" compiles and runs the program in a built-in console. stdin is fully interactive (`Scanner`).
- Each run starts with an empty console.
- Scratch (own programs, imports, copies): if the file open in the editor declares a `main` method (`void main(` outside comments and literals, classic or Java 25 style), Ausführen/F5 runs that class; otherwise the exercise's `mainFile`. So a Scratch project with several `main` methods can run each of them. Testen and all non-Scratch exercises always use `mainFile`.
- If the code has compile errors, nothing runs: the console says "Dein Programm enthält noch Fehler – schau unter Probleme." and the "Probleme" tab opens.
- A "Stopp" button kills the process. Output is capped at 1 MB: when reached, the program is stopped and the console says "Dein Programm hat sehr viel ausgegeben und wurde gestoppt (Endlosschleife?)."
- Uncaught exceptions are shown with the line number in the student's file. Clicking it jumps to the line.

### 3.2a Debugger (M23)
- **Breakpoints** are set by clicking in the editor's gutter or with F9 on the cursor line (a pale dot shows on hover; tooltips "Haltepunkt setzen (F9)" / "Haltepunkt entfernen (F9)"). They move with edits, and are stored per exercise and file **only on this laptop** (in exam mode in memory only), never in the hand-in, and are not shown in the graded read-only view. A breakpoint on a line without code applies to the next line of the file that has code.
- **Gutter marks**: red dot = breakpoint. Hollow ring = set while a program runs without the debugger ("Gilt ab dem nächsten Ausführen"); it becomes a dot when that run ends. Grey dot = the program cannot stop there (hidden harness line, "Hier kann das Programm nicht anhalten").
- **No extra button** (BlueJ style): if breakpoints are set, Ausführen (F5) runs the program under the debugger and pauses at the first breakpoint reached; without breakpoints it runs as in §3.2. Testen and object-bench calls (§3.4a) ignore breakpoints.
- **Debug bar** above the editor (it travels with the detached Code window): Weiter (F5), Schritt über (F10), Schritt hinein (F11), Schritt heraus (⇧F11) with the status "Angehalten · Zeile N", greyed with "Läuft – hält am nächsten Haltepunkt" while the program runs. Stopp stays in the toolbar. The Konsole tab bar says "Programm angehalten – wartet auf dich" while paused; the Konsole keeps working, including input.
- **While paused** the current line is highlighted (its file opens). All threads are suspended.
- **Variablen** is a tab next to "Angabe" in the right panel. It exists only during a debug run, opens on every pause (a collapsed Angabe panel expands) and the panel goes back to "Angabe" when the program ends. It moves with the Angabe panel when detached. Content: the call stack "Aufrufe" (student frames only; a click shows that frame's locals and line, the top frame is selected on every pause) and the table "Variablen in <method>" with name, type and value as Java prints it, including `this`. Objects and arrays expand lazily (arrays show the first 100 elements, "… N weitere" loads the next 100; strings longer than 1000 characters are cut "… (N Zeichen)"). Values changed since the last pause are highlighted yellow, with a legend only when a row is yellow. Locals not assigned yet show "<name> erscheint hier, sobald Zeile N ausgeführt ist." Between pauses: "Programm läuft – Werte erscheinen beim nächsten Halt."
- The debugger only stops in the student's own code: never in JDK classes and never in the hidden `main()` (§3.3). Stepping into such code continues until student code is reached again.
- The editor stays editable while paused. Once a file of the exercise is edited, the note "Du hast den Code geändert. Das Programm läuft noch mit dem alten Code – zum Übernehmen Stopp drücken und neu ausführen." appears and the paused-line marker is hidden. Breakpoints of an edited file are stored but apply from the next run.
- Stopp, the output limit, leaving the exercise, closing the window and quitting the app end the program and the debug agent.
- v1 has no watch expressions, conditional breakpoints or changing values.
- **Exam mode**: allowed. It uses the student's own JDK (§5); if that JDK lacks `jdk.jdi` / `jdk.jdwp.agent`, the debugger is off and programs run normally. Whenever the debugger cannot start (missing modules, blocked local connection, agent failure), the program runs without it and the Konsole shows the yellow note "⚠ Der Debugger konnte nicht starten – dein Programm läuft ohne Haltepunkte." plus the reason in grey.
- Technique: a separate JVM (`debug-agent`, JDI; protocol in `debug-agent/README.md`) listens on 127.0.0.1 with a random port and the program is started with `-agentlib:jdwp=...` to attach; the program's stdin/stdout stay with the app. The bundled runtime includes `jdk.jdi` and `jdk.jdwp.agent`; the java-helper compiles with `-g`.

### 3.3 Hidden `main()` (optional per exercise)
- Java 25 compact source files (`void main()`) are the default.
- An exercise can provide a hidden harness, e.g. a `main()` that calls `summe(...)`. The student's file then contains only the method(s) to fill.
- Implementation: implicit classes cannot be referenced from other files. So the harness is **appended to the end** of the student's file in a temp build directory before compiling. Line numbers of the student's code stay unchanged. Errors inside the harness are reported as "Fehler im vorgegebenen Code" (the exercise is broken, not the student's code).
- If no harness is set, the student writes `main()` themselves.

### 3.4 Tests ("Testen")
Two test types, both defined by the teacher in `tests.yaml`:

```yaml
tests:
  - name: "3 + 4"
    type: io              # feeds stdin, compares stdout
    input: "3\n4\n"
    expected: "7"
    match: contains       # exact | contains | trimmed | lines (default: trimmed, whitespace-normalized)
    timeout: 2s
  - name: "summe(-2, 5)"
    type: check           # Java expression compared to an expected value
    call: "summe(-2, 5)"
    expected: "3"
  - name: "Person speichert Namen"
    type: check
    code: |               # free-form block that returns boolean
      var p = new Person("Anna");
      return p.getName().equals("Anna");
```

- `call` results are compared as text with `expected`: `String.valueOf(result)`, arrays as `[1, 2, 3]`. Floating-point values must match exactly; for a tolerance use a `code` block.
- Prefer `check` tests for methods; use `io` only when the output itself is what is being tested. For programs with prompts or debug output use `lines` or `contains`.
- `io` match modes: `exact` (only line endings normalised), `trimmed` (default; whitespace-normalized, whole output must be equal), `contains` (expected is a substring of the output), `lines`.
- `lines`: output and expected are normalised like `trimmed`; then every non-empty expected line must equal a whole output line, in order. Other output lines (prompts, debug output, blank lines) are ignored. An empty `expected` (or only whitespace) is rejected for `contains` and `lines`, since it would match any output; `exact` and `trimmed` accept it and then mean "prints nothing".
- Decimal rule (`trimmed`, `contains`, `lines`; not `exact`): a comma or dot between two digits counts as the same, so `3,14` matches `3.14`. Reason: `printf("%.2f", x)` prints `3,14` on a German-locale JVM, while teachers write `3.14`. A comma or dot not between two digits (`[1, 2]`, `a,b`) is unchanged.
- `check` tests are compiled into the same compilation unit (appended like the harness) and started by a generated entry point. Students call their methods directly, without JUnit or reflection in the test code.
- Each test has a timeout (default 2 s). A timeout shows as "Dein Programm hat zu lange gebraucht (Endlosschleife?)".
- Result per test: passed / failed (expected vs. actual) / error (exception, timeout, compile error).
- Summary:
  - all passed → **"Dein Code sieht richtig aus!"**
  - otherwise → **"Da sind noch Fehler in deinem Programm."**
- Tests are not secret: students run them locally and could read them. They are feedback, not grading.

### 3.4a Class diagram and object bench (M15)
Optional per exercise (`objectBench: true`, §4), for object-first exercises in the style of BlueJ: several classes, students create objects and call methods without writing a `main`.

**Where it is shown**
- Only for exercises with `objectBench: true`. A tab "▦ Klassen" sits in front of the file tabs; the diagram fills the editor area. The strip "OBJEKTE" (the bench) sits between the diagram and the bottom panel and is visible only while the Klassen tab is in front.
- Not shown in the graded read-only view (neither diagram nor bench). Allowed in exam mode.
- The detached Code window (M10) shows the diagram only. There the class-menu entries for constructors and static methods are disabled with the tooltip "Die Objektbank gibt es nur im Hauptfenster, nicht im eigenen Code-Fenster."

**Diagram**
- Data: the java-helper op `outline` (`Outliner`) parses the files of the exercise (syntax only, so it also works for code with errors) and returns per class: name, kind (class, abstract, interface, enum, record), `extends`, `implements`, "uses" links (field, parameter, return and local types, `new X()` of other project classes), non-private constructors and methods (parameter names and types, static flag) and file and line. The app updates the diagram after each live compile and keeps the last complete outline while the code has syntax errors.
- A class box shows only the name. Arrows as in BlueJ: dashed line with an open head = "benutzt"; solid line with a hollow triangle = "erbt von" (also "implementiert"). Legend at the bottom right.
- A class whose file changed since the last successful compile has a dashed border and the note "nicht übersetzt".
- The layout is automatic and layered (superclasses above). Students can drag boxes; positions are stored per exercise **only on this laptop** (`class-positions.json` in userData, keyed by account and exercise id), never in the hand-in. Positions of classes that no longer exist are dropped.
- Double click (or Enter) on a box opens the class's file at its line.

**Menus** (only non-private members are listed: public, protected, package-private, as in BlueJ)
- Right-click on a class: "Objekt erzeugen" (one entry per constructor; not for abstract classes, interfaces and enums), "Statische Methoden", "Im Editor öffnen".
- Right-click (or Enter/menu key) on an object chip: "Methoden von <Klasse>" (instance methods of its class), "Geerbt von <Oberklasse> ›" (one submenu per project superclass, nearest first; a method that a subclass overrides is listed once, at the subclass), "Geerbt von Object ›" (`equals`, `hashCode`, `toString`; left out where a project class overrides them), then "Inspizieren" and "Entfernen". Double click on a chip inspects the object.
- A method without parameters runs at once. Otherwise a dialog opens (a constructor always opens one): the constructor dialog has "Name des Objekts" (default: class name with a lower-case first letter plus the smallest free number, `konto1`, `konto2` …; must be a Java identifier, not a reserved word, and unique on the bench) and one typed field per parameter. Errors are shown inline at the field and the dialog stays open.

**Arguments** (parsed in the renderer, `bench-args.ts`; literals only, no Java expressions)

| Parameter type | Input |
|---|---|
| `int`, `long` (also `short`, `byte`, wrappers) | whole number, range checked |
| `double`, `float` | decimal number, comma or dot (`100,5` = `100.5`) |
| `boolean` | `true` or `false` |
| `char` | one character in apostrophes, `'a'` (escapes `\n \t \' \\ \uXXXX`) |
| `String` | text in double quotes, `"Ben"` (escapes `\" \\ \n \t`) |
| any other (project) class | the name of an object on the bench |
| any non-primitive type | `null` |
| `Object` | any of the above (a whole number is an `int`, or a `long` if too big; a decimal a `double`) |
| arrays, varargs | cannot be entered yet (the dialog says so) |

The renderer sends typed arguments (`{"kind":"int","value":…}`, …) to the agent. The agent converts them by Java's method-invocation rules (widening, boxing, `null`, a bench object must be an instance of the parameter type) and finds the method by its exact parameter types. A type error comes back as a message in the UI language at the dialog. Protocol: `bench-agent/README.md`.

**Konsole echo.** Every bench action is echoed in the Konsole: a grey `▶` line and a green result, e.g. `▶ new Konto("Anna") → konto1`, `▶ konto1.getStand() → 150.0`. Arguments are shown as typed. Results are printed as Java prints them (`150.0`, `"Anna"`, `'a'`, `null`); a returned object prints `→ Konto (Objekt)`; `void` prints no result. If the call printed nothing, the result stays on the `▶` line; output of the call starts on a new line and the result follows it. An exception is shown in red (`✕ IllegalArgumentException: Text`) with the student's location (`bei Konto.abheben (Konto.java, Zeile 18)`). While a call runs longer than a moment, the Konsole accepts input (stdin goes to the bench JVM).

**Returned objects.** If a call returns an object that is not on the bench, a popup shows the call and the class with "Inspizieren" and "Auf Objektbank legen" (asks for a name, same rules as for new objects).

**Inspector.** A floating panel with the fields of the object (type, name, value; including private ones) and the static fields of its class. A field that holds an object is shown as a chip that opens a nested inspector (back button); `null` is plain text. The inspector reads the object again after every bench action.

**Bench JVM lifecycle.** Objects live in a separate JVM (the bench agent); student code never runs inside the java-helper.
- Lazy start: the first bench action compiles the exercise files into a fresh temp directory (without the harness; `resources/` copied in) and starts the JVM. With compile errors nothing starts ("Dein Programm enthält noch Fehler – schau unter Probleme.").
- The JVM ends and the bench is cleared by: **Stopp** (Konsole: "■ Objektbank beendet."; Stopp is shown for objectBench exercises even without a `mainFile`), **Ausführen** (one program uses the Konsole at a time; no note, since the Konsole is cleared anyway), **a successful live compile after an edit** (Konsole: "Code geändert – Objektbank geleert."), leaving the exercise, closing the window and quitting the app. The temp directory is removed.
- **Testen keeps the bench** (tests run in their own JVM).
- While a program started with Ausführen runs, the bench entries are disabled with the tooltip "Während ein Programm läuft, kann die Objektbank nicht verwendet werden."; while a call is running, with "Die Objektbank arbeitet noch. Warte kurz, bis der Aufruf fertig ist."
- The JVM can also end by itself: `System.exit` in student code, a crash, or output over the limit (as for a normal run). The Konsole then says "■ Programm beendet (System.exit?) – Objektbank geleert." (output limit: "Dein Code hat sehr viel ausgegeben und wurde gestoppt (Endlosschleife?) – Objektbank geleert."), and the bench is empty.

### 3.5 Hand-in ("Abgeben")
- If the last test run failed, tests were not run yet, or the code changed since the last run: confirmation dialog "Wirklich abgeben?" with a text per reason: code changed since the last test → "Du hast deinen Code seit dem letzten Testen geändert. Teste noch einmal, bevor du abgibst."; never tested → "Du hast deinen Code noch nicht getestet."; last run failed → "Da sind noch Fehler in deinem Programm. Möchtest du wirklich abgeben?" Exercises without tests never ask.
- "Code changed" compares the editable files after normalising line endings (CRLF/CR → LF), trailing spaces/tabs on each line and blank lines at the end of the file. Blank lines in the middle and leading indentation count as changes. The same rule drives the "Code geändert – bitte neu testen" hint.
- Multiple hand-ins are allowed; the last one counts.
- **Online mode**: uploads editable files plus the test summary. The server stores a server-side timestamp. Hand-ins after the deadline are accepted and marked "verspätet".
- **Exam mode**: copies files to `<handInPath>\<Aufgabe>\` and writes `abgabe.json` (name, timestamp, test summary). Autosave goes to `<handInPath>\<Aufgabe>\_autosave\`. On opening an exercise (after a crash or on another exam PC) the newer of autosave and hand-in is restored. No lockdown: closing the app asks only if the code changed since the last hand-in. `<Aufgabe>` is the exercise id.

### 3.6 Student onboarding (online mode)
- The teacher issues every student's token: the **personal code is the token**. No other credential is derived from it.
- First start: the student enters the personal code. The app checks it once (`POST /api/student/login`) and stores it locally. Afterwards it sends it as `Authorization: Bearer <code>` with every request.
- The same code works on several laptops at once. On a new laptop the last hand-in per exercise is restored as the starting point. Drafts are local only.
- Hand-in from another device: when an online exercise (not Scratch, not graded) is opened from the list and its local workspace already exists, the app fetches the latest hand-in. Offline or any error: the local state opens, no message. No hand-in, or its time equals the hand-in this laptop already knows (`handins.json`): nothing changes. Otherwise, comparing the editable files with the "Code changed" rule of §3.5: equal to the hand-in → only remembered; no changes since this laptop's last sync point → replaced by the hand-in silently; unsubmitted local changes → dialog "Neuere Abgabe von einem anderen Gerät" (text names the hand-in time in Vienna time) with "Abgabe laden" (replaces the local code, no backup) and "Meinen Stand behalten" (keeps it; this hand-in is remembered and not asked about again, a later one asks again). The dialog comes before the editor opens, so the editor shows the chosen state; "Abgegeben" and its time reflect the loaded or remembered hand-in. Only on opening: no polling, no check on window focus.
- Last sync point: per exercise, `handins.json` stores `base`, a hash of the normalised editable files, written after a hand-in from this laptop and after a restore from the server (fresh or replaced). Without a stored `base` (never synced, or a workspace from an older version) the starter files are the only "unchanged" state; anything else counts as changed and asks.
- "Code zurücksetzen" replaces the code with a new one. The old code stops working immediately; the student needs the new slip. Hand-ins stay.
- Codes: 8 characters from an unambiguous alphabet (no 0/O, 1/I/L), shown as `XXXX-XXXX`, case-insensitive. They are stored readable (needed for the code sheet). Login and all student routes are rate-limited per IP (IPv6 clients per /64 block, so rotating addresses inside one home connection does not help), which makes guessing impractical.

### 3.6a `jide://practice` link (practice exercises from the course page, M11)
- Format: `jide://practice?src=<https URL of a practice zip>` (exactly one non-empty `src`; `jide://practice/?src=…` also works). Any other action or a missing `src` shows an error in the app, in the UI language (German: "Unbekannter J;DE-Link." / "Der Link enthält keine Übungsadresse."; the German texts of §3.6a are quoted in German, the app shows the English equivalent in English).
- Host rule (M12): `src` must be `https`, its host name (lower-cased) exactly one of the practice hosts the teacher set for the student's course (§3.7 "Übungs-Links"; no subdomain matching, there is no built-in default host), default port only, no credentials, and the path must end in `.zip` (case-insensitive) with a non-empty file name before it. Any path on such a host is fine (no `/practice/` rule). Encoded separators (`%2f`, `%5c`, backslash) in the path are refused; `..` is normalized by the URL parser before the check. Anything else: "Übungen können nur von Seiten geladen werden, die deine Lehrkraft für deinen Kurs freigegeben hat." and nothing is downloaded.
- Login required (M12): practice links need a signed-in student (online mode with a stored personal code), because the host list comes from the backend. Not signed in (login screen, or local `JIDE_EXERCISES_DIR` mode, which has no account): the notice "Melde dich zuerst mit deinem persönlichen Code an und klick dann den Link noch einmal." and nothing else happens (no download, no switch to the Scratch-only view).
- Registration: the installer / app bundle declares the scheme (`protocols` in electron-builder); at runtime `setAsDefaultProtocolClient("jide")` runs only in normal mode (not in tests, smoke runs or exam mode, so those never change the system handler). Linux AppImage (M13): an AppImage installs no desktop entry, so on every normal start with `APPIMAGE` set the app writes `~/.local/share/applications/jde-jide.desktop` (`Exec="<APPIMAGE path>" %u`, `MimeType=x-scheme-handler/jide;`, `Name=J;DE`, `Icon=` the icon copied to `~/.local/share/icons/hicolor/512x512/apps/jde.png`, `Terminal=false`, `Categories=Education;`) when it is missing or differs (an update or a moved file changes the path), then runs `update-desktop-database ~/.local/share/applications` and `xdg-mime default jde-jide.desktop x-scheme-handler/jide`. Missing tools and errors are only logged (console), never shown. On Linux with `APPIMAGE` `setAsDefaultProtocolClient` is not called.
- Linux without Chromium sandbox (M13): the AppImage's `AppRun` adds `--no-sandbox` when unprivileged user namespaces are blocked (e.g. Ubuntu 24.04 without the AppArmor profile), so the app still starts. In that case (Linux, `APPIMAGE` set, `app.commandLine.hasSwitch("no-sandbox")`; never in tests, smoke runs or exam mode) the app logs one console line and, once per start, shows the in-app info notice "J;DE läuft ohne Sandbox. Eine einmalige Einrichtung behebt das: Handbuch → Die App für Schüler:innen → Linux." after the page signals ready.
- Single instance: only one J;DE runs per user data folder. A second start (link click) quits and forwards its link; the running window is restored and brought to the front. Links arriving before the window is ready are queued (macOS `open-url`, Windows/Linux start / `second-instance` argv).
- Exam mode ignores every link and shows "Im Prüfungsmodus können keine Übungen geöffnet werden.". Messages are shown as an in-app toast, never as a native dialog.
- Handling order (one link after another, never in parallel): (1) exam mode: notice, nothing else; (2) parse (errors above); (3) not signed in: login notice; (4) if a Scratch exercise already has this exact `src` as its import source (`source` in its import info; older copies have none), that copy opens: no network, no host check; (5) the app fetches the course's hosts (`GET /api/student/practice-hosts`): no connection → "Die Übung konnte nicht geladen werden. Bist du mit dem Internet verbunden?"; 401 → the usual session-expired handling (stored code cleared, login screen, "Dein Code ist nicht mehr gültig. Frag deine Lehrkraft nach dem neuen Zettel."); (6) `src` must pass the host rule; (7) the app shows "Übung wird geladen …" and downloads the zip: timeout 20 s, size limit 10 MB (the same as the Scratch zip import; aborted as soon as exceeded, also by `Content-Length`), at most 3 redirects, each target must pass the host rule against the same host list again (else the host error). It is then imported like a zip import (T42, same validation and error messages) with `source` stored, and opened.
- Errors (in-app toast, nothing imported): no connection or timeout "Die Übung konnte nicht geladen werden. Bist du mit dem Internet verbunden?"; HTTP 404 "Diese Übung gibt es auf der Kursseite nicht (mehr)."; other status "Die Übung konnte nicht geladen werden (Fehler <status>)."; too big "Die Übung ist zu groß."; not a zip or invalid exercise.yaml: the import error of 3.6 / T42.
- Opening: main tells the window to open the exercise like a click in the list. An open exercise is saved first like "← Aufgaben" (it stays open if saving fails; if it is the target, nothing changes). An update of a course exercise is not fetched: the student deletes the copy and clicks again.
- Tests only: with the user data folder override (`JIDE_USER_DATA_DIR`) set, `JIDE_TEST_PRACTICE_INSECURE=1` additionally allows `http:` and an explicit port so e2e can use a local HTTP server; the host must still be in the list returned by the backend (the e2e fixture inserts `127.0.0.1` into the test database directly; the backend's host validation is unchanged). Without the user data folder override the variable has no effect.

### 3.6b `jide://preview` link (teacher preview, M21 stage C)
- Format: `jide://preview?token=<43 characters, base64url>`, created by the teacher web ("▶ In J;DE testen", §3.7). The token is a 32-byte random value, valid **10 minutes** and **once**; the backend stores only its SHA-256 hash (`preview_links`, below).
- **No sign-in**: the token is the only credential. The app fetches `GET {server}/api/preview/:token` without a personal code, from its configured server (also in local `JIDE_EXERCISES_DIR` mode and above the login screen). 20 s timeout, about 17 MB limit, no redirects.
- **Exam mode ignores the link** with the notice "Vorschau-Links sind im Prüfungsmodus gesperrt." and fetches nothing. Notices are in-app toasts. Used, expired or unknown token (HTTP 410 `PREVIEW_GONE`, all three alike): "Der Vorschau-Link ist abgelaufen oder wurde schon benutzt. Klick im Lehrer-Web noch einmal auf „In J;DE testen“."; no connection: the usual "could not load" notice. Links are queued like practice links when they arrive before the window is ready.
- **Temporary**: the package and the solution are unpacked into `<tmp>/jide-preview-*/` (`pkg/`, `work/`, `owner.pid`). The folder is removed when the preview is closed, replaced or the app quits; leftovers of a crash are removed at the next start (only if the owner process is dead). The preview is not an exercise source: never listed, never in the hand-in log, never synced, no hidden/graded state, "Speichern unter …" disabled while it is open, no "Abgeben". **A new preview link replaces the open preview** (no question, the old edits are dropped).
- **Screen** (Figma 48–48bd): header "← Vorschau schließen" (closes without asking and returns to the list or login view), purple chip "Vorschau", switch **Musterlösung | Schüleransicht**, Ausführen / Stopp / Testen as usual, no "Abgeben" and no save status; a purple strip "Vorschau aus dem Lehrer-Web: Code ändern und testen geht, nichts wird gespeichert oder abgegeben. Ein neuer Vorschau-Link ersetzt diese Vorschau."; Angabe with the chip "Vorschau · aus dem Editor, HH:MM". The preview opens on **Musterlösung** (the solution files without markers). The code is editable but never saved or sent. Switching the mode **resets the files** to the solution or to the generated starter without asking (Schüleransicht = exactly what students get; tests show what students would see). Running, Testen, the debugger and the object bench work as in a normal exercise; the detached Angabe window shows chip and time.
- Backend: `POST /api/teacher/exercises/preview` builds the student package with the same code path as `PUT …/editor` (validation, starter generation; `harness/`, `resources/` and unknown yaml keys come from the stored zip when `exerciseId` is given, 404 for another teacher's exercise) but saves nothing to `exercises`. Table `preview_links` (migration 0018): `token_hash` CHAR(64) PK, `teacher_id`, `title`, `package` MEDIUMBLOB (student package), `solution` MEDIUMTEXT (JSON `{ files: [{ path, content }] }`, markers cut on delivery), `created_at`, `expires_at` (+10 min). Redeeming deletes the row in the same statement (`DELETE … RETURNING`); expired rows are deleted whenever a link is created. The Musterlösung leaves the backend only through this one-time token; `/api/v1`, the student download and the ZIP export stay free of it. The token never appears in logs.

### 3.7 Teacher view (web, minimal)
- Teacher login goes through pluggable **login providers** (M18). The backend config `LOGIN_PROVIDERS` (comma-separated ids, default `email`) selects them; an unknown or duplicate id stops the server at startup. Only teacher login is pluggable: student codes and grader API keys are separate. A provider (kind `email-link`, `redirect` or `credentials`) only verifies a person and hands `{ provider, subject, email?, displayName? }` to the core, which looks the teacher up in `teacher_identities` (unique per `provider` + `subject`) and creates the session. Teachers are never created by a login: without a matching identity the answer is 401 `NO_ACCOUNT`. `GET /api/teacher/auth/providers` (public) lists the enabled providers as `{ providers: [{ id, label, kind }] }`; the teacher login page does not use it yet.
- The provider shipped today is `email`: passwordless sign-in link by email (single use, valid 15 min), rate-limited, at `/auth/request-link` and `/auth/verify`. Other providers live under `/api/teacher/auth/<id>`. Teacher accounts are created on the server with a command (`npm run teacher:add -w @jide/backend`), which also creates the teacher's `email` identity; there is no account management UI.
- Teacher session: token stored hashed, sent as `Bearer`, valid 30 days **after its last use** (sliding; pushed forward at most once a minute). `POST /api/teacher/auth/logout` ends the current session, `POST /api/teacher/auth/logout-all` all sessions of the teacher including the current one. In the teacher web, the "API-Schlüssel" page has a card "Angemeldete Geräte" with the button "Auf allen Geräten abmelden …" (confirm dialog "Auf allen Geräten abmelden?", button "Überall abmelden"; on success the teacher lands on the login page; if the request fails the teacher stays signed in and the dialog shows the error). Expired sessions and login links are deleted hourly.
- Audit log (operator only, no API and no UI): the table `audit_log` records teacher link requests, logins, failed logins, logouts and logout-all, rate-limit hits (teacher and student, at most one row per minute per address and limiter), student code resets and API key creation/revocation, with time, actor, client IP and a small JSON detail (never tokens, codes, keys, passwords or link URLs). Rows are deleted after `AUDIT_RETENTION_DAYS` (default 180). Details: `backend/README.md`.
- Courses: create, archive.
- Students: paste a list of names → personal codes generated → printable code sheet. Reset code.
- Exercises: upload as zip (exercise folder, see §4). Unlock or hide per course. Optional soft deadline per course.
- Exercise editor (M21, stage A). Besides the zip upload, a teacher creates and edits exercises in the web. Routes: `/kurse/:id/aufgaben/neu` (new) and `/kurse/:id/aufgaben/:exerciseId` (edit; every exercise opens here, uploaded ones too). The Aufgaben tab has "+ Neue Aufgabe" and a "Bearbeiten" button per row. The editor writes the normal exercise folder of §4; the student app is unchanged. Exercises belong to the teacher, not to a course, so the editor is the same from every course.
  - Header: "⤓ Als ZIP exportieren" (downloads the stored package via `GET /api/teacher/exercises/:id/package`; with unsaved changes a hint says the saved version is exported; the export never holds the Musterlösung, see §4) and "Speichern". Three tabs with counts:
    - **Aufgabe**: Titel, Kurzname, Art (`kind`) and the assignment text (`aufgabe.md`) in a WYSIWYG editor (Tiptap; headings, bold, italic, code, lists, code block, GFM tables, links) with a toggle "Bearbeiten | Markdown". Saved as markdown. The **Kurzname** (`id` of the yaml) is filled in from the title while the exercise is new and can be edited until the first save, then it is fixed. Rules: lower case letters, digits and `-`, not empty, not too long, `neu` is reserved. The suggestion is the lower-cased title with ä→ae, ö→oe, ü→ue, ß→ss and any other run of characters → `-`. A new exercise starts with one file `<PascalKurzname>.java` (`void main() {}`) as main file.
    - **Dateien**: list of the Java files and SVG images (`images:`) with "+ Java-Datei" and "+ SVG-Bild hochladen" (SVG up to 2 MB, optional caption), rename and delete per file (the last Java file cannot be deleted), per Java file "Hauptdatei" (exactly one) and "Schüler:innen dürfen ändern" (`editable`). The file opens in Monaco with Java highlighting. Switch "Musterlösung | Vorgabe": Musterlösung is the editable marked-up source, Vorgabe is the generated starter code, read only. Marker blocks are shown as green (solution only) and yellow (starter only) lines; "Als Lösung markieren" wraps the selected lines and always inserts `//@starter` with an indented `// TODO` line the teacher can change. Marker errors (§4) are shown inline with the line number and block saving. The file that `harness.appendTo` points to cannot be renamed or deleted (the editor endpoint returns it as `harnessFile`). `harness/`, `resources/` and yaml keys the editor does not know (e.g. `objectBench`, `harness`) are not editable in the editor but kept untouched on save (the tab says so).
    - **Tests**: `tests.yaml` as forms (same rules as §3.4). Three card kinds: "Methodenaufrufe" (a table, one row per call: Aufruf, Erwartetes Ergebnis, optional name; consecutive `check` tests with a `call` of the same method show as one table, `tests.yaml` keeps one test per row), "Ausgabe prüfen" (`io`: input, expected output, match mode in words: "Diese Zeilen kommen in der Ausgabe vor" = `lines`, "Ganze Ausgabe gleich" = `trimmed`, "Exakt gleich" = `exact`, "Enthält den Text" = `contains`; time limit, written only when not 2 s) and "Eigener Prüfcode" (`check` with `code`, Monaco). Reorder, delete. Code fields are highlighted. Validation as in §3.4 (e.g. an empty expected output is refused for `contains` and `lines`, `io` needs a main file, unique names); problems are shown after the first blocked save.
  - **Saving**: "Speichern" publishes at once (no drafts) and is enabled only with changes (title and Kurzname are checked in the form; marker and test problems block the save and point to the tab). Creating is `POST /api/teacher/exercises/editor` (409 `EXERCISE_EXISTS` if the Kurzname exists), updating `PUT /api/teacher/exercises/:id/editor`; unlocks, deadlines and groups stay. If the exercise has hand-ins, a dialog "Änderungen veröffentlichen?" first names the courses it is unlocked in and the number of hand-ins (from `GET /api/teacher/exercises/:id/usage`): the students see the new version at once, text and tests are replaced, code students wrote is kept, earlier hand-ins and gradings do not change. No dialog without hand-ins. Leaving the editor through a link or the back button with unsaved changes asks first in an own dialog "Änderungen verwerfen?" ("Weiter bearbeiten" / "Verwerfen"); closing or reloading the browser tab uses the browser's own prompt.
  - `exercise.yaml` and `tests.yaml` are written anew on every editor save: comments of an uploaded yaml are lost, order and values are kept. `kind` is written only if it is not `pflicht` or the yaml already had it.
  - **ZIP upload over a Musterlösung**: uploading a zip with the id of an exercise that has a stored Musterlösung clears it (§4). Before that the web shows "Aufgabe ersetzen?" ("Die Musterlösung von „…“ im Editor wird dabei gelöscht. Trotzdem hochladen?"). The list rows carry `hasSolution`.
  - **Word import (M21 stage B)**: in the **Aufgabe** tab the text toolbar has "⤒ Word-Datei importieren …" at its right end, and a `.docx` can be dropped onto the text area (overlay "Word-Datei hier ablegen" only for drags that carry files). Done entirely in the browser, no backend call: `word_import.ts` converts with mammoth (BSD-2, own chunk of about 300 kB, loaded by dynamic `import()` only when a `.docx` is read, never on opening the editor or on paste). An empty text is replaced without asking; a non-empty text asks "Text ersetzen" / "An der Cursorposition einfügen" (main button) / "Abbrechen". Replace and insert are normal editor transactions, so Strg/⌘+Z undoes them. A file that is not `.docx` or cannot be read gives a red notice and leaves the text alone. Afterwards a yellow notice bar (✕ closes it) names the file and what was left out or converted: dropped pictures (counted; the hint points to "+ SVG-Bild hochladen"), code blocks detected, tables turned into text.
    - Cleanup rules, shared by the `.docx` import and by pasting Word clipboard HTML into the text (Tiptap `transformPastedHTML`, `word_paste.ts`; the paste notice "Aus Word eingefügt." appears only if something special happened; HTML not from Word is pasted unchanged): paragraphs whose runs are all monospace (Consolas, Courier, Courier New, …) become one `java` code block per run of consecutive paragraphs, monospace words inside a sentence become inline code; one-column UML tables (lines starting with `+`, `-`, `#`) become a code block without a language; paragraphs starting with a typed bullet (`-`, `•`, `o`, `▪`) become a bullet list; paragraphs that are only "Seite N von M" / "Page N of M" are removed; tabs and runs of spaces become one space (never inside code); a word hyphenated at a line or paragraph end is rejoined only when a lower-case letter + `-` ends the line and the next line starts with a lower-case letter (not before und/oder/bzw./sowie); pictures and `mso-*` styling are dropped; simple tables (no merged cells, one line per cell, empty columns removed) stay tables, others are unpacked into paragraphs in reading order. What remains is what `aufgabe.md` supports: headings, bold/italic, lists, tables, links, code. Texts in `editor.word*` (de + en).
    - Saving escapes a paragraph line that starts with a list, heading or rule marker (`+ `, `- `, `1. `, `#`), so a hand-typed "+ text" stays a paragraph after reload.
  - **"▶ In J;DE testen" (M21 stage C)**: purple button in the editor header, left of "Als ZIP exportieren". It tests the **current editor state, including unsaved changes**, in the installed student app, with the Musterlösung; students see nothing of it. It also works on a new exercise that was never saved. Click: (1) the same checks as "Speichern" (`validateDraft()`: title, Kurzname, marker and test problems) – on an error nothing is sent and the red banner with the heading "Vorschau nicht möglich" shows the problem like a save error; (2) `POST /api/teacher/exercises/preview` with the editor document (plus `exerciseId` of the stored exercise when editing one, so `harness/` and `resources/` are kept); (3) the browser opens `jide://preview?token=<token>` (§3.6b) and a popover under the button says "J;DE öffnet die Vorschau …" with the hints that the preview shows unsaved changes and the Musterlösung and that students see none of it, that the browser may first ask whether it may open J;DE, and that the link works once for 10 minutes; "Erneut öffnen" creates a new link, "Öffnet sich nichts? J;DE herunterladen ↗" points to the GitHub Releases page; ✕, Esc or a click outside closes it. Nothing is saved: the `exercises` row is not touched. Texts de + en.
  - Not in the editor yet: editing `harness/`, `resources/` and the object bench.
- Hand-ins (M20), three levels. **Abgaben** lists the unlocked exercises grouped like the Aufgaben tab (groups in their order, ungrouped under "Ohne Gruppe" last, no headings in a course without groups) with title, kind pill, deadline, "N / M abgegeben" and a progress bar, plus chips "x neu", "x verspätet" and "🔒 x beurteilt"; an exercise whose hand-ins are all graded stays in place, greyed out, with the chip "alle beurteilt". One exercise shows its students (by name) with status (abgegeben / verspätet / keine Abgabe), last hand-in, tests, number of hand-ins and grade, a name search, the filter "only missing hand-ins" and the download of all hand-ins of the exercise as zip (one folder per student). Clicking a student with a hand-in opens it: code (read-only, highlighted), test summary (passed/total), history of all hand-ins of that student, previous/next student of the same exercise; the breadcrumb "Abgaben › exercise › student" leads back. **Grading in the hand-in detail (M22)**: the card "Beurteilung" shows "Noch nicht beurteilt" with "Beurteilen" (the latest hand-in, `canGrade`), or the grade (symbol, time, "Von": "dir · Lehrer-Web" for `source = web` / "Grader" for `api`, overall comment, line comments in the code) with "Bearbeiten" and "Zurückziehen …". "Beurteilen" / "Bearbeiten" turns the card into a draft form (chip "Entwurf · nicht gespeichert"): the five symbols (a symbol is required to save), an overall comment (up to 2000 characters, may be empty) and line comments (click a line number, inline editor, "Übernehmen" / Ctrl+Enter, "Ändern" / "Löschen"; text 1..1000 characters, blank ones are rejected, several per line and in any file are allowed, at most 200). Nothing is sent before "Speichern" (one `PUT /api/teacher/handins/:id/grade` with symbol, comment and all line comments); last save wins over a Grader grade. A web grade locks the exercise like an API grade (the student app shows it unchanged). "Zurückziehen …" asks first, then `DELETE …/grade`: grade and line comments are deleted and the student can hand in again. Only the latest hand-in can be graded; an older one is view only ("ältere Abgabe") with a link to the latest. If the student handed in again meanwhile (`409 NEWER_HANDIN`) nothing is saved; "Zur neuen Abgabe – Entwurf mitnehmen" opens the new hand-in with symbol and overall comment filled in and drops the line comments. Leaving the page with an unsaved *changed* draft (previous/next, breadcrumb, history links, browser back) asks "Entwurf verwerfen?"; closing or reloading the tab gets the browser's own prompt. The form's texts exist in de and en. The levels are computed in the web from `GET /api/teacher/courses/:id/handins`. The sidebar item Abgaben shows "N neu" for the course. A student's latest hand-in is "neu" (`isNew` per matrix cell, `newCount` for the course) until the teacher opens it in the detail view, which sets `handins.seen_at`; a newer hand-in is "neu" again.
- Course setting "Übungs-Links" (tab "Einstellungen"): the hosts practice zips of `jide://practice` links may be downloaded from (§3.6a), e.g. `die-spengergasse.github.io`. Host names only (DNS name with at least one dot, no IP, port or path), at most 20 per course, entries are trimmed and lower-cased, duplicates dropped; saved as a whole list. No default host. The student app asks the backend for the hosts of its course. Teacher web: fourth course tab "Einstellungen" with the host list ("Entfernen") and an input ("Hinzufügen", Enter also adds; a pasted http(s) URL is reduced to its host name); validated client-side too (invalid, duplicate, more than 20 are not sent), every change is saved at once with the full list, a server error is shown inline and the previous list stays.
- Students list shows code, last activity ("noch nie angemeldet" highlighted) and hand-in count. Printable code sheet: A4 cut-out slips with name, class and code.
- Designs: Figma file "jide – Screens" (https://www.figma.com/design/QiOYkq1KgnmpzIjeYYBCGL), pages "Schüler-App" and "Lehrer-Web".
- Exam mode needs no export: the teacher copies exercise folders (§4) into `exercises/` by hand.

### 3.8 Language (M19)
J;DE speaks German (`de`, the source of all texts and the fallback) and English (`en`) in the student app, the teacher web and the backend messages. The manual (`manual/`) stays German. Strings live in a small own module (typed dictionaries, `de` defines the keys and `en` must have the same keys; `@jide/shared/i18n`: `pickLang`, `createT` with `{placeholders}`), no library.
- **Student app, resolution order**: `language` in `exam.json` → env `JIDE_LANG` (tests only) → the stored setting (settings JSON next to the theme) → the system languages (first `de` or `en`) → German. A system language other than de/en therefore gives German.
- **Menu Ansicht › Sprache** (English: View › Language): radio System / Deutsch / English, next to Ansicht › Darstellung (Hell / Dunkel / System; English: View › Appearance, Light / Dark / System). Language names are always in their own language, only "System" is translated. The entry is hidden when `exam.json` fixes the language. A switch applies live: the menu is rebuilt and the renderer store updates, no restart. Electron's role items (copy, paste, …) follow the OS locale.
- **Teacher web**: resolution `?lang=` → localStorage `jide.lang` → browser languages → German. A small DE | EN toggle sits in the sidebar footer above "Abmelden" and on the login page. Dates are formatted from dictionary templates (German output unchanged). In English the grading symbols are shown as symbols only; the German names stay as tooltip and `aria-label`.
- **Backend**: both clients send `Accept-Language` with every request. Error `message`s and the teacher sign-in email are written in that language, fallback German; the error `error` codes are unchanged. Messages are keyed (`AppError(status, code, 'err.key', params)`) and translated per request; validation messages come from zod's de/en locale. Exercise validation errors (`ExerciseError`, exam config errors, keyed in `shared/`) are translated the same way, also when shown through the backend as `INVALID_EXERCISE`. Both clients display the server's `message`.
- **Java side**: java-helper and bench-agent take an optional `lang` (`"de"` | `"en"`) in every request (the app sends it with each one, so a switch applies to running processes; the bench agent also reads `-Djide.lang`, default German; unknown values are ignored). javac diagnostics and bench-agent messages follow that language. See `bench-agent/README.md`.
- **Completion catalogue** (`app/catalogue.yaml`): every entry has `doc_en` and `example_en` next to `doc` / `example` (both required, checked by the parser); an entry may have `sig_en`, the signature with English parameter names, which must match `sig` in name, parameter types and return type. Completion shows `sig_en` in English and falls back to `sig`; keywords and snippets exist in both languages.
- **Glossary** (the same in app, teacher web and backend): Abgabe = submission, abgeben = submit, Aufgabe = exercise, Schüler:in = student, Lehrkraft = teacher, Codezettel = code slip, Beurteilung = grading, beurteilt = graded, freischalten = unlock, Übung = practice exercise.
- **Not translated on purpose**: the bug report and the event log stay German (the teacher reads them); the JVM locale of student programs is not changed (the decimal rule of §3.4 stays: `3,14` = `3.14`); the `/auth/providers` label stays German (the login page does not use it yet).
- **Tests**: e2e runs are pinned to German (`JIDE_LANG=de`); `language.spec.ts` covers English, the switch and the `exam.json` override. Test ids do not depend on the language.

## 4. Exercise format

One folder per exercise. The same format is used for upload, online download and exam mode.

```
summe/
  exercise.yaml
  aufgabe.md          # rendered in the app
  files/
    Summe.java        # starter code shown to the student
  harness/
    Summe.main.java   # optional, appended to files/Summe.java
  tests.yaml          # optional
  resources/          # optional input files (e.g. for file operations), copied to the working directory
```

```yaml
# exercise.yaml
id: summe
title: "Summe zweier Zahlen"
files:
  - path: Summe.java
    editable: true
  - path: Person.java
    editable: false
harness:
  appendTo: Summe.java
  file: harness/Summe.main.java
mainFile: Summe.java   # file that is launched
images:                # optional, read-only SVG diagrams in files/, viewed in the middle area
  - path: klassendiagramm.svg
    title: Klassendiagramm   # optional label in the file list
kind: pflicht         # optional: pflicht | uebung | bonus (default pflicht)
objectBench: false    # optional: class diagram and object bench (BlueJ-like); with true, mainFile may be left out
```

`objectBench: true` switches on the class diagram and object bench for the exercise (object-first exercises: several classes, students create objects and call methods; see §3.4a for the class diagram and object bench). `mainFile` is required unless `objectBench: true`; without `objectBench: true` a missing `mainFile` is a validation error in the UI language (German: `mainFile fehlt oder ist kein Text`). In an exercise without `mainFile` there is no Ausführen button and F5 does nothing; Testen still works for `check` tests. Because there is no main file, such an exercise must not have `io` tests (`io-Tests brauchen eine mainFile.`) and no `harness` (`harness braucht eine mainFile.`); both are rejected at teacher upload and Scratch import. `check` tests without a main file are compiled into a hidden generated class `JideChecks` (with `public static void main(String[])`) next to the student's classes, so `call` expressions are written fully qualified, e.g. `new Konto("A", 100).getStand()`, and see only non-private members. Errors in the generated class are reported as errors in the given code, not in the student's code. Exercises with a `mainFile` (with or without `objectBench`) keep the behaviour of §3.4: `check` code is appended to the main file, unqualified calls work, `io` tests and `harness` are allowed. Example: `examples/bankkonto`.

`kind` is the category of the exercise: Pflicht (needed for the grade), Bonus (counts as Mitarbeit) or Übung (voluntary). It is shown on the student's exercise card as a small outlined text pill ("Pflicht", "Übung", "Bonus"; green, orange, violet) and never in exam mode. Without `kind` a course exercise is Pflicht (pill shown). Any other value is rejected with an error in the UI language (German: `kind muss pflicht, uebung oder bonus sein`). The backend stores it at upload (`exercises.kind`, NULL = Pflicht, so packages uploaded before it existed show Pflicht until uploaded again) and returns it as `kind` (`pflicht` | `uebung` | `bonus`) in `GET /api/exercises`. Scratch: exercises made by "Aufgabe importieren …" or "In Scratch kopieren" show their yaml `kind` (default Pflicht); an exercise from a practice link (`jide://practice`) is always shown as Übung, whatever the yaml says (the rule is derived from the stored import `source`, so copies imported by older versions, whose yaml has no `kind`, show Übung too); own programs have no pill.

The former `difficulty` key (`newbie | advanced | pro`) no longer exists. It is rejected (error in the UI language, German: `difficulty gibt es nicht mehr – bitte kind: pflicht, uebung oder bonus verwenden`) only where a package enters the system strictly: the teacher upload and "Aufgabe importieren …" in Scratch. Everywhere else (packages already stored on the server and downloaded by the app, cached exercises, practice-link zips, local `JIDE_EXERCISES_DIR` folders) the key is silently ignored.

**Musterlösung markers (M21).** In the teacher editor a source file may carry markers, so one file holds both the Musterlösung and the starter code. Three markers, the same in German and English, each **alone on its own line** (surrounding whitespace is allowed):

```java
static int summe(int a, int b) {
    //@solution
    return a + b;
    //@starter
    // TODO
    //@end
}
```

- `//@solution` opens a block. The lines up to `//@starter` (or `//@end` if there is no `//@starter`) exist only in the Musterlösung.
- `//@starter` (optional, once per block) starts the lines up to `//@end` that exist only in the starter code, in place of the solution.
- `//@end` closes the block. Everything outside blocks is in both versions. Several blocks per file are fine; line endings and a trailing newline are kept.
- Errors (nothing is saved; the editor shows them with the line number, the backend answers 400 `INVALID_MARKERS`, message `<path>:<line>: <text>`, first error only): a marker that does not stand alone on its line, `//@starter` or `//@end` without a preceding `//@solution`, a second `//@starter` in a block, `//@solution` inside an open block (no nesting), a block without `//@end`.
- The **starter code is generated** from the markers when the exercise is saved and is what goes into the package (`files/`), so the package, the student download, the grader API package and the ZIP export never contain a marker or the solution.
- The marked-up files are stored **teacher only** in `exercises.source` (JSON `{ "files": [{ "path": "…", "content": "…" }] }`, `MEDIUMTEXT`, migration 0017; NULL = no Musterlösung, i.e. no file has a marker). Only the editor endpoint of the owning teacher returns it. An exercise without a stored source opens in the editor with its files as they are; saving stores source only if a file has a marker.
- A **zip upload** of an exercise sets `source` to NULL (the zip is the truth; the web warns before it clears an existing Musterlösung). Saving in the editor rewrites `exercise.yaml` and `tests.yaml` (comments lost, order and values kept), keeps `harness/`, `resources/` and unknown yaml keys, and runs the same `validatePackage` as an upload.

Working directory for running and testing: a temp copy of the exercise with `resources/` in it.

## 5. Architecture and tech stack

```
┌──────────── Electron app (TypeScript) ────────────┐        ┌──── Uberspace ───────────────┐
│ Renderer: Monaco, file tree, console, test panel  │  HTTPS │ backend/: Hono + TypeScript   │
│ Main: exercise store, mode switch, hand-in        │◄──────►│   REST API, zod validation    │
│ Java helper process (long-running):               │  JSON  │   MariaDB                     │
│   javax.tools compile → diagnostics               │        │   file storage for hand-ins   │
│   launches java for run/test                      │        │ teacher/: SvelteKit SPA       │
└───────────────────────────────────────────────────┘        └───────────────────────────────┘
```

The backend and teacher app follow **parsonxam** (`~/git/Personal/_work/parsonxam`): same stack, same auth code (sign-in links, hashed session tokens, `Bearer` middleware, rate limiter, mailer), same migration and deployment pattern. Copy from there rather than reinventing.

- **Electron + TypeScript + Svelte 5** (renderer), Monaco editor, xterm.js console (plain pipes, no native modules).
- **Java helper**: a Maven project (Java 25, JUnit 5 tests, packaged as one runnable jar). A small Java program that stays running and compiles via `javax.tools.JavaCompiler` in memory. This avoids ~1 s JVM startup per keystroke pause. Programs are run in a separate `java` process so they can be killed.
- **Bench agent** (M15, `bench-agent/`): a dependency-free Java 25 jar started as `java -cp <runDir><sep>bench-agent.jar at.jide.bench.Agent <port> <token> <studentFile>...` in its own JVM for the object bench; student objects never live in the java-helper. The app listens on 127.0.0.1, the agent connects and sends `hello` with the token, then single-line JSON requests (`new`, `call`, `inspect`, `statics`, `release`) with `id`, answered with the same `id`; calls run one at a time (`busy` otherwise); stdin/stdout/stderr remain the student program's. Protocol, errors and examples: `bench-agent/README.md`.
- **JDK**: online mode bundles a jlink'd Temurin JDK 25 (including `jdk.compiler`, and `jdk.jdi` + `jdk.jdwp.agent` for the debugger, §3.2a). Exam mode uses the installed JDK: `jdkPath` from `exam.json` → `JAVA_HOME` → `PATH`. It shows a clear error if no JDK 25 is found.
- **Backend**: Hono + TypeScript + MariaDB on Uberspace (Germany), as in parsonxam. No student code is ever executed on the server.
- **Backend hardening** (M18): the client IP (rate limits, audit log) is taken from `X-Forwarded-For`, counted from the right end past `TRUSTED_PROXY_HOPS` proxies (default 1; 0 ignores the header and uses the socket address; with fewer entries than hops the socket address is used), so a forged left part of the header has no effect. Rate limits key IPv6 addresses by their /64 prefix (IPv4 and IPv4-mapped IPv6 per address); the audit log keeps the full address. With `NODE_ENV=production` the server refuses to start unless `DATABASE_URL`, `ALLOWED_ORIGINS`, `PUBLIC_TEACHER_URL` and `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` are set (no development fallbacks); invalid `TRUSTED_PROXY_HOPS`, `AUDIT_RETENTION_DAYS` or `LOGIN_PROVIDERS` stop it in any mode. All `/api/*` responses carry the Hono `secureHeaders` set (with `Cross-Origin-Resource-Policy: cross-origin`, since the apps load them from other origins; access is decided by CORS). Request bodies are limited to 3 MB (413 `PAYLOAD_TOO_LARGE`); the exercise upload (`POST /api/teacher/exercises`) keeps its own 10 MB limit.
- **Teacher app**: SvelteKit SPA, as in parsonxam's `teacher/`.
- **Shared package**: exercise format types, test-format parser and API types, used by app and backend.

### Backend API (sketch)
| Method | Path | Purpose |
|---|---|---|
| POST | `/api/student/login` | check a personal code, return name and course (the code itself is the token) |
| POST | `/api/teacher/auth/request-link` | send a sign-in link (parsonxam) |
| POST | `/api/teacher/auth/verify` | sign-in link → session token (parsonxam) |
| GET | `/api/teacher/auth/providers` | enabled login providers `{ providers: [{ id, label, kind }] }` (public) |
| POST | `/api/teacher/auth/logout` | end the current teacher session |
| POST | `/api/teacher/auth/logout-all` | end all sessions of the teacher, including the current one |
| GET | `/api/exercises` | unlocked exercises for the student's course |
| GET | `/api/exercises/:id` | exercise package (zip) |
| POST | `/api/exercises/:id/handins` | upload hand-in (files + test summary) |
| GET | `/api/exercises/:id/handins/latest` | restore on a new laptop |
| GET | `/api/exercises/:id/grade` | the graded hand-in with symbol and comments (404 if not graded) |
| GET | `/api/student/practice-hosts` | hosts the student's course allows for practice zips: `{ hosts: string[] }` (sorted) |
| POST | `/api/teacher/exercises/preview` | "In J;DE testen" (§3.7, §3.6b): editor document (+ optional `exerciseId`) → snapshot in `preview_links`, answers `{ token, expiresAt }` (valid 10 min); same validation errors as a save, nothing written to `exercises` |
| GET | `/api/preview/:token` | no login; one-time: `{ title, package (base64 zip), solution: [{ path, content }] }`, then 410 `PREVIEW_GONE` (used, expired or unknown alike) |
| GET | `/api/teacher/courses/:id/practice-hosts` | the course's practice hosts: `{ hosts: string[] }` (404 for another teacher's course) |
| PUT | `/api/teacher/courses/:id/practice-hosts` | replace the list, body `{ hosts: string[] }`; normalised (trim, lower-case, de-duplicated, sorted), at most 20, 400 on an invalid host (message in the request language); returns `{ hosts }` |

### Grading API (grader's Gradeflow, M8)

Auth: `Authorization: Bearer jide_<32 random chars>`, an API key created by a teacher in the teacher web app. Stored as SHA-256 hash; the key is shown once. A key sees only its teacher's courses. Archived courses and students are left out. Errors use the usual `{ error, message }` body; `message` follows `Accept-Language` (German fallback), `error` is the unchanged code.

| Method | Path | Response / body |
|---|---|---|
| GET | `/api/v1/courses` | `[{ id, subject, className, students: [{ id, name }] }]` |
| GET | `/api/v1/courses/:courseId/exercises` | exercises unlocked for the course: `[{ id, slug, title, kind, unlockedAt, deadline }]` (`id` numeric, `slug` = `exercise.yaml` id) |
| GET | `/api/v1/exercises/:exerciseId/package` | the exercise zip (same as the student download) |
| GET | `/api/v1/courses/:courseId/exercises/:exerciseId/handins` | latest hand-in per student, students without a hand-in left out: `[{ handinId, studentId, submittedAt, late, testsPassed, testsTotal, graded, files: [{ path, content }] }]` |
| PUT | `/api/v1/handins/:handinId/grade` | body `{ symbol, comment, lineComments: [{ path, line, text }] }` → `200 { gradedAt }`; replaces an earlier grade of the same student + exercise; `409 NEWER_HANDIN` if the student handed in again after `handinId` |

- `symbol`: `PLUS` (+), `PLUS_WELLE` (+~), `WELLE` (~), `MINUS_WELLE` (−~), `MINUS` (−), as in grader.
- `comment` up to 2000 characters (may be empty); `lineComments` up to 200, `text` up to 1000 characters, `line` 1-based in the hand-in file `path` (must be a file of that hand-in).
- Grading locks the exercise for that student: `POST /api/exercises/:id/handins` then answers `409 GRADED`. No unlocking in M8.
- Teacher web grading (M22, migration 0019): `grades.source` (`'api'` | `'web'`, existing rows `'api'`) records where the last save came from. The teacher web uses its own endpoints with the teacher session (not the API key): `PUT /api/teacher/handins/:handinId/grade` takes the same body and validation as the API and answers `200 { gradedAt }` with source `'web'`; errors as in the API (`400` validation / `INVALID_PATH`, `404 NOT_FOUND` for another teacher's hand-in or an archived student, `409 NEWER_HANDIN`). Last save wins: web and API replace each other's grade of the same student + exercise. `DELETE /api/teacher/handins/:handinId/grade` withdraws the grade and its line comments (`204`); `404 NOT_FOUND` if the hand-in is not the teacher's or the student + exercise has no grade. Afterwards the student can hand in again (no more `409 GRADED`). Only the latest hand-in of a student + exercise can be graded. `GET /api/teacher/handins/:handinId` gains `canGrade` (this is the latest hand-in) and `grade.source`.
- Student list `GET /api/exercises`: every exercise gains `grade: { symbol, gradedAt } | null`. `GET /api/exercises/:id/grade`: `{ symbol, comment, gradedAt, handinId, submittedAt, files: [{ path, content }], lineComments: [{ path, line, text }] }`.

## 6. Project structure

```
jide/
  app/          Electron app
  java-helper/  Java compile/run helper
  bench-agent/  Java agent of the object bench (student objects run in their own JVM, protocol: bench-agent/README.md)
  backend/      Hono API + MariaDB
  teacher/      SvelteKit teacher app
  shared/       types, exercise format, test format
  examples/     sample exercises (also used as test fixtures)
```

## Workflow

As in parsonxam: trunk-based, one short-lived branch per task from `TASKS.md`, atomic commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`), merged into `main` when tests and typecheck pass.

## 7. Testing strategy
- Unit tests for the exercise/test-format parser, harness merging (line numbers!), output comparison and the deadline/late logic.
- Integration tests for the Java helper: compile errors, run with stdin, timeout, harness, check tests. Uses the sample exercises in `examples/`.
- API tests for the backend.
- Manual smoke test on a Windows laptop and, before January, a dry run of exam mode from a network share.

## 8. Milestones

First exam: **2026-11-19**. The switch to the app follows right after. That leaves ~3 weeks from today (2026-10-30), so the order puts the things needed in class first.

| Milestone | Content | Target |
|---|---|---|
| M1 – Local IDE | Editor, highlighting, auto-compile, completion (A), run with console, harness, exercise folder loaded locally | 2026-11-08 |
| M2 – Backend + online mode | Personal codes, exercise download, hand-in, minimal teacher view, installer + auto-update | **2026-11-19** |
| M3 – Tests | `tests.yaml`, test panel, messages, confirmation on hand-in | 2026-11-29 (can slip without blocking the switch) |
| M4 – Exam mode | `exam.json`, local exercises, hand-in to P:, autosave, run from share | **before the 2nd exam (January)**, dry run in December |
| M23 | Debugger (breakpoints, stepping, variables; §3.2a) | v0.21.0, built in parallel with M21 |

## 9. Boundaries

- **Always**: UI texts in German and English (M19; German is the source and the fallback); server-side timestamps for hand-ins; student code runs only on the student's machine.
- **Ask first**: new dependencies with native modules; changes to the exercise format once exercises exist.
- **Never**: execute student code on the server; store more personal data than names and course membership.

**Non-goals (v1)**: watch expressions and conditional breakpoints in the debugger (the debugger itself is M23, §3.2a), debugging object-bench calls, real code analysis for completion, macOS builds, code signing, teacher account management UI, server-side grading, plagiarism detection.

## 10. Risks
1. **Running from a network share** (exam mode): Electron's unpacked folder is ~200 MB of files, and a whole class starts it at once from SMB. Startup may be slow. Windows may warn about executables from network locations. → Test early on the real Angabelaufwerk.
2. **Read-only Angabelaufwerk**: the app must never write next to the exe. Electron's user-data and cache directories go to `%TEMP%`; everything the student produces goes to the hand-in drive.
3. **Unsigned app**: SmartScreen warning on first install. → One-time walkthrough in class.
4. **Antivirus** scanning every compiled `.class` file may slow down auto-compile. → In-memory compilation, write class files only for run/test.

## 11. Decided points
- First exam 2026-11-19; first lesson with the app (install walkthrough) 2026-11-20.
- Exam PCs have `JAVA_HOME` set to a JDK 25.
- The Angabelaufwerk is mapped to a drive letter and read-only for students.
- Exercise updates after publishing: the student's files are kept, only tests/harness/assignment text are updated.
