# @jide/backend

Hono + MariaDB backend for J;DE (teacher sign-in, courses, students and exercises and hand-ins).

## Language

Every client sends `Accept-Language` (`de` or `en`; the first of the two wins, anything else falls back to German). The `message` of error responses and the teacher sign-in email are written in that language. The `error` codes (`NO_ACCOUNT`, `INVALID_EXERCISE`, ...) never change. Messages are keyed in `src/i18n.ts` (`AppError(status, code, 'err.key', params)`) with `de` as the source and `en` required to have the same keys; shared exercise errors come from `@jide/shared`. Details: SPEC section 3.8.

## Exercises API

Teacher routes need the teacher `Bearer` token, student routes the student code. Exercises belong to the uploading teacher (others get 404). The API takes deadlines as ISO 8601 instants and stores UTC; the teacher UI converts from Vienna time.

| Method | Path | Purpose |
|---|---|---|
| GET | `/api/teacher/exercises` | list: `id, title, version, uploadedAt, size, hasSolution` (`hasSolution` is true when a Musterlösung is stored in `exercises.source`; the teacher web warns before a zip upload clears it; also on the course exercise list) |
| POST | `/api/teacher/exercises` | upload (see below); 201 new, 200 replaced; body `{ exercise, replaced }`; a replacing upload sets `exercises.source` to NULL (clears the Musterlösung) |
| GET | `/api/teacher/exercises/:id` | one exercise |
| GET | `/api/teacher/exercises/:id/editor` | editor document (`EditorDocument` from `@jide/shared`, files with `//@solution` markers if a Musterlösung is stored) plus `hasSolution`, `preserved` (zip paths the editor keeps untouched) and `harnessFile` (`harness.appendTo` of the stored yaml or `null`; the editor must not rename or delete that file) |
| POST | `/api/teacher/exercises/editor` | create from an editor document (JSON, 3 MB limit); 201 `{ exercise, replaced: false }`; 409 `EXERCISE_EXISTS` if the teacher already has that id |
| PUT | `/api/teacher/exercises/:id/editor` | update from an editor document; `id` in the body must equal `:id` (400); unlocks, deadlines and groups stay; 404 for another teacher's exercise |
| POST | `/api/teacher/exercises/preview` | "In J;DE testen" (migration 0018): body = the editor document plus optional `exerciseId` (`PreviewRequest` in `@jide/shared`; JSON, 3 MB limit). Builds the package exactly like a save (`buildPackage`; with `exerciseId`, `harness/`, `resources/` and unknown yaml keys come from that stored exercise, 404 for another teacher's) with the same validation errors, but writes nothing to `exercises` (no Kurzname conflict check) and stores a snapshot in `preview_links`. 201 `{ token, expiresAt }` (`PreviewCreated`); the token is 32 random bytes (base64url), valid 10 minutes; expired rows are deleted on every create |
| GET | `/api/preview/:token` | **no login**: one-time. Deletes the row and answers `{ title, package, solution }` (`PreviewPayload`): `package` is the base64 student zip (generated starter, no markers), `solution` the source files with the markers removed. Unknown, used and expired tokens all answer 410 `PREVIEW_GONE`. Only `sha256(token)` is stored; the token is masked in the error log (`/api/preview/:token`) |
| GET | `/api/teacher/exercises/:id/package` | ZIP export (`application/zip`, attachment `<id>.zip`): the stored student package, never the Musterlösung |
| GET | `/api/teacher/courses/:courseId/exercises` | all of the teacher's exercises with `unlocked` and `deadline` for this course, sorted by group name (ungrouped last), then title Each row has `gradedCount` (active students of the course with a graded hand-in). |
| PUT | `/api/teacher/courses/:courseId/exercises/:id` | JSON `{ unlocked?: boolean, deadline?: ISO string \| null }` (at least one); `null` clears the deadline |
| GET / POST | `/api/teacher/courses/:courseId/groups` | groups of the course sorted by name `{ groups: [{id, name}] }` / create `{ name }` (201 `{ group }`; 409 `Diese Gruppe gibt es schon.` for a duplicate name in the course) |
| PUT / DELETE | `/api/teacher/courses/:courseId/groups/:groupId` | rename `{ name }` / delete (204; its exercises become ungrouped) |
| PUT | `/api/teacher/courses/:courseId/exercises/:id` | also takes `groupId: number \| null` (appends to that group's end / takes it out of its group) |
| GET | `/api/exercises` | student: unlocked exercises of the own course (`id, title, version, deadline, groupId, kind`; `kind` is `pflicht`, `uebung` or `bonus`; `pflicht` when the package has none) plus `groups` (`[{id, name}]`, only groups with a visible exercise). Exercises are ordered by first unlock (`course_exercises.unlocked_at`) newest first, never-dated rows last, then title; groups by the newest `unlocked_at` of their visible exercises (all-NULL groups last) |
| GET | `/api/exercises/:id` | student: the package zip; 404 unless unlocked; `ETag: "<version>"`, `If-None-Match` gives 304 |

`:id` is the exercise id from `exercise.yaml`. Types of the student API are in `@jide/shared` (`shared/src/api.ts`).

**Editor documents (M21, migration 0017)**: the backend builds the package; the client never sends a starter. Each file is split with `splitMarkers` (a marker error is 400 `INVALID_MARKERS`, message `<path>:<line>: <text>` in the request language); the zip gets the starter. `exercise.yaml` starts from the stored yaml (unknown keys such as `objectBench` and `harness` stay) with id, title, `files`, `mainFile` and `images` set from the document; `kind` is written when it is not `pflicht` or the old yaml already had it (absent = Pflicht, so a new Pflicht exercise has no `kind` key); `mainFile` and `images` are left out when empty. `aufgabe.md` is the text, `tests.yaml` is `editorToYaml(tests)` and left out for no tests. On update every zip entry the editor does not manage (everything except `exercise.yaml`, `aufgabe.md`, `tests.yaml` and the files/images listed in the old yaml: `harness/…`, `resources/…`, unlisted files) is kept byte for byte. The result goes through the same `validatePackage` as an upload. The marked-up files are stored as JSON `{ files: [{ path, content }] }` in `exercises.source` (MEDIUMTEXT, teacher only) when at least one file has a marker, else NULL; a zip upload of the same id sets it to NULL.

**Upload**: raw request body (`Content-Type: application/zip`), not multipart. Limit 10 MB (413, counted while streaming); at most 500 files and 50 MB unpacked; no `..`, absolute or backslash paths, no symlinks (400, German message). The zip holds one exercise in the SPEC §4 format, either as a single folder (`summe/exercise.yaml`) or with the files at the root (`exercise.yaml`). It is validated with the `@jide/shared` parser in strict mode (a `difficulty` key is refused with a German hint to use `kind`; the optional `kind` is stored in `exercises.kind`, NULL = Pflicht), then **re-packed as a single folder `<id>/`** (sorted, fixed timestamps) and stored in the `exercises.package` LONGBLOB. `version` is the sha256 of that stored zip, so identical content has an identical version. Re-uploading the same `id` replaces the package and keeps unlocks and deadlines.

The backend imports `@jide/shared` as TypeScript source (npm workspace). `shared/src` therefore uses `.js` import extensions; `npm run build -w @jide/backend` therefore bundles with esbuild into self-contained `dist/index.js` and `dist/add_teacher.js` (no `node_modules` needed on the server). See `docs/deployment.md`.

All commands run from the repo root.

## Hand-ins API

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/exercises/:id/handins` | student: JSON `{ files: [{path, content}], testSummary: {passed, total} \| null }` (`testSummary` optional); 201 `{ submittedAt, late }`. 404 unless unlocked; 400 for unknown/read-only/duplicate paths; max 50 files (400) and 1 MB UTF-8 content (413). Server time only. |
| GET | `/api/exercises/:id/handins/latest` | student: `{ submittedAt, files }` of the last hand-in, 404 if none |
| GET | `/api/teacher/courses/:courseId/handins` | matrix `{ students, exercises, rows }`; `rows[i].cells[j]` = last hand-in of `students[i]` for `exercises[j]` (`handinId, submittedAt, late, testSummary, count`) or `null`. Each non-null cell also has `isNew` (true until the teacher opens that hand-in), top level `newCount` = number of `isNew` cells in the whole course (also with `?missing=1`). `?missing=1` keeps only students lacking a hand-in for an unlocked exercise (server side). Each non-null cell also has `grade` (`{symbol, gradedAt}` of that hand-in, or `null`); each `exercises[j]` has `gradedCount` (active students with a graded hand-in), `kind` (`pflicht` | `uebung` | `bonus`) and `unlockedAt`. All unlocked exercises are returned, the client filters. |
| GET | `/api/teacher/handins/:handinId` | `{ handin }` with student, exercise, files, `history` (newest first), `previous`/`next` (`{studentId, handinId}` of the neighbouring students by name who handed in this exercise). Opening it sets `handins.seen_at` once. `handin.grade` is `{symbol, comment, gradedAt, source: 'api' \| 'web', lineComments: [{path, line, text}]}` if this very hand-in is the graded one, else `null`; `handin.canGrade` is true for the student's latest hand-in of the exercise; each `history` entry has `graded`. |
| PUT | `/api/teacher/handins/:handinId/grade` | grade in the teacher web (M22, migration 0019 `grades.source`): body and validation as `PUT /api/v1/handins/:id/grade` (`{symbol, comment, lineComments}`), `200 { gradedAt }`, stores source `web`; last save wins over an API grade; `400` validation / `INVALID_PATH`, `404` (not this teacher's hand-in, archived student), `409 NEWER_HANDIN`. |
| DELETE | `/api/teacher/handins/:handinId/grade` | withdraws the grade and its line comments, `204`; `404` if not this teacher's or there is no grade. The student can hand in again. |
| GET | `/api/teacher/courses/:courseId/exercises/:id/handins.zip` | last hand-in of every student, folder per student (Windows-safe name, clashes get ` (2)`) |

Storage: `handins` (student, exercise row, `submitted_at` UTC server time, `exercise_version`, `tests_passed`/`tests_total`) and `handin_files` (one row per file, `content` MEDIUMTEXT). Every hand-in is kept; the highest id of a student and exercise counts. `late` is never stored: it is computed on read as `submitted_at > current course deadline`, so extending a deadline un-marks late hand-ins. `handInCount`/`unlockedExerciseCount` in the student list count unlocked exercises only.

## Database

```sh
docker compose up -d        # MariaDB 11 on localhost:3307 (db/user/password: jide)
```

Port 3307 avoids a clash with parsonxam's MariaDB on 3306.

Migrations run when the backend starts. **Deploy note (M21): migration `0017_exercise_source` (adds `exercises.source`, MEDIUMTEXT NULL, the teacher-only Musterlösung) must have run before the new backend serves requests**, because the exercise queries select that column. It runs automatically on start; if the deploy applies migrations in a separate step, run that step first.

## Dev server

```sh
cp backend/.env.example backend/.env    # optional, defaults match docker-compose.yml
npm run dev -w backend                  # http://localhost:3000, migrations run on start
```

With `SMTP_HOST` empty, sign-in mails are printed to the console.

## Add a teacher

```sh
npm run teacher:add -w backend -- anna@school.example "Anna Berger"
```

Then request a sign-in link via `POST /api/teacher/auth/request-link`; the link appears in the dev server console.

## Configuration and hardening

| Variable | Default | Meaning |
|---|---|---|
| `TRUSTED_PROXY_HOPS` | `1` | Reverse proxies in front of Node. The client address (rate limits, audit log) is the `X-Forwarded-For` entry that many places from the right; `0` uses the socket address. Integer >= 0. Rate limits count IPv6 clients per /64 block (a home connection gets a whole /64); IPv4 stays per address. The audit log keeps the full address. |
| `LOGIN_PROVIDERS` | `email` | See below. |
| `AUDIT_RETENTION_DAYS` | `180` | See "Audit log". |

With `NODE_ENV=production` the server refuses to start unless `DATABASE_URL`, `ALLOWED_ORIGINS`, `PUBLIC_TEACHER_URL`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` and `SMTP_FROM` are set. Invalid values of the three variables above stop it in every mode. `/api/*` responses carry the Hono `secureHeaders` (with `Cross-Origin-Resource-Policy: cross-origin`; CORS decides who may read them), and JSON request bodies are limited to 3 MB (413 `PAYLOAD_TOO_LARGE`); only the exercise upload has its own 10 MB limit.

## Anmeldung / login providers

Teachers sign in through a login provider. `LOGIN_PROVIDERS` is a comma-separated list of provider ids (default `email`, the magic link). An unknown id, a duplicate or an empty list stops the server at startup. `GET /api/teacher/auth/providers` (public) lists the enabled ones as `{ providers: [{ id, label, kind }] }`, in config order.

A provider's routes are mounted at `/api/teacher/auth/<id>`; `email` is the exception and keeps `/api/teacher/auth/request-link` and `/api/teacher/auth/verify`. If `email` is not enabled, these two answer 404. `POST /api/teacher/auth/logout`, `POST /api/teacher/auth/logout-all` and `GET /api/teacher/me` do not depend on the provider. Student codes and grader API keys are not part of this.

A teacher session stays valid until 30 days after its last use (pushed forward at most once a minute). `logout-all` ends every session of the calling teacher, including the current one. Expired sessions and login links are deleted hourly.

A provider only verifies a person and hands the result to the core: `core.completeLogin({ provider, subject, email?, displayName? })`. The core finds the teacher in `teacher_identities` (unique per `provider` + `subject`) and creates the session; without a matching identity it answers 401 `NO_ACCOUNT`. Teachers are never created by a login. `npm run teacher:add` creates the teacher with an `email` identity.

To add a provider:

1. Create `src/auth/providers/<id>.ts` exporting a `LoginProvider` (`src/auth/provider.ts`): `id` (`[a-z0-9-]`), German `label`, `kind` (`redirect`, `credentials` or `email-link`) and `routes(core)`, a Hono app with the provider's endpoints (start/callback, a POST endpoint for SAML, a credentials form, ...). Call `core.completeLogin` once the person is verified; the identity's `provider` must be the provider's own id.
2. Add the id to `src/auth/provider_ids.ts` and register the provider in `src/auth/registry.ts`.
3. Link teachers to the new login by inserting rows into `teacher_identities` (`teacher_id`, `provider`, `subject`).

## Audit log

Security-relevant events go to the table `audit_log`. It is for the operator only (read it with SQL); there is no API route and no UI. A failing write is logged to the console and never fails the request. Tokens, codes, API keys, passwords and link URLs are never stored.

| Event | Actor | Detail |
| --- | --- | --- |
| `teacher.link_requested` | anonymous | `email` (also for unknown addresses, so probing is visible; not for requests refused by the rate limit) |
| `teacher.login` | teacher | `provider` |
| `teacher.login_failed` | anonymous | `provider`, `reason` (`no_account`, `link_invalid`, `link_expired`) |
| `teacher.logout` | teacher | |
| `teacher.logout_all` | teacher | |
| `teacher.rate_limited` | anonymous | `limiter` (`request-link`, `verify`); at most once per minute per address and limiter |
| `student.rate_limited` | anonymous | answered 429 after too many wrong codes (ordinary wrong codes are not logged); like `teacher.rate_limited`, recorded at most once per minute per address |
| `student.code_reset` | teacher | `studentId`, `courseId` |
| `api_key.created` | teacher | `apiKeyId`, `name` |
| `api_key.revoked` | teacher | `apiKeyId` |

Rows are kept `AUDIT_RETENTION_DAYS` days (integer >= 1, default 180; anything else stops the server at startup). The backend deletes older rows at startup and then hourly.

```sql
-- Failed logins in the last 7 days
SELECT created_at, ip, detail FROM audit_log
WHERE event = 'teacher.login_failed' AND created_at > UTC_TIMESTAMP() - INTERVAL 7 DAY
ORDER BY id DESC;

-- Everything for one teacher
SELECT a.created_at, a.event, a.ip, a.detail FROM audit_log a
JOIN teachers t ON t.id = a.actor_id
WHERE a.actor_type = 'teacher' AND t.email = 'anna@school.edu'
ORDER BY a.id DESC;
```

## Tests

```sh
docker compose up -d
npm test -w backend
```

Each test file creates and drops its own database via `TEST_DATABASE_ADMIN_URL` (root on port 3307 by default).
