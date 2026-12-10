# M1 – Local IDE (target 2026-11-08) – done 2026-10-30

Each task ends with something that runs. See SPEC.md for details and the Figma file for the screens.
Implementation is done by Sonnet subagents; planning, review and debugging stay in the main (Opus) session.

- [x] **T1 Scaffold** – npm workspaces (`app`, `shared`), Electron + electron-vite + TypeScript, Monaco in an empty window.
  - Done when: `npm run dev` opens a window with a Java-highlighted editor; `npm run build` and `npm test` pass.
- [x] **T2 Exercise loader** (`shared`) – parse `exercise.yaml`, copy the exercise into a local workspace on first open, never overwrite student files on update.
  - Done when: unit tests for parsing, the first copy and the update rule pass, using `examples/summe`.
- [x] **T3 Java helper** (`java-helper`) – long-running process, JSON over stdin/stdout. `compile` (in memory, `--release 25`, German messages) returns diagnostics; harness appended to the target file.
  - Done when: integration tests pass: a syntax error is reported in the right line, the harness compiles, and an error inside the harness is flagged as such.
- [x] **T4 Editor UI** – file tree, tabs, read-only files, rendered assignment panel (Markdown → sanitized HTML), local autosave.
  - Done when: `examples/summe` opens and edits survive an app restart.
- [x] **T5 Live errors** – compile 500 ms after typing stops → Monaco markers + "Probleme" list.
  - Done when: a missing `;` shows a red squiggle within ~1 s.
- [x] **T6 Run + console** – compile to a temp dir, start `java`, xterm.js console with stdin, Stopp button, 1 MB output cap, clickable exception lines.
  - Done when: a Scanner program reads two numbers and prints the sum; an endless loop can be stopped.
- [x] **T7 Completion** – keywords/snippets, curated class catalogue (IO, String, Math, Scanner, Random, …), identifiers in the file, `sc.` member heuristic.
  - Done when: typing `Math.` lists `max`, `abs`, `sqrt`… with German descriptions.

Windows packaging (installer + bundled JDK) moves to M2, so it's ready for 2026-11-20.

# Before M2 (planned for 2026-10-31)

- [x] **Rename** the tool from "jide" to **J;DE** (for Java IDE). Renamed user-visible places only: window and page title, German UI texts (Java-helper restart message), `productName` "JDE" (app data folder/installer), package description, design mockups and SPEC title. Internal identifiers (npm packages, IPC channels, JIDE_* env vars, Java package, repo name) stay "jide".
- [x] **App icon**: design up to four icon sketches in Figma; the user picks one, then use it for the app (window, installer, logo mark). Chosen: "J;" on blue (Figma page "App-Icon"); files in `app/resources/` (svg, png 512, multi-size ico for the installer).

# M2 – Backend + online mode (due 2026-11-19) – done 2026-11-01

Decisions (2026-10-31): auto-update from GitHub Releases (public repo `mfreimueller/jide`); backend + teacher app on the parsonxam Uberspace account under a new subdomain, own service, port and database; domain and SMTP values stay out of the repo (gitignored `.deploy.env`, as in parsonxam); hand-ins and exercise zips are stored in MariaDB; the student app keeps working on cached exercises when the server can't be reached; no Windows machine → Windows build and smoke tests run on a GitHub Actions Windows runner.
Copy from parsonxam (`~/git/Personal/_work/parsonxam`) rather than reinventing: config, db + migrations, errors, CORS, rate limiter, mailer, teacher auth, deploy scripts, teacher SPA shell.
Test summaries in hand-ins stay empty until M3.

- [x] **T8 Backend scaffold** (`backend/` workspace) – Hono + zod + mysql2 from parsonxam: config, migration runner, errors, CORS, health, rate limiter, mailer (logs mails when no SMTP host), teacher sign-in link → hashed 30-day session, `teacher:add` script. `docker-compose.yml` with MariaDB on a port that doesn't clash with parsonxam.
  - Done when: API tests for health and teacher sign-in (request link, verify, single use, expiry, rate limit) pass against the docker MariaDB.
- [x] **T9 Windows packaging + CI** – electron-builder NSIS per-user installer (no admin) `JDE-Setup-<version>.exe`, Start-menu name "J;DE", `app/resources/icon.ico`; bundled jlink'd Temurin JDK 25 (with `jdk.compiler`) and the java-helper jar; the app finds the bundled JDK when packaged. electron-updater with the GitHub provider. GitHub Actions: tests on every push (macOS + Windows), tag `v*` → build on Windows, silent install, launch smoke test, publish the release.
  - Done when: a tagged release builds in CI, the installed app passes the smoke test on the Windows runner, and a second tag is offered as an update (checked from CI logs).
- [x] **T10 Courses + students** – tables, teacher routes: create/archive course, paste names → personal codes (8 chars, unambiguous alphabet, `XXXX-XXXX`, case-insensitive), reset code, list with last activity and hand-in count. `POST /api/student/login`, student `Bearer` middleware (rate-limited per IP, updates last activity).
  - Done when: API tests pass, incl. "reset makes the old code fail at once" and code normalisation (lower case, with/without dash).
- [x] **T11 Exercises** – teacher: upload zip (validated with the `@jide/shared` parser, size limit, stored in MariaDB, re-upload replaces the package), unlock/hide per course, optional soft deadline per course. Student: `GET /api/exercises`, `GET /api/exercises/:id` (zip).
  - Done when: API tests pass, incl. a broken zip rejected with a German message and a hidden exercise not visible/downloadable for students.
- [x] **T12 Hand-ins** – `POST /api/exercises/:id/handins` (editable files only, size limit, server timestamp, late flag from the course deadline), `GET …/handins/latest`. Teacher: matrix students × exercises, hand-in detail with history, zip of all last hand-ins of one exercise (one folder per student).
  - Done when: API tests pass, incl. unit tests for the late logic and "last hand-in counts".
- [x] **T13 App online mode** – code entry screen (as in Figma), code stored in user data, sent as `Bearer`; exercise list from the backend, packages cached locally (student files never overwritten on update); offline → cached exercises with a hint; "Abgeben" uploads (offline → "Keine Verbindung"); on a new laptop the last hand-in is the starting point; 401 → back to the code screen with a message. API URL set at build time.
  - Done when: e2e tests pass against a local backend (login, list, open, hand in, restore on a fresh user-data dir, offline start).
- [x] **T14 Teacher app** (`teacher/`) – SvelteKit SPA from parsonxam: sign-in, courses, students + printable code sheet (A4 slips), exercises (upload, unlock, deadline, exam-package export may wait for M4), hand-in matrix with "only missing" filter, hand-in detail (highlighted read-only code, history, previous/next student), zip download. Design: `docs/design/teacher-web.html`.
  - Done when: svelte-check passes and a manual walk-through against the local backend covers every screen.
- [x] **T15 Deploy** – bundle the backend (e.g. esbuild) because it imports `@jide/shared` as TypeScript source; `scripts/deploy-backend.sh`, `scripts/deploy-teacher.sh`, `.deploy.env.example`, `docs/deployment.md` (one-time Uberspace setup as in parsonxam). Also a short root `README.md`: what J;DE is (one paragraph), repo layout (app, backend, teacher, shared, java-helper, examples), local dev (`docker compose up -d`, `npm install`, `npm run dev`, running the tests), links to SPEC, docs/release.md, docs/deployment.md and the exercise format (SPEC §4). The repo is public: no server values (domain, SMTP, SSH login) in the README.
  - Done when: the user has run the one-time setup, `/api/health` answers on the real domain and a sign-in mail arrives.
  - Server live 2026-10-31 (API + sign-in mail working); v0.2.0 released with the production API URL.
- [x] **T16 Rehearsal** – real server: course with two test students, both sample exercises uploaded and unlocked, the released Windows app (CI) logs in, downloads, hands in; the hand-ins show up in the teacher view.
  - Done when: done once end to end before 2026-11-18.
  - Done 2026-11-01 by the user (deployed and tested).

Order: T8 and T9 first (T9 is the biggest risk without a Windows machine), then T10 → T11 → T12 → T13, T14 alongside, T15/T16 last.

# M3 – Tests (target 2026-11-29, can slip) – done 2026-11-01

Decisions (2026-11-01): the teacher view keeps showing only the summary (`passed/total`), so the backend and teacher app need no change; "Abgeben" asks for confirmation if the last test run failed, tests were never run, or the code changed since the last run (exercises without `tests.yaml` never ask); both sample exercises get a `tests.yaml`.
Exam-mode `allowTests` waits for M4.

- [x] **T17 Test format** (`shared`) – parse `tests.yaml` (SPEC §3.4) with zod: `io` (input, expected, match `exact | contains | trimmed`, default trimmed + whitespace-normalised) and `check` (`call` + `expected`, or a `code` block returning boolean); timeout like `2s`, default 2 s; German error messages. Output comparison function. The exercise loader reads `tests.yaml`, so a broken one is rejected on upload too. Write `tests.yaml` for `examples/summe` and `examples/maximum`.
  - Done when: unit tests for parsing (valid, every invalid case, defaults) and every match mode pass; uploading a zip with a broken `tests.yaml` gives a German error.
- [x] **T18 Java helper `test`** – runs all tests of an exercise in a temp working dir (with `resources/`). `io`: start the main file with the input, compare stdout. `check`: generated code compiled together with the student's file, so students' methods are called directly (no JUnit, no reflection). Per test: passed / failed (expected vs. actual) / error (exception, timeout, compile error); timeout message "Dein Programm hat zu lange gebraucht (Endlosschleife?)". Errors in generated test code are reported as "Fehler im vorgegebenen Code".
  - Spike done 2026-11-01: for a test run append a generated instance `void main(String[] __args)` instead of the harness; the launcher prefers it over `void main()`, it calls the student's methods directly and sees other classes. Each test runs in a daemon thread with `join(timeout)`. A student-written `main(String[])` clashes → clear message. `call` results compared as text (SPEC §3.4).
  - Done when: integration tests cover pass, fail, exception, timeout and compile error for both test types, using the sample exercises.
- [x] **T19 "Testen" in the app** – toolbar button (only when the exercise has tests), test panel in the bottom panel (as in Figma): one row per test, expected vs. actual for failed ones, summary "Dein Code sieht richtig aus!" / "Da sind noch Fehler in deinem Programm.". Compile errors → no run, "Probleme" opens (as for "Ausführen"). The last result is kept per exercise.
  - Done when: e2e test: a correct and a wrong solution of `summe` show the right results and summary.
- [x] **T20 Hand-in with tests** – confirmation dialog "Da sind noch Fehler in deinem Programm. Möchtest du wirklich abgeben?" (see decision above); the hand-in carries the test summary `{ passed, total }` (`null` when not run or no tests).
  - Done when: e2e tests: green run → no dialog; edit after green run → dialog; the summary shows in the teacher matrix.
- [x] **T21 Release** – v0.3.0 with tests, auto-update from 0.2.0 checked (needs the user's OK to publish).

Order: T17 → T18 (spike first, biggest risk) → T19 → T20 → T21.

# M4 – Exam mode (due before the 2nd exam in January; dry run in December)

Decisions (2026-11-01): after a crash or on another exam PC, opening an exercise restores the newer of the autosave and the last hand-in from the hand-in drive (P: follows the student); exercises are copied by hand into `exercises/` (same folder format as for upload; no teacher-app export); no lockdown, J;DE is a normal window; closing asks for confirmation only if the code changed since the last hand-in; the start from the real Angabelaufwerk is tested early (T22), not only at the dry run.
Designs: Figma "jide – Screens", page "Schüler-App", screens 07–11 (09–11 added 2026-11-01).
Exam mode is the same app as online mode, switched on by `exam.json` next to the exe (SPEC §2). It never talks to the network and never auto-updates. Hand-in folders are named after the exercise id.

- [ ] **T22 Exam folder + share test** – the smallest exam mode needed to start it from a share: `exam.json` next to the exe switches to exam mode; all writable Electron dirs (user data, cache, logs) go to `%TEMP%`; Java from `JAVA_HOME`; exercises listed from `exercises/` next to the exe (reuse the local source). CI (dry-run workflow artifact, no release) builds the unpacked Windows folder without the bundled JDK, with a sample `exam.json` and both sample exercises, as `JDE-Exam-<version>.zip`.
  - Done when: the user has started it from the real Angabelaufwerk on an exam PC and reported start-up time and any Windows warnings.
  - Build merged 2026-11-01 (workflow "Exam build", artifact `JDE-Exam-<version>.zip`; CI: 1–2 s start from a local read-only folder, 159 MB zip, 83 files). On the CI runner the app only starts from a network path (mapped drive or UNC) with `--no-sandbox` ("GPU process isn't usable"). Decision 2026-11-01: change nothing until the user has tried the real share with and without `--no-sandbox` (see docs/exam-mode.md).
- [x] **T23 Exam config + JDK** – `exam.json` parsed and validated (zod, in `shared`), broken file → error screen (Figma 09); title shown in the dark exam bar (Figma 07); JDK lookup `jdkPath` → `JAVA_HOME` → `PATH`, version checked (25 or newer), error screen listing what was searched if missing or too old (Figma 10); nothing is ever written next to the exe; no update check and no backend calls in exam mode.
  - Done when: unit tests for the config and the JDK lookup pass; an e2e test starts exam mode from a read-only folder and opens an exercise.
- [x] **T24 Name entry + exam workspace** – start screen as in Figma 07 (exam title, name field, "Prüfung starten", "N Aufgaben · Testen ist erlaubt"), then the exam workspace as in Figma 08: no exercise list, the exercises from `exercises/` are tabs "Aufgabe 1 …" in the toolbar; dark bar with "PRÜFUNG" + name. The name is asked at every start and goes into `abgabe.json`.
  - Done when: e2e test: name → workspace → switch exercises.
- [x] **T25 Hand-in + autosave to the hand-in drive** – "Abgeben" copies the editable files to `<handInPath>\<id>\` and writes `abgabe.json` (name, exercise id, timestamp, test summary), same confirmation as online (T20); `allowTests: false` hides "Testen". Autosave to `<handInPath>\<id>\_autosave\` every ~60 s and on every run/test. Opening an exercise restores the newer of autosave and hand-in. Status in the dark bar "● zuletzt gesichert auf P:\ um HH:MM" (Figma 08); hand-in drive not reachable → amber status + error toast (Figma 11), work stays local and is retried. Closing the app asks only if the code changed since the last hand-in.
  - Done when: e2e tests: hand-in writes files + abgabe.json; autosave appears; restore after restart with an empty user-data dir; unreachable drive shows the message; close confirmation.
- [ ] **T26 Release + dry run** – the release also attaches `JDE-Exam-<version>.zip` (needs the user's OK to publish).
  - Workflow ready 2026-11-01: release.yml runs exam-build.yml (also on every CI run) and attaches the zip. Release waits for the user's share test (sandbox question). Dry run in December on the exam PCs: start from the Angabelaufwerk, name, exercise, test, hand-in to P:, restart on another PC restores the work.
  - Done when: the dry run went through end to end.

Order: T22 first (biggest risk, needs the user on site), then T23 → T24 → T25, T26 last.

# M5 – Backlog before the roll-out (target 2026-11-18)

Decisions (2026-11-02):
- Removing a student archives them: the data stays in the database, but the student is hidden everywhere and their code stops working at once. There is no archive view and no restore; adding them again creates a new student with a new code.
- Removing an exercise deletes it for good: from the exercise list, from every course, and with all its hand-ins. Hiding per course already exists (T11), so there is no extra hide switch.
- Side panels are not remembered across restarts (default layout at every start) and work the same in exam mode.
- Groups belong to a course. An exercise is in one group or in none; ungrouped exercises come last under "Weitere Übungen"; the teacher orders groups and the exercises inside them with up/down buttons. Exam mode has no groups.

- [x] **T27 Remove a student** – migration: `students.archived_at DATETIME NULL`. Teacher route `DELETE /api/teacher/courses/:courseId/students/:id` sets `archived_at`. Archived students are left out of every teacher list, the hand-in matrix, the zip download and the counts; student login and the `Bearer` middleware reject their code with the same 401 as an unknown code (the app then goes back to the code screen, T13). Teacher app: "Entfernen" per student with a confirmation ("<Name> entfernen? Die Person kann sich danach nicht mehr anmelden.").
  - Done when: API tests: removed student's code fails at once (login and an authenticated route), the student is missing from the list, the matrix and the zip, and the hand-ins are still in the database; adding the same name again gives a new code. svelte-check passes.
- [x] **T28 Delete an exercise** – teacher route `DELETE /api/teacher/exercises/:id` (own exercises only); the existing `ON DELETE CASCADE` removes course links, hand-ins and hand-in files. The exercise list (or a small info route) gives the courses it is unlocked in and the number of hand-ins, for the dialog. Teacher app: "Löschen" per exercise with a confirmation naming the courses and the hand-in count ("… und N Abgaben endgültig löschen?"). Student app: the exercise disappears from the list at the next refresh; the local copy on the PC is left alone, and opening an exercise the server no longer knows doesn't crash.
  - Done when: API tests: delete removes exercise, course links and hand-ins; another teacher's exercise gives 404. e2e: after the delete the exercise is gone from the student list. svelte-check passes.
- [x] **T29 Resizable, collapsible panels** – in the student workspace (online and exam mode) "Dateien", "Angabe" and the bottom panel (Ausgabe/Konsole, Tests, Probleme) get a drag handle to resize and a collapse button in the header; a collapsed panel becomes a thin strip that opens again on click; one keyboard shortcut per panel (keys proposed to the user before implementing, checked against Monaco's defaults). Minimum sizes so the editor never disappears. Layout resets at every start. Design in Figma first (user approves).
  - Done when: e2e tests: collapse and reopen each panel by button and by shortcut, resize by dragging; the same in exam mode.
- [x] **T30 Exercise groups** – migration: `exercise_groups (id, course_id, name, position)`, `course_exercises.group_id NULL` + `position`. Teacher routes: create, rename, delete a group (its exercises become ungrouped), move a group up/down, put an exercise into a group or take it out, move it up/down inside the group. `GET /api/exercises` returns the groups in order with their exercises; groups whose exercises are all hidden don't show. Teacher app: groups on the course's exercise page with up/down buttons. Student app: exercise list split into the groups, ungrouped last under "Weitere Übungen". Exam mode unchanged. Design in Figma first (teacher + student view, user approves).
  - Done when: API tests for every group route incl. ordering and "delete group keeps the exercises"; e2e: the student list shows groups in the teacher's order. svelte-check passes.

Order: T27 → T28 (small, needed for daily admin) → T29 → T30.

Added 2026-11-02:
- [x] **T31 Diagrams as read-only files** – `exercise.yaml` gets an optional `images:` list (`path` ending in `.svg`, files live in `files/`; optional `title`). Paths: relative, no `..`, no duplicates, not the same as a Java path; the file must exist; max 2 MB each. `files:` stays Java-only, so compile, run, tests, hand-in, autosave and restore are unchanged. Upload, the student download cache and exam mode all go through `loadExercise`, so the SVGs travel in the existing zip. Student app: images are listed below the Java files (grey picture icon, label = title or file name); clicking one opens a tab in the middle area with an image viewer instead of Monaco (Monaco stays mounted, hidden). Viewer: zoom bar "−  N %  +  |  100 %  |  Einpassen", info "<file> · nur lesen", hint "Strg + Mausrad zoomt · Ziehen/Scrollen verschiebt" always visible; opens fitted (whole image visible, never above 100 %); Ctrl+wheel zooms, scroll/drag pans. The SVG is shown as `<img>` from a data URI (no scripts run). No links from `aufgabe.md`, SVG only, no teacher-app change. Base64 images inside `aufgabe.md` keep working. Figma: Schüler-App screen 15 (approved).
  - Done when: shared tests for the `images` validation; e2e: an exercise with an image lists it, opening it shows the viewer, zoom buttons change the level, switching back to the Java tab shows the editor with its text intact; an exercise without `images:` behaves as before. svelte-check passes.

# M6 – GitHub issues #3 (tests) and #7 (ergonomics)

Decisions (2026-11-05):
- #3: `check` tests (return values, not stdout) stay the recommended way; `io` tests are only for exercises where printing is the point. New io match mode `lines`. In every match mode except `exact`, a comma or dot between two digits counts as the same (German Windows `printf("%.2f")` prints `3,14`). The JVM locale is not changed. Failed io tests get a line-by-line diff in the Tests panel (Figma first).
- #7: Ctrl+/ (comment) and word jumps (Ctrl+Arrow, Option+Arrow on macOS) failed because `monaco.ts` imports only the bare editor core without the `comment` and `wordOperations` contributions. `sout` snippet. Dark mode follows the OS, with a Hell / Dunkel / System override in the View menu that is remembered between starts; also in exam mode (Figma first). All editor aids also work in exam mode. Ctrl+Scroll zoom of the app: not now.

- [x] **T32 Editor shortcuts + `sout`** – import Monaco's `comment` and `wordOperations` contributions in `monaco.ts`; extra binding Ctrl/Cmd+Shift+7 for "toggle line comment" (that is Ctrl+/ on a German keyboard). `sout` snippet → `System.out.println($0);`.
  - Done when: e2e: Ctrl+/ comments and uncomments the current line, Ctrl+Shift+7 does the same, Ctrl+Right moves the cursor by a word; typing `sout` offers the snippet. Existing tests pass.
- [x] **T33 Tolerant io matching** – `match: lines`: every non-empty expected line must equal a whole output line, in order; other output lines (debug prints) before, between and after are ignored; whitespace normalised as in `trimmed`. `trimmed`, `contains` and `lines` treat `,` and `.` between two digits as equal; `exact` unchanged. Default stays `trimmed`. SPEC §3.4: document `lines`, the decimal rule, and the advice to prefer `check` tests.
  - Done when: unit tests for `lines` (extra lines before/between/after, wrong order fails, missing line fails, typo fails) and for the decimal rule in every mode; the zod error message lists `lines`.
- [x] **T34 Diff for failed io tests** – the Tests panel shows expected vs. actual line by line, marking missing, extra and different lines. Figma: Schüler-App screen 16 (approved). `lines`: unneeded output lines grey "ignoriert"; `contains`: no line diff, today's view plus "Dieser Text kommt in deiner Ausgabe nicht vor."; the table shows the normalised lines.
- [x] **T35 Dark mode** – dark Monaco theme, dark CSS for every screen (workspace, panels, console, dialogs, login, exercise list, exam screens), menu "Ansicht" (Electron's View menu, renamed) › "Darstellung" › Hell / Dunkel / System, remembered between starts, default System; in every mode (online, local, exam). Figma: Schüler-App screens 17–19 (approved; colours are a light → dark mapping of the existing palette).
  - Done: `prefers-color-scheme` palette (CSS custom properties in `app.css`), `jide-dark` Monaco theme, dark xterm console, white sheet behind SVG diagrams/assignment images in dark; menu Ansicht › Darstellung (Hell / Dunkel / System) in every mode, stored in `userData/settings.json`, applied via `nativeTheme.themeSource`. e2e: `theme.spec.ts`; `theme-screenshots.spec.ts` (THEME_SCREENSHOTS=<dir>) writes light/dark screenshots.
- [x] **T36 Ctrl + mouse wheel zooms the app** (issue #7, decided 2026-11-05) – Ctrl+wheel (also Cmd+wheel / trackpad pinch on macOS) zooms the whole app in the same steps as Ansicht › Vergrößern / Verkleinern; over the diagram viewer it keeps zooming only the diagram (T31). Not remembered: 100 % at every start (like the panel layout). Every mode incl. exam. No Figma needed.
  - Done when: e2e: Ctrl+wheel over the editor and over the Angabe changes the app zoom level in both directions; Ctrl+wheel over the diagram viewer changes only the diagram zoom; after a restart the zoom is 100 %.
  - Done: Ctrl/Cmd + wheel (and pinch) everywhere except over the diagram viewer zooms the window via IPC `jide:zoom-step`, in steps of 0.5 like the menu roles, limited to 76 % … 120 % (level -1.5 … +1), the same limit for Ansicht › Actual Size / Zoom In / Zoom Out (custom menu items instead of the roles, same labels and accelerators); wheel deltas are accumulated (100 px or one 3-line notch = one step); the zoom is reset to 100 % on every page load and never stored. e2e: `wheel-zoom.spec.ts`. **Superseded (2026-11-26):** app zoom removed; Ctrl/Cmd +/−/0 and Ansicht › Editor-Schrift change only the editor font (10–28 px, default 14, not remembered, all windows); Ctrl+wheel no longer zooms (except in the diagram viewer).

Order: T32 and T33 (no design needed) in parallel; T34 and T35 after the Figma screens are approved; T36 last.

# M7 – GitHub issues #3 (follow-up), #8 (local exercises), #9 (newest first), #10 (difficulty)

Decisions (2026-11-19):
- #3: 0.7.3 already covers printf (comma = dot, `\r\n`). Left: `check` tests with `call` + `expected` compare plain text, so a method returning `String.format("%.2f", x)` (`3,14` on German Windows) fails. When an io test's program reads more input than the test gives (`NoSuchElementException` from `Scanner`), the Tests panel adds the hint "Dein Programm wollte mehr Eingaben lesen, als der Test liefert. Läuft deine Schleife zu oft?". After the release: ask the commenter to retest, then close #3.
- #9: "newest" = when the teacher unlocked the exercise for the course. Exercises unlocked before this change have no time and go last. Newest first everywhere: groups (by their newest visible exercise) and the exercises inside them; open exercises still come before handed-in ones inside each block. The ▲▼ arrows for groups and exercises are removed from the teacher app; the teacher's course exercise page stays sorted by title. Hiding and unlocking again keeps the first unlock time.
- #10: optional `difficulty` in `exercise.yaml` with three levels `newbie`, `advanced`, `pro`; shown on the student's exercise card with a colour; hidden in exam mode. Figma first.
- #8: a "Scratch" section for work without a server, also reachable from the code screen before login. A blank program (more classes can be added), optionally with an `aufgabe.md` picked from disk; rename and delete. Teacher-format exercises (folder or zip) can be imported; they also land in "Scratch", with Testen if they have tests. No Abgeben for anything in Scratch. Not in exam mode. The picked `aufgabe.md` is copied into the item. Importing the same exercise again adds a second copy. `Main.java` is always the file that runs; only added classes can be deleted. Figma first.

- [x] **T37 #3 follow-ups** – `check` tests with `call` + `expected`: compare with the comma/dot rule of `trimmed` (`normaliseDecimal` on both trimmed sides). io tests: if stderr's first exception is `java.util.NoSuchElementException` thrown from `java.util.Scanner`, the error result carries the hint above (shown below the message in the Tests panel, light and dark).
  - Done when: unit tests for both; e2e or component test shows the hint for a loop that reads one line too many (e.g. the passwort exercise with `versuche <= 5`).
- [x] **T38 #9 Newest first** – migration 0007: `course_exercises.unlocked_at DATETIME NULL`, set the first time an exercise is unlocked (`COALESCE`, kept when hidden and unlocked again). Student `GET /api/exercises`: exercises by `unlocked_at` desc (NULL last, then title); groups by the newest `unlocked_at` of their visible exercises (groups with only NULL last). App `sectionExercises`: open first, then the incoming order, inside every group as well as in the plain list and "Weitere Übungen". Teacher app: remove the group and exercise ▲▼ arrows and their routes; the course exercise page is sorted by title (groups by name); the `position` columns stay (no data dropped).
  - Done when: backend tests for the order (incl. NULL rows, groups), app unit tests for `sectionExercises`, teacher route tests updated; existing e2e green.
- [x] **T39 #10 Difficulty** – `exercise.yaml` `difficulty: newbie | advanced | pro` (optional, zod, German error message). Backend stores it at upload (migration: `exercises.difficulty NULL`; existing packages show none until uploaded again) and returns it in the student list; local and imported exercises read it from the yaml. Student exercise card shows the label in its colour; nothing in exam mode. SPEC §4 updated. Figma: Schüler-App 20 / 20d (approved): outlined pill with three signal bars next to the title; Newbie green, Advanced orange, Pro violet.
  - Done when: parser tests (valid, invalid, missing), backend upload/list test, e2e: card shows the label online/local, not in exam mode.
- [x] **T40 #8 Scratch: storage + source** – Scratch items live in `userData/scratch/<id>/` in the normal exercise format (generated `exercise.yaml`, `files/Main.java` with an empty `main`, optional `aufgabe.md`); ids are prefixed so they can never clash with server ids. A composite source lists the main source plus Scratch, and routes find / prepare / hand-in by id; Scratch has no `handIn`. Create, rename, delete, add a class (valid Java class name, `<Name>.java` with an empty class; only added classes can be deleted, `Main.java` always runs), pick an `aufgabe.md` from disk (copied into the item). Available in online mode (also before login) and local dev mode, not in exam mode.
  - Done when: unit tests for create / rename / delete / add class / pick md / id routing; nothing in Scratch is ever sent to the backend.
- [x] **T41 #8 Scratch: UI** – "Scratch" section in the exercise list, entry from the code screen before login (list shows only Scratch then), "Neues Programm" dialog (name), rename / delete (with confirmation), "Neue Klasse" in the file tree of Scratch items, "Angabe wählen …" (file dialog, `.md`). Abgeben hidden for Scratch items; Testen only when the item has tests. Figma: Schüler-App 20–24 and 20d–24d (approved): section at the bottom, ⋯ menu (Umbenennen …, Löschen …), `{ }` icon, "Ohne Code: Scratch öffnen" on the code screen, empty Angabe with "Angabe wählen …", "Ändern …" link in the Angabe header once an Angabe exists.
  - Notes from T40: Scratch items always have an `aufgabe.md` (empty = no assignment → no Angabe panel content, as designed in Figma). Before login the list must come from a Scratch-only IPC (the combined list calls the backend, and a 401 there sends the app back to the code screen).
  - Done when: e2e: create a program before login, add a class, run it, rename, delete; after login the section shows below/above the server exercises as approved.
- [x] **T42 #8 Import a teacher-format exercise** – "Aufgabe importieren …" (button in the Scratch heading, see Figma 20) opens a small menu with "Ordner wählen …" and "ZIP-Datei wählen …" (decided 2026-11-19: on Windows one native dialog can't pick both); pick a folder or `.zip`, validated with the same parser as the upload (German errors shown), copied into Scratch (importing the same exercise again adds a second copy); Testen works with its `tests.yaml`, images (T31) work, no Abgeben.
  - The classes that came with the imported exercise can't be deleted (only classes the student added); T40's `deleteClass` today refuses only the main file. Teacher upload refuses ids starting with `scratch-` (reserved for Scratch).
  - Done when: unit tests (valid folder, valid zip, broken package); e2e: import `examples/summe`, Testen runs.
- [x] **T44 Bug report in the Abgeben confirmation (issue #6)** – #6: the confirmation sometimes appears although the Tests panel shows all tests passed. `planHandIn` asks when there is no last run, the last run failed, or the editable files differ from the snapshot taken when the run started; the panel keeps showing the last run even after the code changed, and Testen silently does nothing while a program runs. A bug button (top right of the dialog, tooltip "Fehlerbericht für deine Lehrkraft") opens a "Fehlerbericht" dialog with a read-only monospace report and "Schließen" / "Als Datei speichern …" (save dialog, `.txt`) / "Kopieren". Not in exam mode. The report: time (local + UTC), app version, OS, mode, exercise id + package version, number of tests, Testen allowed, test/run state, last run (time, passed/total), per editable file length + short hash at the last run and now, the first differing line (both versions), the hand-in decision and why, and the last ~20 events (Testen pressed / ignored and why / finished, Ausführen, Abgeben) kept in memory. No codes or tokens in the report. Also: the Tests panel shows an amber chip "Code geändert – bitte neu testen" when the editable files differ from the last run's snapshot; the disabled Testen button explains itself while a program runs (tooltip "Dein Programm läuft noch. Beende es mit Stopp, dann kannst du testen."). Figma: Schüler-App 25, 26, 27 (approved 2026-11-19).
  - Done when: unit tests for the report text (changed / unchanged / never tested / failed run) and the event log; e2e: dialog → bug button → report contains the exercise id and "Kopieren" puts it on the clipboard.
- [x] **T43 Release** – version bump in `app/package.json` (+ lock), backend deploy (migrations 0007/0008) before the app release; comment on #3, #8, #9, #10 after release (needs the user's OK).

Order: T37 and T38 (no design) in parallel; Figma for T39 + T41 next; then T39, T40 → T41 → T42; T43 last.

# M8 – GitHub issue #5 (grading as feedback via grader's Gradeflow), copy to Scratch

Decisions (2026-11-20):
- Students hand in as often as they like; a hand-in is locked only once it is graded (no unlocking in this release). Students without a hand-in are skipped.
- Grader (repo `grdr`) grades the **latest hand-in of every student** for one J;DE exercise picked from a searchable dropdown; the grader column (Leistung, symbols) is picked per run. Scale: `+ +~ ~ −~ −` (grader `PLUS`, `PLUS_WELLE`, `WELLE`, `MINUS_WELLE`, `MINUS`).
- A new Gradeflow skill for J;DE writes **line comments** in the code plus one overall comment, addressing the student with "du". Grader's pseudonymisation and name scrubbing stay. The review shows the code with the line comments, all editable / deletable, and the overall comment. Saving writes the symbol into the grader column (overall comment as note, as in the Moodle flow) **and** sends symbol + comments to J;DE. A second run replaces grade and comments. If a student handed in again after grader loaded the hand-ins, J;DE rejects that grade and grader marks the row ("neue Abgabe seit dem Laden").
- The student sees the grade as soon as it is saved: chip on the card; opening a graded exercise shows the graded hand-in read-only (no Ausführen / Testen / Abgeben) with the line comments in the code and the overall comment above it. The teacher web app shows no grades.
- Grader authenticates with an API key the teacher creates in the teacher web app (one key per teacher, all their courses; shown once; revocable). Grader stores J;DE URL + key in its settings and the course ↔ course and student ↔ student links once (suggested by name, confirmed by the teacher).
- "In Scratch kopieren" (practice before an exam): the student chooses each time "Neu beginnen" (starter code) or "Mit meinem Code" (current code; for a graded exercise the graded hand-in). The copy carries `aufgabe.md`, tests, images, harness and difficulty, like an import (T42); its original classes can't be deleted.
- Grades stored on the server are OK (students only see their own).
- API contract: SPEC §5 "Grading API".

- [x] **T45 API keys** – migration `api_keys` (hashed, prefix shown, `last_used_at`, `revoked_at`); middleware `apiKeyAuth` for `/api/v1/*`; teacher web page "API-Schlüssel": create (name), shown once with copy button, list (name, prefix, created, last used), revoke with confirmation. Figma: Lehrer-Web T08 first.
- [x] **T46 Grading API: read** – `GET /api/v1/courses`, `/api/v1/courses/:id/exercises`, `/api/v1/courses/:id/exercises/:exerciseId/handins`, `/api/v1/exercises/:exerciseId/package` as in SPEC; only the key owner's courses; archived courses/students left out.
- [x] **T47 Grades** – migration `grades` + `grade_comments`; `PUT /api/v1/handins/:handinId/grade` (replace; 409 `NEWER_HANDIN`); student list gains `grade`; `GET /api/exercises/:id/grade`; hand-in on a graded exercise → 409 `GRADED`.
- [x] **T48 Student app: graded view** – grade chip on the card (online list, offline cache too); a graded exercise opens read-only with the graded files, line comments in Monaco and the overall comment above the code; no Ausführen / Testen / Abgeben. Figma: Schüler-App 28 (card), 29 (graded workspace), light + dark, first.
- [x] **T49 In Scratch kopieren** – button for server exercises, dialog "Neu beginnen" / "Mit meinem Code"; copy into Scratch reusing T42's import (`imported.json` locks the original classes). Figma: Schüler-App 30 first.
- [x] **G1 grader: J;DE connection** (repo `grdr`) – settings J;DE URL + API key (test button); stored links course ↔ course and student ↔ student, suggested by name, editable.
- [x] **G2 grader: Gradeflow source J;DE** (repo `grdr`) – source choice Moodle / J;DE; searchable dropdown of the linked course's J;DE exercises; grader column picked per run; hand-ins + exercise package fetched into the workspace (same pseudonyms, name scrubbing, file rules).
- [x] **G3 grader: line-comment skill, review and send** (repo `grdr`) – skill `java-jide` (or per level, see open point) with an output schema for symbol + overall comment + line comments (file, line, text), "du"; review with code + editable line comments; save = grader column + note + `PUT` to J;DE; rows rejected with `NEWER_HANDIN` marked.
- [ ] **T50 Release** – backend deploy (new migrations) before the app release; grader release; comment on #5 (needs the user's OK).

Order: SPEC contract first; Figma (T08, 28–30) for approval; then two agents in parallel: jide T45 → T46 → T47 → T48, T49 and grader G1 → G2 → G3 against the contract; end-to-end check against a local backend; T50.

## M9 – Overview: grades for the teacher, hiding exercises (2026-11-20)

Decisions (user, 2026-11-20):
- Teacher sees grades in the Abgaben matrix (symbol + 🔒 per cell, count per column header), on the hand-in detail page (grade card with symbol, date, overall comment, "gesperrt"; line comments in the code; 🔒 in the history) and on the Aufgaben page ("Abgaben · 🔒" count). View only, no undo of a grade in the web (re-grade in grader).
- Teacher matrix hiding: switch "Beurteilte ausblenden", **on by default**; a column counts as graded as soon as **any** hand-in of it is graded. Plus manual "ausblenden" per column. Bar above the table lists hidden exercises (reason "beurteilt" / "von Hand") with "Einblenden" each and "Alle einblenden"; "Einblenden" of an auto-hidden one sticks. Stored **on the server** per teacher and course. Applies to the matrix and the ZIP download picker only (Aufgaben page stays complete).
- Student app hiding: ⋯ → "Ausblenden" by hand, only for handed-in, graded or past-deadline exercises (open ones: item disabled, "Erst nach der Abgabe oder nach der Frist möglich"). Graded exercises move to "Ausgeblendet" automatically 7 days after grading. "Wieder anzeigen" sticks (overrides the automatic rule until hidden again). Collapsed dashed bar "Ausgeblendet · N Aufgaben · Anzeigen ▾" between the course exercises and Scratch; expanded = one flat list (group name in the subtitle), newest first. Stored **only on this laptop** (no backend change). Not in exam mode, not for Scratch items.
- Many hidden (≈20): teacher bar stays one line – the 3 newest hidden as chips, then "+N weitere" opening a popover (search, newest first, scrollable rows with reason + "Einblenden"). Student "Ausgeblendet" section uses compact one-line rows (number, title, group · date, chip, "Wieder anzeigen", "Ansehen"/"Öffnen").
- Figma: Schüler-App 31 (68:56), 32 (70:59); Lehrer-Web T02b (70:296), T02c (73:62), T02d (75:63), T03b (71:62), T07b (72:62). Dark variants 31d/32d after approval.

- [x] **T51 Backend: grades for the teacher** – matrix cells carry `grade {symbol, gradedAt} | null`; hand-in detail carries grade + comment + line comments and `graded` per history entry; course exercise list carries `gradedCount`.
- [x] **T52 Backend: hidden matrix columns** – migration (teacher, course, exercise, mode `hidden`/`shown`) + setting "Beurteilte ausblenden" per teacher and course (default on); GET/PUT endpoints; matrix + ZIP picker use them.
- [x] **T53 Teacher web** – T02b/T02c matrix (chip, header count, switch, bar, ausblenden/einblenden), T03b detail, T07b count.
- [x] **T54 Student app: hiding** – local store in userData (per student code/course), ⋯ Ausblenden (disabled with reason when open), 7-day auto rule for graded, "Wieder anzeigen" override, Ausgeblendet section (31/32, light + dark); unit + e2e.

## M10 – Panels in their own windows (#11, 2026-11-20)

Decisions (user, 2026-11-20):
- Five panels can be detached: Code (editor + file tabs only; the Dateien list stays in the main window), Angabe, Konsole, Probleme, Tests.
- Button ⧉ (icon "open in new window") in the panel header: editor tab bar (Code), Angabe header, bottom panel header (detaches the active tab of Konsole / Probleme / Tests). Tooltip "<Panel> in eigenem Fenster öffnen".
- Main window: the detached panel disappears, the others take its space; the header shows a chip per detached panel ("Angabe ↗") – click brings that window to the front. Tooltip "<Panel> ist in einem eigenen Fenster – Klick holt es nach vorne. Schließen holt es zurück."
- Detached window: title "J;DE – <Panel> – <Aufgabe>", button "↙ Zurück ins Hauptfenster"; closing the window docks it back too. Only the Code window has a toolbar (Ausführen, Stopp, Testen; Abgeben stays in the main window). Shortcuts work in every J;DE window.
- Leaving the exercise (back to the list or opening another one) closes all its windows (docked again). Nothing is remembered across restarts. Not in exam mode. Dark mode follows the main window.
- Figma: Schüler-App 33 (79:68), 34 (79:218), 35 (81:68), 36 (82:68), 36b (82:116); dark 33d (83:68), 34d (83:200), 35d (83:295), 36d (83:389), 36bd (83:428). Approved 2026-11-20.
- Approved extras: "↙ Zurück ins Hauptfenster" button in every detached window; a click in the Dateien list while Code is detached opens the file in the Code window and brings it to the front; a new window opens on a second display if one is connected, else next to the main window, and reopens where it was within the session.

- Follow-up decisions (user, 2026-11-20): shortcuts F5 = Ausführen, Shift+F5 = Testen in every J;DE window (same enabled state as the buttons); graded view: only Angabe can be detached (no Code window); everything detached → the middle of the main window stays empty (no placeholder); a detached Konsole comes to the front when a program starts; cursor position / undo history of the Code window are not carried back on dock (code is).

- [x] **T55 Detachable panels** – main process: one BrowserWindow per detached panel (same preload, same security settings), lifecycle bound to the open exercise; shared exercise state across windows (editor contents/save status, run state + console stream + stdin, problems, test results) via the main process; renderer: panel-only view per window, ⧉ buttons, header chips, dock-back; shortcuts in every window; hidden in exam mode; unit + e2e (detach/dock each panel, close = dock, leaving the exercise closes all, run from the Code window shows output in a detached Konsole, exam mode has no buttons); screenshots light/dark.

## M11 – Practice exercises from the course page (2026-11-20)

Decisions (user, 2026-11-20):
- Course page modules get "Übe in J;DE" buttons for self-study exercises: tests yes, no hand-in, no deadline, no grading.
- Link `jide://practice?src=<zip URL>`; J;DE (started if not running, single instance) downloads the zip and imports it into Scratch with the existing import (T42 format: `exercise.yaml`, `tests.yaml`, files). No backend change, no login, works without a J;DE account.
- The teacher does not need to know who practised: nothing is tracked or sent.
- Practice exercises live in the course repo (built into its static site), not in the J;DE backend.
- Only zips from `https://die-spengergasse.github.io/` are accepted (one constant, easy to change); anything else → German error, nothing downloaded.
- Allowed: any course site of the org: `/<repo>/practice/<file>.zip` or `/practice/<file>.zip` (user, 2026-11-21).
- Same link again → open the existing Scratch copy (the copy remembers its source URL); no duplicate.
- Updates: an existing copy stays as it is; to get the new version the student deletes the copy and clicks again.
- Exam mode ignores links (short German notice).
- No code-paste fallback in J;DE; the course page button shows a hint "J;DE noch nicht installiert? → Download" (GitHub Releases).
- Button: existing course-page button style + small J;DE icon. No Figma.
- Students use their own PCs (macOS/Windows); no school-PC registration issues.

- [x] **T56 `jide://` protocol + single instance** – electron-builder `protocols` (scheme `jide`) for macOS + Windows; `app.setAsDefaultProtocolClient` (dev: with `process.execPath` + script path); `requestSingleInstanceLock`, a second start quits and forwards its argv; receive links via `open-url` (macOS, also before `ready`) and `second-instance` / start argv (Windows); bring the main window to the front. Parse `jide://practice?src=…` strictly; unknown actions → German error. Unit tests for parsing and origin check; e2e: launching with a link argv triggers the handler.
- [x] **T57 Practice import** – handler: exam mode → notice, nothing else; origin check (https, host + path prefix of the allowed origin, no redirects to other hosts); download with size limit + timeout, German errors (offline, 404, not a zip, invalid exercise.yaml); existing Scratch copy with the same source URL → open it; else import via `ScratchStore.importExercise` (zip from a buffer), store `source` in the import info, open the new exercise. If an exercise is open with unsaved changes, it is saved first as when switching exercises. Unit + e2e against a local HTTP fixture (import, second click opens the same copy, wrong origin, offline, exam mode). Update SPEC.
- [ ] **T58 Release** – version bump, user releases; check the link on macOS + Windows with the installed app.

Course repo (`/Users/mf/git/SPG/_teaching/_2627/_course/1bhif`):
- [x] **C1 Practice packages** – practice exercise folders in the repo (e.g. `practice/<slug>/` with `exercise.yaml`, `tests.yaml`, files); build step zips them into `static/practice/<slug>.zip` (prebuild script, deterministic, fails the build on an invalid exercise.yaml if the shared validator is usable, else on missing files).
- [x] **C2 `UebenButton` component** – `<UebenButton slug="…" title="…">` usable in module content (mdsvex); renders the `jide://practice?src=<absolute zip URL>` link in the existing button style with a small J;DE icon plus the hint "J;DE noch nicht installiert? → Download"; unit/e2e (link href correct, zip reachable in the build).
- [x] **C3 First practice exercise** – one real exercise on one module page as an end-to-end check with T56/T57.
- [x] **C4 All practice exercises** – 21 exercises (datentypen → do-while) on branch `practice-buttons` of the course repo, one `:::ueben` button each; reference solutions pass, starters fail (2026-11-21).

## M12 – Practice hosts per course + teacher manual (2026-11-22)

Decisions (user, 2026-11-22):
- The teacher sets the allowed practice-zip hosts per course in the teacher web. The built-in `PRACTICE_ORIGIN` constant goes away; there is no default host.
- Practice links need a signed-in student (online mode). Not signed in → German notice, nothing downloaded (replaces the M11 "login screen → Scratch-only view").
- The teacher enters host names only (e.g. `die-spengergasse.github.io`); any `https` `.zip` on such a host is allowed (exact host match, no subdomains, no `/practice/` path rule). Several hosts per course.
- Teacher web: a fourth course tab "Einstellungen" with the section "Übungs-Links" (list, add, remove). Existing styles, no Figma.
- Manual: German, for teachers (using J;DE + one chapter on hosting it yourself), published with VitePress on GitHub Pages.
- Rollout: deploy the backend and enter the host of the 1BHIF course before releasing the new app, otherwise live practice links stop working.

- [x] **T59 Backend: practice hosts** – migration `course_practice_hosts` (course_id FK cascade, host; primary key both); teacher `GET`/`PUT /api/courses/:id/practice-hosts` (`{ hosts: string[] }`, PUT replaces the list); student `GET /api/student/practice-hosts` (hosts of the student's course). Validation: trimmed, lower-cased DNS host name with at least one dot, labels `[a-z0-9-]` 1–63 chars not starting/ending with `-`, ≤ 253 chars, no IP literals, ≤ 20 hosts, duplicates removed; German errors. Shared API types. Tests.
- [x] **T60 Teacher web: tab "Einstellungen"** – route `kurse/[id]/einstellungen`, section "Übungs-Links": short explanation, host list with "Entfernen", input + "Hinzufügen" (a pasted URL is reduced to its host name), saved right away via PUT; errors shown inline. Tests.
- [x] **T61 App: course hosts** – remove `PRACTICE_ORIGIN`; check `https`, host in the course list (case-insensitive, exact), default port, no credentials, path ends in `.zip`. Order: exam mode → notice; parse; not signed in → notice; existing Scratch copy with this source → open (no network); fetch the course hosts (offline / session expired → the usual messages); check `src` and every redirect target. Test-only override keeps http + port possible for the e2e fixture server. Unit + e2e. Update SPEC §3.6a.
- [x] **T62 Manual (VitePress, GitHub Pages)** – `manual/` workspace, German, chapters: Überblick, Kurs anlegen, Schüler:innen + Codezettel, Aufgaben (Format, Upload, Freischalten, Gruppen, Abgabefrist), Abgaben + Bewertung, Übungs-Links (course page buttons, hosts), Prüfungsmodus, Die App für Schüler:innen, Selbst hosten (links to `docs/deployment.md`). Screenshots of the teacher web. GitHub Actions workflow deploys on push to main. Link from README.
- [ ] **T63 Release** – backend deploy + host entered for 1BHIF, then version bump, user releases.

## M13 – Linux (AppImage) (planned 2026-11-22, decisions complete)

Decisions (user, 2026-11-22):
- Linux build as AppImage (auto-update via electron-updater keeps working). No .deb.
- macOS stays out of the release and the manual.

- x64 only.
- Sandbox on Ubuntu 24.04+ (AppArmor blocks unprivileged user namespaces): keep the sandbox, document a one-time setup step (AppArmor profile, needs admin rights). No `--no-sandbox`.
- Update 2026-11-22 (user): electron-builder's AppRun (both AppImage variants) silently adds `--no-sandbox` when `unshare -Ur true` fails. Keep that fallback (the app always starts); J;DE shows an in-app notice when it runs without sandbox, pointing to the manual's AppArmor step; the manual calls the step recommended. Embedded .desktop without `--no-sandbox` (`linux.executableArgs: []`).
- FUSE: keep the legacy FUSE2 AppImage (stable); the static runtime (`toolsets.appimage` 1.0.x) is beta in electron-builder 26.18 — revisit later.
- Supported in the manual: Debian 12 and 13, Ubuntu 22.04 and 24.04. FUSE 2 package hint (`libfuse2` on Ubuntu 22.04, `libfuse2t64` on Ubuntu 24.04; Debian 12 `libfuse2`, Debian 13 `libfuse2t64`).
- Consequence of the AppArmor profile: it matches a fixed path. The manual tells students to save the file as `~/Applications/JDE.AppImage` (fixed name without version); electron-updater then replaces the file in place on update, so the profile and the `jide://` desktop entry keep working.

Facts (checked 2026-11-22): app code is already platform-neutral (java/javac names, menu, `index.ts` quits on non-darwin); `build-runtime.mjs` jlinks the JDK for the platform it runs on; `ci.yml` e2e matrix is macOS + Windows; `release.yml` builds Windows only; `describeOs` (bug report) knows Windows/macOS.

- [x] **T64 Linux build** – `linux` section in `app/electron-builder.yml`: AppImage, `artifactName: JDE-${version}.AppImage`, icon, category Education; publish stays GitHub (electron-builder writes `latest-linux.yml`). `describeOs` for Linux (distro from `/etc/os-release` if readable). Local check: `electron-builder --linux` in a Linux container or CI.
- [x] **T65 `jide://` on Linux** – AppImage does not install a desktop entry. On every start in normal mode (not tests, smoke, exam): if `process.env.APPIMAGE` is set, write `~/.local/share/applications/jde-jide.desktop` (`Exec="<APPIMAGE path>" %u`, `MimeType=x-scheme-handler/jide;`, icon copied to `~/.local/share/icons/…`) when missing or the path changed (an auto-update replaces the file), then `xdg-mime default jde-jide.desktop x-scheme-handler/jide` (errors only logged). Unit tests for the desktop file text and the "needs update" check; no system changes in tests.
- [x] **T66 CI + release** – `ci.yml`: add `ubuntu-latest` to the e2e matrix (xvfb-run, jlink runtime check). `release.yml`: Linux job on `ubuntu-latest` (JDK 25, java-helper, jlink runtime, `electron-builder --linux --publish never`), upload `JDE-*.AppImage` + `latest-linux.yml` to the release next to the Windows files. Smoke start of the AppImage in CI (`--appimage-extract-and-run` + xvfb) like the Windows installer smoke test.
- [x] **T67 Manual + docs** – manual `app.md`: Linux section (Debian 12/13, Ubuntu 22.04/24.04, x64): download, save as `~/Applications/JDE.AppImage`, `chmod +x`, FUSE 2 package, on Ubuntu 24.04 the one-time AppArmor profile (`/etc/apparmor.d/jde` with `userns,` for that path, `sudo apparmor_parser -r …`; exact text verified on a 24.04 machine/VM), first start registers `jide://`; README + docs/release.md mention the Linux artifact.
- [ ] **T68 Manual test + release** – user (or a teacher with Linux) on a real desktop: install, start, sign in, run + test an exercise, click a practice link in the browser, receive an auto-update (needs two releases).

## M14 – Exercise categories, wording, README (2026-11-22)

Decisions (user, 2026-11-22):
- `difficulty` is replaced by the category `kind: pflicht | uebung | bonus` in `exercise.yaml` (optional). Meaning: Pflicht = needed for the grade, Bonus = counts as Mitarbeit, Übung = voluntary (external zips).
- Course exercise without `kind` → Pflicht (pill shown). Practice-link imports (`jide://practice`) always show Übung, whatever the yaml says. Other Scratch exercises (import, "In Scratch kopieren") show their yaml kind (default Pflicht); own programs show no pill. Nothing in exam mode (as before).
- `difficulty` is rejected only where a package enters the system strictly: teacher upload (backend) and "Aufgabe importieren …" in Scratch (German error naming `kind`). Everywhere else (already-uploaded packages downloaded by the app, cached exercises, practice-link zips — the 21 course-repo zips still carry `difficulty`) it is silently ignored, so nothing live breaks.
- Pill: same outlined pill, text only (no signal bars): Pflicht, Übung, Bonus; existing colour tokens reused/renamed. No Figma.
- Wording: J;DE is an IDE for Java beginners, preferably 1st-year Informatik classes at HTLs — not "one class, one school year".
- README: German, all important information for interested teachers, link to the manual (https://mfreimueller.github.io/jide/), no links to SPEC/TASKS.

- [x] **T69 Categories** – shared validator (`kind`, strict vs. lenient for `difficulty`), backend migration (drop `exercises.difficulty`, add `exercises.kind` NULL; NULL = Pflicht, so already-uploaded packages show Pflicht until uploaded again) + API field `kind`, app (pill, practice links → uebung, types), teacher web if it shows difficulty, examples/, tests, SPEC §4, manual (aufgaben.md, app.md).
- [x] **T70 Wording + README** – remove "one class / one school year" framing in README, SPEC §1, manual, package descriptions; new German README.

## M15 – Class diagram and object bench (BlueJ-style, object-first) (2026-12-02)

Decisions (user, 2026-12-02):
- Optional, switched on **per exercise**: `objectBench: true` in `exercise.yaml`. With it, `mainFile` becomes optional. Without a `mainFile` there is no Ausführen button (F5 does nothing).
- Class diagram: a new editor tab "▦ Klassen" in front of the file tabs. Class boxes show the name only. Arrows follow BlueJ: dashed with an open head = "benutzt", solid with a hollow triangle = "erbt von" (also "implementiert"). A class changed since the last successful compile has a dashed border and says "nicht übersetzt". Legend at the bottom right. Students can drag boxes; positions are stored **locally only** (userData, per exercise), never in the hand-in.
- Right-click on a class: "Objekt erzeugen" (constructors), "Statische Methoden", "Im Editor öffnen". Right-click on an object: "Methoden von <Klasse>", "Geerbt von Object ›" (folded away), Inspizieren, Entfernen. Menus list **non-private** constructors and methods (public, protected, package-private), as BlueJ does.
- Object bench: a strip "OBJEKTE" between the diagram and the bottom panel, visible only while the Klassen tab is open. Red object chips "name : Klasse".
- Arguments: literals (int/long/double with comma or dot, boolean, char, String in quotes, null) plus names of objects on the bench. No Java expressions (a JShell code pad may come later). Constructor dialog: object name (default `konto1`, `konto2` …) + one typed field per parameter, errors inline (e.g. 'Text muss in Anführungszeichen stehen, z. B. "Ben".').
- Every bench action is echoed in the Konsole: `▶ konto1.getStand()   → 150.0`. Return values are printed as Java prints them (`150.0`). Exceptions appear in red with exception, message and the student's file and line. A returned object opens a popup: "Inspizieren" / "Auf Objektbank legen".
- Inspector: fields and static fields (type, name, value). Objects in fields appear as chips that open a nested inspector; null as plain text.
- Lifecycle: objects live in a separate bench JVM (student code never runs inside java-helper). Stopp ends it and clears the bench. A recompile after a change clears it. **Ausführen clears the bench** (one program uses the Konsole at a time). **Testen keeps the bench** (tests run in their own JVM). Leaving the exercise ends it.
- Code changes (user, 2026-12-02): as soon as the live compile succeeds after an edit, the bench is cleared and the Konsole notes "Code geändert – Objektbank geleert." While a program started with Ausführen runs, bench actions are disabled with a tooltip (like Testen).
- T76 review (user, 2026-12-02): bench result on the same Konsole line when the call printed nothing; the detached Code window shows the diagram but no bench (class-menu entries disabled: "Die Objektbank gibt es nur im Hauptfenster, nicht im eigenen Code-Fenster."); tooltips "Während ein Programm läuft, kann die Objektbank nicht verwendet werden." / "Die Objektbank arbeitet noch. Warte kurz, bis der Aufruf fertig ist." and the argument error texts accepted. Konsole: Stopp "■ Objektbank beendet.", exit/crash "■ Programm beendet (System.exit?) – Objektbank geleert.".
- Allowed in **exam mode**. In the **graded read-only view**, neither the diagram nor the bench is shown.
- Tests without `mainFile` (user, 2026-12-02): `check` tests run from a separate generated class (e.g. `JideChecks.java` with `static main`), compiled with the student's files and treated as harness. Check expressions are written qualified, e.g. `new Konto("A", 100).getStand()`. Exercises with `mainFile` keep today's append-to-main behaviour. `io` tests without `mainFile` are rejected at teacher upload / Scratch import ("io-Tests brauchen eine mainFile."). A `harness` is allowed only together with `mainFile`.
- Figma (Schüler-App, approved 2026-12-02): 37 (87:91), 38 (88:83), 39 (89:102), 40 (89:284); dark 37d (92:124), 38d (92:287), 39d (92:455), 40d (92:632); components "M15 Bausteine" (87:72).

- [x] **T71 Exercise flag** – shared validator: optional `objectBench: boolean`; `mainFile` optional only when `objectBench: true` (else still required, German error); types, backend upload, Scratch import, app (`OpenedExercise.mainFile` optional, Ausführen hidden + F5 off without main), example exercise `examples/bankkonto` (Bank, Konto, Girokonto, Sparkonto, no main, check tests), SPEC §4, manual aufgaben.md, student AI skill `skills/jide-uebung` (full support for objectBench exercises: when to use it, qualified check expressions, io/harness need mainFile, complete short example checked against the validator). Tests.
- [x] **T72 java-helper `outline`** – new op: parse (and attribute if possible) the project files and return per class: name, kind (class/abstract/interface/enum/record), extends, implements, "uses" links (field, parameter, return and local types, `new X()` of other project classes), non-private constructors and methods with parameter names and types, static flag, file + line. Works on code with errors (returns what parses; the app keeps the last result). Java unit tests.
- [x] **T73 Klassen tab + diagram** – renderer: "▦ Klassen" tab (only with `objectBench`), SVG diagram from `outline` (updated on live compile), automatic layered layout (superclasses above), drag + local positions, "nicht übersetzt" state, legend, class context menu (constructors, static methods, Im Editor öffnen), double-click opens the file. Light + dark (37/37d). Not shown in the graded view. Unit + e2e.
- [x] **T74 Bench agent (Java)** – small agent started as `java -cp <runDir>:<agent.jar> …`; control channel on a 127.0.0.1 socket with a random token (argument); stdin/stdout/stderr stay with student code. Ops: `new`, `call` (instance + static), `inspect`, `statics`, `release`. Argument parsing per the decisions (comma = dot), overload resolution by parameter types, bench names → objects. Calls run on a worker thread. Results: primitives/String/null as values (Java `toString` style), other objects as handles. Exceptions with mapped student lines. `System.exit` from student code ends the agent → app reports it and clears the bench. Java unit tests.
- [x] **T75 Main process: bench lifecycle** – protocol in bench-agent/README.md (T74); stdout/stderr and the socket are separate pipes: drain the program output before writing the `→ result` line; note: T71 hides Ausführen AND Stopp without a main file (`Toolbar canRun`); bring Stopp back for objectBench exercises (it ends the bench) – compile into a fresh dir (as in `run.ts`) and start the bench JVM on the first bench action; one Konsole user at a time (Ausführen ends the bench, Testen does not); Stopp / recompile after a change / leaving the exercise / quitting the app end it and remove the dir; Konsole echo lines `▶ call → result`, stdin goes to the bench JVM; IPC + shared types; works with a detached Konsole (M10) and in exam mode. Unit + e2e.
- [x] **T76 Bench UI** – OBJEKTE strip + chips, object context menu (non-private methods, Geerbt von Object ›, Inspizieren, Entfernen), constructor/method dialog with inline validation, inspector (fields, static fields, nested objects), return-object popup with "Auf Objektbank legen", exception display; light + dark (37–40, 37d–40d). Unit + e2e (create, call, inspect, exception, Stopp clears, Ausführen clears, Testen keeps).
- [ ] **T77 Docs + release** – SPEC (bench, agent protocol), manual (aufgaben.md `objectBench`; app.md Klassen tab + Objektbank), README feature list; version bump, user releases.

## M16 – Tests panel: input, passed tests, check tests (GitHub #12, 2026-12-02)

Decisions (user, 2026-12-02):
- #14 done separately (d3db67f): students may hide any exercise, also open ones; hidden open exercises only come back via "Wieder anzeigen".
- Every test row in the Tests panel can be opened (chevron ⌄/›), also passed ones. Default: passed rows closed; failed rows as today (the first failed row with a comparison is open, the rest closed); a new run resets.
- Opened io test: the full input in an **EINGABE** box (grey label on the left, one input line per row). Failed: the line comparison below it (as today). Passed: the program's output in a single-column **DEINE AUSGABE** box (no comparison). No input (empty stdin): no EINGABE box.
- `match: contains` tests use the new view: columns **ERWARTET (KOMMT VOR)** | **DEINE AUSGABE** (whole output), no per-line tags, note "Dieser Text kommt in deiner Ausgabe nicht vor." Summary after the name: "Eingabe: … · Text kommt nicht vor". The old small scrolling layout (max 5.5em) goes.
- Check tests with `call`: **AUFRUF** box with the call; failed = value comparison ERWARTET | DEIN ERGEBNIS (as today); passed = single-column **DEIN ERGEBNIS** box with the returned value.
- Check tests with `code`: **PRÜFUNG** box with the teacher's code (read-only, as written).
- Error rows (exception, timeout, too much output, early exit): also openable; the message and hint stay visible under the name as today; opening adds the EINGABE / AUFRUF / PRÜFUNG box. Jumping to the line moves from the row click to a small "Zeile N" link in the message (the head click now opens/closes).
- Passed io rows show "Eingabe: 0 ⏎ 0 ⏎" after the name; passed check rows show no summary.
- Same in exam mode and in the Tests window (M10).
- Figma (Schüler-App, approved 2026-12-02): 41 (95:180), 42 (96:180), 43 (96:384); dark 41d (98:180), 42d (98:375), 43d (98:524). Error rows have no screen: same boxes.

- [x] **T78 Tests panel (#12)** – `TestResult` carries input (all io results), output of passed io tests, `call` / `code` of check tests, returned value of passed call tests; `TestsBody` / `TestDiff` per the decisions above; light + dark; unit + e2e.
- [x] **T79 Docs + release** (manual 7bff8d0, bump 0.18.0 c731278, v0.18.0 released 2026-12-03, #12 + #14 closed) – manual app.md (Tests panel), GitHub comment on #12 / #14, version bump, user releases.

## M17 – Files of other exercises next to the current one (GitHub #13, 2026-12-03)

Decisions (user, 2026-12-03):
- While an exercise is open, the student can open a Java file of another of their own exercises as an extra tab, to look at it and copy from it ("zum Nachschauen").
- Read-only: no edits, no autosave, no compile, no markers. Copying works. Ausführen, Testen, Abgeben and the Probleme list keep working on the open exercise only, also while a reference tab is active.
- Entry: a dashed **"+ Andere Datei öffnen…"** button at the end of the Dateien panel opens the dialog **"Datei zum Nachschauen öffnen"** (sub: "Die Datei öffnet sich als eigener Tab, nur zum Ansehen. Du kannst daraus kopieren, aber nichts ändern."). Sections **AUFGABEN** (server exercises, with the list's status chip) and **SCRATCH**; an exercise row opens/closes to show its classes; clicking a class opens it and closes the dialog. Footer hint "Hier stehen nur Aufgaben, an denen du schon gearbeitet hast." + **Abbrechen**. No search field.
- Picker lists only exercises the student has worked on: a local working copy exists (in Arbeit / abgegeben) or the exercise is graded; plus every Scratch program. Hidden exercises (#14) are listed too. The open exercise itself is not listed.
- Files per exercise: all Java files (the student's classes and the teacher's given read-only classes); no SVG images.
- Graded exercise: the graded hand-in is shown (same files as its graded view), not the local copy.
- Opened file: own Dateien section **"ZUM NACHSCHAUEN"** below the exercise's files, row = file name + second line "aus „<Aufgabe>“" + × to close. Tab "<Datei> · <Aufgabe> ×". Blue line above the code: "Nur zum Ansehen – aus „<Aufgabe>“ (<status>). Kopieren geht, ändern nicht."
- Opening a file that is already open switches to its tab. The content is read when opened (no live update).
- Leaving the exercise closes all reference tabs; nothing is remembered.
- Never in exam mode: no button, and the main process refuses the calls.
- Same in the Code window (M10): reference tabs show there too.
- Figma (Schüler-App, approved 2026-12-03): 44 (100:180), 45 (100:424); dark 44d (103:180), 45d (103:424).
- Also confirmed after T80 (2026-12-03): empty picker says "Du hast noch keine andere Aufgabe bearbeitet."; typing in a reference tab shows "Nur zum Ansehen – Kopieren geht, ändern nicht."; Scratch files have no status in the blue line; read errors reuse "Deine Dateien konnten nicht gelesen werden." (offline graded: the graded view's message); the button also shows in the read-only view of a graded exercise.

- [x] **T80 Reference files (#13)** – main: IPC `jide:list-reference-files` (worked-on exercises + Scratch with their Java files, open one excluded, refused in exam mode) and `jide:read-reference-file(exerciseId, path)` (workspace copy, or graded hand-in for graded exercises; only paths the exercise lists; size limit as save); renderer: dialog, Dateien section, read-only tabs with their own models kept out of compile/markers/save, Code window mirror; light + dark; unit + e2e (open, copy-only, close, leave exercise, exam mode without button).
- [x] **T81 Docs + release** (manual 236e5d6, 0.19.0 ac79404, v0.19.0 released 2026-12-03, #13 closed) – manual app.md, GitHub comment on #13, version bump, user releases.

## M18 – Backend hardening + pluggable teacher login (2026-12-08)

Why: other institutions (own school, Uni Wien) may run J;DE later.

Decisions (user, 2026-12-08):
- Each institution runs its own backend; no multi-tenancy. Login providers are chosen in the backend config (env `LOGIN_PROVIDERS`, default `email`).
- Teacher login only. Student codes stay exactly as they are; grader API keys stay outside the login interface.
- Generic interface, no concrete external system yet: it must allow redirect flows (OIDC/SAML style: start → external page → callback) and credential flows (LDAP style: form → check). This round implements only the current magic link as provider `email`.
- New table `teacher_identities(provider, subject, teacher_id)`, unique (provider, subject); every existing teacher gets an `email` identity (subject = normalised email) in the migration. A provider returns a verified identity; the core finds the teacher by identity (no auto-creating teachers) and creates the session.
- Teacher sessions: 30 days **sliding** (each use extends, written at most once a minute like `last_activity_at`); "log out on all devices" endpoint; expired sessions and login tokens are deleted.
- Audit log: table `audit_log` (time, actor type + id, event, IP, small JSON detail), operator-only, no UI; old rows deleted.
- No change to the teacher login page; `GET /api/teacher/auth/providers` lists the enabled providers for later.

Also decided (user, 2026-12-08):
- T85: the teacher app gets an **"Auf allen Geräten abmelden"** button (Figma first, then build). Figma approved 2026-12-08 (Lehrer-Web): T08b 105:180 (card "Angemeldete Geräte" on the API-Schlüssel page), T08c 105:311 (confirm dialog).
- T86: audit rows are kept 180 days, configurable via env `AUDIT_RETENTION_DAYS` (default 180).

- [x] **T82 Hardening basics** (merged a210068) – `clientIp()`: take the client from the right end of `X-Forwarded-For`, skipping `TRUSTED_PROXY_HOPS` (default 1, Uberspace nginx); no header → socket address; tests for spoofed headers (rate limits can no longer be bypassed). `config()`: with `NODE_ENV=production`, refuse to start if `DATABASE_URL`, `ALLOWED_ORIGINS`, `PUBLIC_TEACHER_URL` or SMTP settings are missing (no dev fallbacks). Hono `secureHeaders` on `/api/*`; global `bodyLimit` (3 MB) on JSON routes, exercise upload keeps its 10 MB. Unit + route tests.
- [x] **T83 Authorization review** (2026-12-08: no gaps – every teacher route checks `courseForTeacher` or joins `courses.teacher_id`/`exercises.teacher_id`; child ids (student, group, hand-in, API key) are filtered by the owning course/teacher; student routes are scoped to `student.courseId`; cross-teacher 404 tests already exist in courses, exercises, groups, handins, grading, api_keys, practice_hosts, matrix_visibility, remove_student, delete_exercise) – Opus reviews every teacher, student and grading route for ownership checks (course/exercise/hand-in/group/API key belong to the caller); each gap → fix (Sonnet) + a cross-teacher test (teacher B gets 404 on teacher A's resources).
- [x] **T84 Login provider interface** (merged 2026-12-08; backfill uses LOWER(TRIM(email)); `validateConfig()` runs before `app` is loaded) – `LoginProvider` (id, kind `redirect` | `credentials`, start/complete → `{ provider, subject, email?, displayName? }`), registry from `LOGIN_PROVIDERS`, migration `teacher_identities` + backfill; magic link moved behind it as `email` (existing endpoints `/auth/request-link`, `/auth/verify` keep their shape, teacher app untouched); `add_teacher` also creates the `email` identity; `GET /api/teacher/auth/providers`. Backend README: how to add a provider. All existing auth tests green + new ones (unknown identity → no session, disabled provider → 404).
- [x] **T85 Sessions** (merged 2026-12-08; checked in Chromium via Playwright: card + dialog match T08b/T08c, failed request keeps the teacher signed in with an error in the dialog, success → /login and old token 401; teacher app now refreshes the stored expiry from `/me`) – sliding 30 days; `POST /api/teacher/auth/logout-all` + button "Auf allen Geräten abmelden" in the teacher app (Figma screen approved first); hourly cleanup of expired `teacher_sessions` / `login_tokens` (in-process timer, started in `index.ts`, not in tests). Tests.
- [x] **T86 Audit log** (merged 2026-12-08; migration 0015; `lib/maintenance.ts` hourly job; rate-limit events throttled to 1/min per address) – migration `audit_log`; events: teacher link requested / login / login failed / logout / logout-all, student login failed (rate-limited) and code reset, API key created / revoked; cleanup with T85's timer, keeping `AUDIT_RETENTION_DAYS` (default 180). Tests.
- [x] **T87 Docs** – SPEC (auth section), backend README (running J;DE for another institution: env vars, `TRUSTED_PROXY_HOPS`, `LOGIN_PROVIDERS`, audit log), deploy on Uberspace with the new required env vars.

## M18 follow-up

- [x] **T88 Rate limits per IPv6 block** (merged 2026-12-08; `ipBucket()` / `rateLimitKey()` in `lib/http.ts`) – found 2026-12-08 while checking the proxy on the live server (`TRUSTED_PROXY_HOPS=1` confirmed correct; clients arrive over IPv6). A home connection usually gets a whole IPv6 /64, so a code guesser can rotate addresses and get a fresh failure budget each time. Key every per-IP limit (student code failures, `request-link`, `verify`, `rateLimit()`, the audit throttle) by the client's /64 for IPv6 addresses; IPv4 and IPv4-mapped IPv6 (`::ffff:a.b.c.d`) stay per address. The audit log keeps the full address. Unit tests for the normalisation (full, compressed, mapped, IPv4) + a route test: failures from two addresses in the same /64 share one budget.

## M19 – English + German (planned; start after the M18 release)

Decisions (user, 2026-12-08):
- Student app, teacher web and backend messages/emails in German and English.
- Language is detected from the system; a switch changes it by hand. A system language other than de/en → German.
- The manual stays German for now (not in M19).
- Claude writes the English texts and only asks the user about wording it is unsure of.
- Own milestone, no parallel feature work (touches nearly every UI file).

Also decided (user, 2026-12-08):
- Student app: switch in the native menu **Ansicht › Sprache** (System / Deutsch / English, radio like Darstellung), stored in the settings JSON next to the theme. No Figma screen (native menu). English menus: View › Appearance (Light / Dark / System), View › Language.
- Language names are always in their own language ("Deutsch", "English"); only "System" is translated.
- Teacher web: small DE | EN toggle in the sidebar footer (above "Abmelden") and on the login page, stored in localStorage; Figma screens first (page Lehrer-Web).
- Java side follows the app language: javac messages (java-helper `Locale`), catalogue.yaml gets English `doc` / `example` per entry (Claude drafts), bench-agent / object-bench messages translated.
- Backend: clients send their UI language (`Accept-Language`); backend error messages and the teacher sign-in email use it (fallback German). The JVM locale of student programs is NOT changed (M6 rule: `3,14` = `3.14` in tests stays).
- Exam mode: optional `language: "de" | "en"` in exam.json; if set it wins and the Sprache menu is hidden; otherwise system language + switch as outside exams.
- e2e tests are pinned to German (forced language), plus new specs for English and the switch. No switch to test ids.
- Strings live in a small own module (no library): typed dictionaries, `de` is the source of truth, `en` must have the same keys (typecheck enforces it), tiny `t()` with `{placeholders}`, a Svelte store for reactivity. Shared core in `shared/`.

- [x] **T89 i18n core** (merged 2026-12-08; `@jide/shared/i18n`: `pickLang`, `parseLangSetting`, `acceptLanguage`, `createT`, `Dict<typeof de>` key parity) – `shared/src/i18n`: `Lang = 'de' | 'en'`, `pickLang(candidates)` (first de/en among system/browser languages, else `de`), `createT(dict)` with `{name}` placeholders, key-parity type helper. Forced language for tests (env `JIDE_LANG` in the app, `localStorage`/query in the teacher web). Unit tests.
- [x] **T90 Student app** (T90b merged 2026-12-08: renderer + remaining main texts in `app/src/i18n/{de,en}-ui.ts`, shared `ExerciseError`/`ExamConfigError` keyed via `shared/src/i18n/messages.ts`, backend wording aligned to the glossary; bug report / event log stay German on purpose (read by the teacher). T90a merged 2026-12-08: `app/src/i18n/{de,en,index}.ts` shared by main + renderer, `main/language.ts` resolution, `app-language.ts` live switch over IPC `jide:language`, preload `window.jide.language`, renderer `lib/i18n.svelte.ts`, menu + main-process texts, exam.json `language`, `Accept-Language`, e2e pinned via `JIDE_LANG=de`, `language.spec.ts`; Electron role items follow the OS locale) – Ansicht › Sprache menu + settings, main-process texts (dialogs, menu, notices), all renderer texts, exam.json `language` (shared schema + menu hidden), language change applies without restart (menu rebuilt, renderer store). e2e pinned to `de`; new spec: English UI + switch + exam.json override.
- [x] **T91 Java side** (merged 2026-12-08; helper + bench agent take optional per-request `lang` (bench also `-Djide.lang`), English javac via `Locale.ROOT`; catalogue `doc_en`/`example_en` on all 108 entries, keywords/snippets in both languages; `sig` stays German) – java-helper compiles with the app language's `Locale`; catalogue.yaml `doc_en` / `example_en` for every entry (parser + test require both); bench-agent / object-bench messages in both languages; `verify-runtime.mjs` also checks English javac messages.
- [x] **T92 Teacher web** (merged 2026-12-08; `teacher/src/lib/i18n.svelte.ts` + `lib/i18n/{de,en}.ts`, `LangSwitch.svelte`, localStorage `jide.lang`, `?lang=` override; dates via dictionary templates, German output unchanged) – Figma: toggle in sidebar footer + login page (Figma approved 2026-12-08 on Lehrer-Web: T09 108:180 sidebar, T09b 108:311 login DE, T09c 108:334 login EN); then all texts, toggle, `Accept-Language` on every API call. Playwright check of both languages.
- [x] **T93 Backend** (merged 2026-12-08; `backend/src/i18n.ts`, `AppError(status, code, 'err.key', params)` translated per request; zod messages via its de/en locale; both clients display the server `message`) – `Accept-Language` → language per request; every user-facing error message and the sign-in email in both languages (fallback German). Student app sends `Accept-Language` too. Tests for both languages.
- [x] **T90b Remaining app texts** (merged 2026-12-08) – English glossary (same in app, teacher web, backend): Abgabe = submission, abgeben = submit, Aufgabe = exercise, Schüler:in = student, Lehrkraft = teacher, Codezettel = code slip, Beurteilung = grading, beurteilt = graded, freischalten = unlock, Übung = practice exercise; backend `en` texts saying "hand-in" are aligned to "submission". – all renderer components; `ExerciseError` / exam config messages from `shared/` (shown by the app and, via `INVALID_EXERCISE`, by the backend) get keys + both languages; client-side fallbacks (`OFFLINE_MESSAGE`, `GENERIC_FAILURE`, …). The `/auth/providers` label stays German until the login page uses it.
- [x] **T91b English signatures** (merged 2026-12-08; 47 entries got `sig_en`, parser checks types/name/return, completion uses it in English; `e2e/helpers.ts` openExercise now also finds the English button labels) – optional `sig_en` per catalogue entry with English parameter names; the parser checks it has the same name, parameter types and return type as `sig` (only parameter names differ); completion shows `sig_en` in English, falling back to `sig`. Claude drafts all entries.
- [x] **T94 Docs + release** (v0.20.0 released 2026-12-08; all assets attached) – SPEC (language section), READMEs (manual untouched, not in M19); release. Docs done 2026-12-08 (SPEC §3.8, README, backend/README, docs/exam-mode.md); release pending.

## M20 – Abgaben in three levels (planned 2026-12-10)

Decisions (user, 2026-12-10):
- The crowded matrix is replaced by three levels: **Abgaben** (exercise list) → **one exercise** (student list) → **one hand-in** (detail as today). The matrix is dropped completely (no toggle).
- Level 1 follows the course's exercise groups (same order as the Aufgaben tab; ungrouped under "Ohne Gruppe" at the end; a course without groups → plain list). Only unlocked exercises.
- Level 1 row: title, kind pill, deadline ("keine Frist"), "N / M abgegeben" + progress bar, chips "x neu", "x verspätet", "🔒 x beurteilt"; no test average. A fully graded exercise stays in place, greyed out, chip "✓ alle beurteilt". The M9 hiding ("Beurteilte ausblenden", manual hide, list of hidden exercises) goes away.
- Level 2: breadcrumb "Abgaben › <Aufgabe>", title + kind pill, summary line (Frist · abgegeben · verspätet · beurteilt), "⤓ Alle Abgaben (ZIP)" (replaces the ZIP picker), search, "Nur fehlende Abgaben". Columns Schüler:in · Status · Letzte Abgabe · Tests · Abgaben · Beurteilung; students without a hand-in ("in Arbeit" / "nicht begonnen") are greyed and not clickable.
- Level 3: as T03b; breadcrumb "Abgaben › <Aufgabe> › <Name>" with the first two parts as links; previous/next stay within the exercise.
- **"neu"** = the student's counting (latest) hand-in has not been opened by the teacher in the detail view yet. Stored on the server. A newer hand-in from the same student is "neu" again. Shown as a chip on level 1 (count per exercise), next to the name on level 2, and as "N neu" on the sidebar item Abgaben (course total).
- Figma approved 2026-12-10 (page Lehrer-Web): T10 111:180 exercise list, T10b 111:431 one exercise, T10c 111:826 detail with breadcrumb.

Technical choices (Claude, 2026-12-10):
- No new summary endpoint: levels 1 and 2 are computed in the teacher web from the existing course hand-ins response (`GET /api/teacher/courses/:id/handins`), extended by the "neu" flag.
- `handins.seen_at` (nullable; a course has one teacher). The migration marks all existing hand-ins as seen, so the first visit does not show everything as "neu". Opening the detail (`GET /api/teacher/handins/:id`) sets it.
- The matrix-settings endpoints (`hideGraded`, per-exercise `visibility`) and their UI are removed; the DB columns stay unused (no destructive migration).
- Student app unchanged → no app release; backend + teacher web deploy only.

- [x] **T95 Backend "neu"** (merged 2026-12-10; `handInDetail` sets `seen_at`, matrix cells `isNew`, top-level `newCount` computed before `?missing=1`; 283 backend tests green) – migration 0016 `handins.seen_at` (existing rows = migration time); set on teacher hand-in detail; course hand-ins response: per cell `isNew` + course `newCount`. Tests (seen on open, newer hand-in is new again, archived students not counted).
- [x] **T96 Teacher web: three levels** (merged 2026-12-10; `lib/submissions.ts`, route `abgaben/aufgabe/[exerciseId]`, `PageHeader` crumbs/sub, `KindPill`; backend adds `kind` to the hand-ins exercises and drops `hideGraded`/`visibility`; students without a hand-in show one grey chip "keine Abgabe" – the data cannot tell "in Arbeit" from "nicht begonnen"; teacher 54 tests, backend 278 tests green) – routes `abgaben/` (list, T10), `abgaben/aufgabe/[exerciseId]` (T10b; ZIP button, search, "Nur fehlende"), detail breadcrumb (T10c); prev/next in the level-2 order; sidebar "N neu"; remove matrix, hiding UI and ZIP picker, plus the matrix-settings backend routes (removed together with their UI so main never breaks); all texts de + en. Unit tests for the summary computation (counts, fully graded, groups order).
- [x] **T97 e2e + Chrome check** (done 2026-12-10 as a scripted Playwright walk-through against a seeded local backend, DE + EN – the teacher web has no e2e suite; checked list → exercise → hand-in → back, "neu" cleared after opening incl. sidebar count, "Nur fehlende", group order = Aufgaben tab) – Playwright for list → exercise → hand-in → back, "neu" cleared after opening, "Nur fehlende", ZIP button; both languages; visual check against the Figma screens.
- [x] **T98 Docs + deploy** – SPEC §3.7 (hand-ins; done in T96), manual teacher pages (`manual/abgaben.md`) + `manual/scripts/screenshots.mjs` and `teacher/scripts/walkthrough.mjs` (still drive the old matrix / "Beurteilte ausblenden"), backend README (migration 0016); user deploys backend + teacher web.

## M21 – Exercise editor in the teacher web (decided in principle 2026-12-10; plan after M20)

Decisions (user, 2026-12-10):
- Form-based editor that writes the normal exercise folder (§4); uploaded exercises open in it; ZIP export (for exam mode). Students see an exercise only once it is unlocked.
- Assignment text: WYSIWYG that saves markdown, with a markdown toggle; import **Word only** for now (paste from Word + .docx); no AsciiDoc, no PDF.
- Starter files in Monaco (editable flag, main file) and SVG images (`images:`) in the first version; object bench, harness, `resources/` later.
- Tests as forms: io (input / output / match mode in words), call table (one row per call), own check code.
- **Musterlösung** with markers; starter code generated from it. Teacher only: never in the student download, the grader API package or the ZIP export.
- **"In J;DE testen"**: deep link opens the draft incl. solution in the installed app, which runs the tests (backend has no Java).
- Editing an exercise that already has hand-ins: allowed after a warning with the hand-in count; "Speichern" publishes at once (no drafts).
- Stages: A editor + ZIP export · B Word import · C Musterlösung + app preview. Open for planning: marker syntax, preview-link security, editor libraries (check docs).

Decisions (user, 2026-12-10, planning round):
- Markers `//@solution`, `//@starter`, `//@end` (same in DE and EN), each on its own line. Lines between `//@solution` and `//@starter` (or `//@end`) are solution only; lines between `//@starter` and `//@end` are starter only. "Als Lösung markieren" wraps the selected lines and **always** inserts `//@starter` with an indented `// TODO` line, which the teacher can edit.
- New exercise: the Kurzname (`exercise.yaml` id) is filled in from the title (lower case, ä→ae, ö→oe, ü→ue, ß→ss, other characters → `-`) and stays editable until the first save, then fixed.
- Syntax highlighting (Java) in every code field: starter/solution files, call table, own check code.
- Figma approved 2026-12-10 (page Lehrer-Web, row y=8480): T11 116:180 tab "Aufgabe", T11b 117:180 tab "Dateien" (markers, Musterlösung/Vorgabe switch), T11c 117:260 tab "Tests", T11d 120:180 save dialog with hand-ins, T11e 120:346 Aufgaben list with "+ Neue Aufgabe" / "Bearbeiten".
- Preview (stage C): `jide://preview?token=…` without a host (the app uses its configured server); random one-time token, 10 min, stored hashed, bound to a snapshot of the editor state (works before saving); the app opens it in a separate "Vorschau" (never a hand-in), runs the tests against the Musterlösung, switch to the students' view.

Technical choices (Claude, 2026-12-10; libraries checked against current docs):
- Text: Tiptap 3 + `@tiptap/markdown` (MIT; parses with marked like the app) – `getMarkdown()` / `setContent(md, { contentType: 'markdown' })`. Tables only if `@tiptap/markdown` round-trips them (check docs; else leave the Tabelle button out and ask). Code: `monaco-editor` (MIT, as in the app), loaded only on the editor route. Word (stage B): mammoth (BSD-2) `.docx` → HTML → Tiptap; Word pictures are dropped with a warning (exercises only support SVG).
- Storage: the stored package zip stays the student package (generated starter, no markers). The marked-up files go into a new teacher-only column `exercises.source` (JSON `{ files: [{ path, content }] }`, NULL = no Musterlösung). Never sent by the student download, `/api/v1` or the ZIP export.
- The backend builds the package: the teacher web sends an editor document (yaml fields, `aufgabe.md`, files with markers, SVG images, tests); the backend generates the starter with the shared marker code, keeps `harness/`, `resources/` and yaml keys the editor does not know (e.g. `objectBench`, `harness`) from the stored zip, validates with the existing parser and saves zip + source. So the solution can never end up in the zip by a client bug.
- `exercise.yaml` / `tests.yaml` are written anew on save (comments in an uploaded yaml are lost; order and values kept). Consecutive `check` tests with a `call` of the same method show as one call table in the editor; `tests.yaml` keeps one test per row.
- An uploaded exercise without source opens with its files as they are (no markers); saving stores them as source.
- Save warning uses the existing `GET /api/teacher/exercises/:id/usage` (courses + hand-in count); no warning without hand-ins. Leaving the editor with unsaved changes asks first (own dialog, no browser `confirm`).
- Student app unchanged in stage A → no app release.

Stage A:
- [ ] **T99 Shared: markers, slug, editor model** – `shared/src/exercise-source.ts`: `splitMarkers(text)` → `{ starter, solution }` + errors with line numbers (marker not on its own line, `//@starter` / `//@end` without `//@solution`, nested or unclosed block; messages de + en via shared i18n); `wrapAsSolution(lines, indent)` (inserts the `// TODO` starter); `slugFromTitle`. Tests model: `tests.yaml` ↔ editor model (io / call tables / code) and back without loss (timeouts, match modes, names). Unit tests incl. round trip of `examples/summe`, `maximum`, `bankkonto`.
- [ ] **T100 Backend: editor API** – migration 0017 `exercises.source` (MEDIUMTEXT NULL); `GET /api/teacher/exercises/:id/editor` (editor document incl. source), `POST /api/teacher/exercises/editor` (create; 409 if the Kurzname exists), `PUT /api/teacher/exercises/:id/editor` (update; same rules as upload: unlocks, deadlines, groups stay), `GET /api/teacher/exercises/:id/package` (ZIP export = stored package). Package building as above; validation errors per field in the request language. Tests: solution never in the package / student download / `/api/v1` package / export; preserved `harness/` + `resources/` + unknown yaml keys; another teacher's exercise 404; body limit.
- [ ] **T101 Teacher web: editor shell + tab "Aufgabe"** – routes `kurse/[id]/aufgaben/neu` and `kurse/[id]/aufgaben/[exerciseId]` (T11), header with "⤓ Als ZIP exportieren" + "Speichern", tabs with counts, Titel / Kurzname (auto from title until first save) / Art, Tiptap text with toolbar and "Bearbeiten | Markdown"; save dialog with hand-ins (T11d); unsaved-changes guard; Aufgaben list "+ Neue Aufgabe" + "Bearbeiten" (T11e). de + en.
- [ ] **T102 Teacher web: tab "Dateien"** (T11b) – file list (+ Java-Datei, + SVG-Bild hochladen, Hauptdatei, "Schüler:innen dürfen ändern", rename/delete), Monaco with Java highlighting, marker blocks as green/yellow decorations, "Als Lösung markieren", "Musterlösung | Vorgabe" switch (Vorgabe read-only), marker errors inline.
- [ ] **T103 Teacher web: tab "Tests"** (T11c) – cards for Methodenaufrufe (table, + Zeile), Ausgabe prüfen (match modes in words, time limit), Eigener Prüfcode (Monaco); reorder ↑↓, delete; highlighting in code fields; validation as in §3.4 (e.g. empty expected for `contains`/`lines`, io needs a mainFile).
- [ ] **T104 Check** – scripted Playwright walk-through against a seeded local backend, DE + EN: new exercise → save → unlock → student download has no solution; edit an uploaded example and save unchanged → same files; ZIP export re-uploads cleanly; visual check against T11–T11e.
- [ ] **T105 Docs + deploy** – SPEC §4 (markers, `source`), §3.7 (editor), manual `aufgaben.md` (+ screenshots script), backend README (migration 0017, endpoints); user deploys backend + teacher web.

Stage B (Word import) and stage C (preview link + app "Vorschau") are planned after stage A.

## M22 – Grading in the teacher web (wish 2026-12-10; after M21)

Wish (user, 2026-12-10): not every teacher grades with an agent via Gradeflow (M8 grading API), so the teacher web needs its own grading on the hand-in detail: line comments in the code, an overall comment, and a grade from the existing five symbols (+, +~, ~, -~, -). Uses the same stored grade data as the grading API, so the student app shows it unchanged.

Open for planning (ask the user): editing/withdrawing a grade in the web (today the web is view-only, no undo – M9); what happens when the web and Gradeflow both grade the same hand-in; grading only the counting hand-in or older ones too; does grading in the web lock the exercise for the student like the API does; Figma first.
