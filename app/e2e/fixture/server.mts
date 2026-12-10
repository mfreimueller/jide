// Starts the real backend (src/app.ts) on a free port against a throw-away MariaDB database and seeds it:
// one teacher, course 1AHIF/POS, student "Anna Huber", and examples/summe + examples/maximum uploaded and unlocked.
// Prints one line `READY {json}`; on SIGTERM it drops the database again.
// Needs the MariaDB of docker-compose.yml (port 3307). Run with tsx, never bundled.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { zipSync, type Zippable } from "fflate";
import { app } from "../../../backend/src/app.js";
import { createTestDb, dropTestDb, setDb } from "../../../backend/src/db/connection.js";
import { addStudents, createCourse, resetCode } from "../../../backend/src/lib/courses.js";
import { handInMatrix } from "../../../backend/src/lib/handins.js";
import { validatePackage } from "../../../backend/src/lib/exercise_package.js";
import { deleteExercise, saveExercise, updateForCourse } from "../../../backend/src/lib/exercises.js";
import { saveGrade } from "../../../backend/src/lib/grading.js";
import { createGroup, deleteGroup, listGroups, setExerciseGroup } from "../../../backend/src/lib/groups.js";
import { addTeacher } from "../../../backend/src/lib/teachers.js";

const examples = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../examples");

function zipFolder(dir: string): Uint8Array {
  const out: Zippable = {};
  const walk = (d: string, rel: string): void => {
    for (const name of readdirSync(d)) {
      const full = path.join(d, name);
      const r = rel ? `${rel}/${name}` : name;
      if (statSync(full).isDirectory()) walk(full, r);
      else out[`${path.basename(dir)}/${r}`] = readFileSync(full);
    }
  };
  walk(dir, "");
  return zipSync(out);
}

const testDb = await createTestDb();
setDb(testDb.db);
const db = testDb.db;

const { teacher } = await addTeacher(db, "lehrkraft@example.org", "Test Lehrkraft");
const course = await createCourse(db, teacher.id, "POS", "1AHIF");
const [student] = await addStudents(db, course.id, ["Anna Huber"]);

// Only the examples the online specs are written for (group order, counts); later examples (e.g. bankkonto) stay out.
for (const name of ["summe", "maximum"]) {
  const pkg = await validatePackage(zipFolder(path.join(examples, name)));
  await saveExercise(db, teacher.id, pkg);
  await updateForCourse(db, teacher.id, course.id, pkg.id, {
    unlocked: true,
    // summe: far in the future; maximum: long past, so hand-ins are late
    deadline: new Date(pkg.id === "summe" ? "2031-11-27T22:59:00Z" : "2020-01-10T22:59:00Z")
  });
}

// Test-only control routes in front of the unchanged backend app.
const server = serve(
  {
    port: 0,
    fetch: async (req: Request) => {
      const url = new URL(req.url);
      if (req.method === "POST" && url.pathname === "/__test/reset-code") {
        const s = await resetCode(db, course.id, student!.id);
        return Response.json({ code: s.code });
      }
      if (req.method === "POST" && url.pathname === "/__test/delete-exercise") {
        await deleteExercise(db, teacher.id, url.searchParams.get("id") ?? "");
        return new Response(null, { status: 204 });
      }
      if (req.method === "POST" && url.pathname === "/__test/groups") {
        // replaces the course's groups: [{ name, exercises: [exercise ids in order] }, ...] ; the first group gets the newest unlock date, so it is listed first
        const spec = (await req.json()) as { groups: { name: string; exercises: string[] }[] };
        for (const g of await listGroups(db, course.id)) await deleteGroup(db, course.id, g.id);
        for (const [i, g] of spec.groups.entries()) {
          const { id } = await createGroup(db, course.id, g.name);
          for (const slug of g.exercises) await setExerciseGroup(db, teacher.id, course.id, slug, id);
          // students see the group with the newest unlock first: i days back from now
          const at = new Date(Date.now() - i * 86_400_000);
          await db`UPDATE course_exercises SET unlocked_at = ${at} WHERE course_id = ${course.id} AND group_id = ${id}`;
        }
        return new Response(null, { status: 204 });
      }
      if (req.method === "POST" && url.pathname === "/__test/grade") {
        // grades the student's latest hand-in of an exercise (what grader does through PUT /api/v1/handins/:id/grade)
        const spec = (await req.json()) as {
          exerciseId: string;
          symbol: "PLUS" | "PLUS_WELLE" | "WELLE" | "MINUS_WELLE" | "MINUS";
          comment: string;
          lineComments: { path: string; line: number; text: string }[];
          gradedDaysAgo?: number;
        };
        const rows = await db<{ id: number }[]>`
          SELECT h.id FROM handins h JOIN exercises e ON e.id = h.exercise_id
          WHERE e.slug = ${spec.exerciseId} AND h.student_id = ${student!.id} ORDER BY h.id DESC LIMIT 1`;
        if (!rows[0]) return new Response("no hand-in", { status: 409 });
        await saveGrade(db, teacher.id, rows[0].id, spec);
        if (spec.gradedDaysAgo) {
          // backdates the grade (the student app hides graded exercises 7 days after grading)
          const at = new Date(Date.now() - spec.gradedDaysAgo * 86_400_000);
          await db`UPDATE grades SET graded_at = ${at} WHERE handin_id = ${rows[0].id}`;
        }
        return new Response(null, { status: 204 });
      }
      if (req.method === "POST" && url.pathname === "/__test/practice-hosts") {
        // replaces the course's practice hosts by direct inserts: the backend validation (no IP literals,
        // no localhost) stays untouched, and e2e needs the host 127.0.0.1 of the local zip server
        const spec = (await req.json()) as { hosts: string[] };
        await db`DELETE FROM course_practice_hosts WHERE course_id = ${course.id}`;
        for (const host of spec.hosts) await db`INSERT INTO course_practice_hosts (course_id, host) VALUES (${course.id}, ${host})`;
        return new Response(null, { status: 204 });
      }
      if (req.method === "GET" && url.pathname.startsWith("/api/preview/")) {
        // Stand-in for the teacher preview (T117): `GET /api/preview/:token`. The token "G" x 43 is used up (410),
        // every other token delivers examples/summe as the student package plus the Musterlösung. Not one-time here.
        const token = decodeURIComponent(url.pathname.slice("/api/preview/".length));
        if (token === "G".repeat(43)) return Response.json({ error: { code: "PREVIEW_GONE" } }, { status: 410 });
        const files: Zippable = {};
        const walk = (d: string, rel: string): void => {
          for (const name of readdirSync(d)) {
            const full = path.join(d, name);
            if (statSync(full).isDirectory()) walk(full, rel ? `${rel}/${name}` : name);
            else files[rel ? `${rel}/${name}` : name] = readFileSync(full);
          }
        };
        walk(path.join(examples, "summe"), "");
        const solution = [
          {
            path: "Summe.java",
            content:
              'void main() {\n    Scanner sc = new Scanner(System.in);\n    int a = sc.nextInt();\n    int b = sc.nextInt();\n    System.out.println("Summe: " + (a + b));\n}\n'
          }
        ];
        return Response.json({ title: "Summe zweier Zahlen", package: Buffer.from(zipSync(files)).toString("base64"), solution });
      }
      if (req.method === "GET" && url.pathname === "/__test/matrix") {
        // what the teacher matrix shows: last hand-in (with test summary) per exercise
        return Response.json(await handInMatrix(db, course.id, false));
      }
      return app.fetch(req);
    }
  },
  (info) => {
    process.stdout.write(`READY ${JSON.stringify({ url: `http://127.0.0.1:${info.port}`, code: student!.code })}\n`);
  }
);

async function shutdown(): Promise<void> {
  server.close();
  await dropTestDb(testDb).catch(() => undefined);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown());
process.on("SIGINT", () => void shutdown());
