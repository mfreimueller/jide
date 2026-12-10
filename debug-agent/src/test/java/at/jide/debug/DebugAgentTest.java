package at.jide.debug;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.BlockingQueue;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;
import javax.tools.JavaCompiler;
import javax.tools.ToolProvider;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

@Timeout(90)
class DebugAgentTest {
    private final List<Process> procs = new ArrayList<>();
    private Path dir;

    @AfterEach
    void cleanup() {
        for (Process p : procs) p.destroyForcibly();
    }

    // ------------------------------------------------------------------ session helper

    /** A running agent plus a child JVM attached to it. */
    final class Session {
        final Process agent;
        final BufferedWriter toAgent;
        final BlockingQueue<Map<String, Object>> events = new LinkedBlockingQueue<>();
        final Map<Long, Map<String, Object>> replies = new java.util.concurrent.ConcurrentHashMap<>();
        final Object replyLock = new Object();
        Process program;
        long nextId = 1;

        Session(String mainClass, String... agentArgs) throws Exception {
            List<String> cmd = new ArrayList<>(List.of(javaBin(), "-cp", Path.of("target", "classes").toAbsolutePath().toString(), "at.jide.debug.Agent"));
            cmd.addAll(List.of(agentArgs));
            agent = new ProcessBuilder(cmd).redirectError(ProcessBuilder.Redirect.INHERIT).start();
            procs.add(agent);
            toAgent = new BufferedWriter(new OutputStreamWriter(agent.getOutputStream(), StandardCharsets.UTF_8));
            BufferedReader r = new BufferedReader(new InputStreamReader(agent.getInputStream(), StandardCharsets.UTF_8));
            Thread t = new Thread(() -> {
                try {
                    String line;
                    while ((line = r.readLine()) != null) {
                        @SuppressWarnings("unchecked")
                        Map<String, Object> m = (Map<String, Object>) Json.parse(line);
                        if (m.containsKey("event")) {
                            events.add(m);
                        } else if (m.get("id") == null) {
                            assertNotNull(m.get("error"));
                            unnumberedErrors.incrementAndGet();
                        } else {
                            synchronized (replyLock) {
                                replies.put(((Number) m.get("id")).longValue(), m);
                                replyLock.notifyAll();
                            }
                        }
                    }
                } catch (IOException ignored) {
                    // agent gone
                }
            });
            t.setDaemon(true);
            t.start();
            this.mainClass = mainClass;
        }

        final String mainClass;
        final java.util.concurrent.atomic.AtomicInteger unnumberedErrors = new java.util.concurrent.atomic.AtomicInteger();
        final List<Map<String, Object>> bpEvents = new ArrayList<>();

        /** Starts the child JVM against the agent's port (after the listening event). */
        void launch() throws Exception {
            Map<String, Object> l = event("listening");
            long port = ((Number) l.get("port")).longValue();
            program = new ProcessBuilder(javaBin(), "-agentlib:jdwp=transport=dt_socket,server=n,suspend=y,address=127.0.0.1:" + port,
                    "-cp", dir.toString(), mainClass)
                    .redirectErrorStream(true).redirectOutput(dir.resolve("program.out").toFile()).start();
            procs.add(program);
            assertEquals("attached", event("attached").get("event"));
        }

        Map<String, Object> request(String op, Object... kv) throws Exception {
            long id = nextId++;
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", id);
            m.put("op", op);
            for (int i = 0; i < kv.length; i += 2) m.put((String) kv[i], kv[i + 1]);
            toAgent.write(Json.write(m));
            toAgent.write('\n');
            toAgent.flush();
            long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
            synchronized (replyLock) {
                while (!replies.containsKey(id)) {
                    long left = end - System.nanoTime();
                    if (left <= 0) throw new AssertionError("no reply to " + op);
                    TimeUnit.NANOSECONDS.timedWait(replyLock, left);
                }
                return replies.remove(id);
            }
        }

        Map<String, Object> ok(String op, Object... kv) throws Exception {
            Map<String, Object> r = request(op, kv);
            assertEquals(Boolean.TRUE, r.get("ok"), "reply to " + op + ": " + r);
            return r;
        }

        Map<String, Object> event(String name) throws Exception {
            Map<String, Object> e = events.poll(20, TimeUnit.SECONDS);
            assertNotNull(e, "timeout waiting for event " + name);
            if (!name.equals("breakpoint") && "breakpoint".equals(e.get("event"))) {
                bpEvents.add(e);
                return event(name);
            }
            assertEquals(name, e.get("event"), "event: " + e);
            return e;
        }

        boolean withClassDir = true;

        void init(String sources, String harness) throws Exception {
            List<Object> srcs = new ArrayList<>();
            for (String s : sources.split(",")) srcs.add(Map.of("path", s));
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("sources", srcs);
            if (harness != null) {
                String[] h = harness.split(":");
                m.put("harness", Map.of("file", h[0], "afterLine", Long.parseLong(h[1])));
            }
            if (withClassDir) m.put("classDir", dir.toString());
            ok("init", m.entrySet().stream().flatMap(e -> java.util.stream.Stream.of(e.getKey(), e.getValue())).toArray());
        }

        Map<String, Object> bp(String file, long... lines) throws Exception {
            List<Object> l = new ArrayList<>();
            for (long x : lines) l.add(x);
            return ok("breakpoints", "file", file, "lines", l);
        }

        /** Waits for the next paused event and returns it. */
        Map<String, Object> paused() throws Exception {
            return event("paused");
        }

        Map<String, Object> cmd(String op) throws Exception {
            ok(op);
            event("resumed");
            return paused();
        }
    }

    // ------------------------------------------------------------------ helpers

    private static String javaBin() {
        return Path.of(System.getProperty("java.home"), "bin", "java").toString();
    }

    private void compile(Map<String, String> files) throws Exception {
        dir = Files.createTempDirectory("debug-agent-test");
        List<String> paths = new ArrayList<>();
        for (var e : files.entrySet()) {
            Path p = dir.resolve(e.getKey());
            Files.createDirectories(p.getParent());
            Files.writeString(p, e.getValue());
            paths.add(p.toString());
        }
        JavaCompiler jc = ToolProvider.getSystemJavaCompiler();
        List<String> args = new ArrayList<>(List.of("-g", "--release", "25", "-d", dir.toString()));
        args.addAll(paths);
        assertEquals(0, jc.run(null, null, null, args.toArray(new String[0])), "fixture does not compile");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> frames(Map<String, Object> paused) {
        return (List<Map<String, Object>>) paused.get("frames");
    }

    private static int line(Map<String, Object> paused) {
        return ((Number) frames(paused).get(0).get("line")).intValue();
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> vars(Map<String, Object> reply) {
        return (List<Map<String, Object>>) reply.get("vars");
    }

    @SuppressWarnings("unchecked")
    private static List<Map<String, Object>> notYet(Map<String, Object> reply) {
        return (List<Map<String, Object>>) reply.get("notYet");
    }

    private static List<Object> notYetNames(Map<String, Object> reply) {
        return notYet(reply).stream().map(m -> m.get("name")).toList();
    }

    private static Map<String, Object> byName(Map<String, Object> reply, String name) {
        for (Map<String, Object> v : vars(reply)) if (name.equals(v.get("name"))) return v;
        throw new AssertionError("no var " + name + " in " + reply);
    }

    // ------------------------------------------------------------------ tests

    @Test
    void breakpointHitBeforeClassLoads() throws Exception {
        compile(Map.of("Calc.java", Fixtures.CALC));
        Session s = new Session("Calc");
        s.init("Calc.java", null);
        Map<String, Object> r = s.bp("Calc.java", 7);
        assertEquals("pending", ((Map<?, ?>) ((List<?>) r.get("breakpoints")).get(0)).get("state"));
        s.launch();
        s.ok("start");
        Map<String, Object> p = s.paused();
        assertEquals("breakpoint", p.get("reason"));
        assertEquals(1, frames(p).size());
        assertEquals("main", frames(p).get(0).get("method"));
        assertEquals("main(args)", frames(p).get(0).get("display"));
        assertEquals("Calc.java", frames(p).get(0).get("file"));
        assertEquals(7, line(p));
        // the breakpoint became verified when the class loaded
        assertEquals(1, s.bpEvents.size());
        assertEquals("verified", s.bpEvents.get(0).get("state"));
        s.ok("continue");
        s.event("resumed");
        s.event("exited");
        assertEquals(0, s.agent.waitFor());
    }

    @Test
    void commentLineMapsToNextCodeLine() throws Exception {
        compile(Map.of("Calc.java", Fixtures.CALC));
        Session s = new Session("Calc");
        s.init("Calc.java", null);
        s.launch();
        s.bp("Calc.java", 8);
        s.ok("start");
        Map<String, Object> p = s.paused();
        assertEquals(9, line(p));
        // the closing brace of a method maps to the next line with code (first statement of main)
        Map<String, Object> r = s.bp("Calc.java", 5, 9);
        List<?> entries = (List<?>) r.get("breakpoints");
        assertEquals("verified", ((Map<?, ?>) entries.get(0)).get("state"));
        assertEquals(7, ((Number) ((Map<?, ?>) entries.get(0)).get("effective")).intValue());
        assertEquals("verified", ((Map<?, ?>) entries.get(1)).get("state"));
        s.ok("continue");
        s.event("resumed");
        // line 9 is behind us now: ends
        s.event("exited");
    }

    @Test
    void commentBeforeFirstStatementAndBlankLineBetweenMethodsMapToNextCode() throws Exception {
        compile(Map.of("Gap.java", Fixtures.GAP));
        Session s = new Session("Gap");
        s.init("Gap.java", null);
        s.launch();
        Map<String, Object> r = s.bp("Gap.java", 3, 6, 13);
        List<?> entries = (List<?>) r.get("breakpoints");
        // the class is not loaded yet: all three are pending until it is
        for (Object e : entries) assertEquals("pending", ((Map<?, ?>) e).get("state"));
        s.ok("start");
        Map<String, Object> p = s.paused();
        assertEquals(4, line(p));
        // resolved when the class loaded: comment line -> 4, blank line between methods -> 8, behind the code: never
        Map<Integer, Integer> eff = new java.util.HashMap<>();
        for (Map<String, Object> b : s.bpEvents) eff.put(((Number) b.get("line")).intValue(), ((Number) b.get("effective")).intValue());
        assertEquals(Map.of(3, 4, 6, 8), eff);
        s.ok("continue");
        s.event("resumed");
        assertEquals(8, line(s.paused()));
        s.ok("continue");
        s.event("resumed");
        s.event("exited");
    }

    @Test
    void stepOverIntoOut() throws Exception {
        compile(Map.of("Calc.java", Fixtures.CALC));
        Session s = new Session("Calc");
        s.init("Calc.java", null);
        s.bp("Calc.java", 10);
        s.launch();
        s.ok("start");
        assertEquals(10, line(s.paused()));
        Map<String, Object> inAdd = s.cmd("stepInto");
        assertEquals("step", inAdd.get("reason"));
        assertEquals(3, line(inAdd));
        assertEquals(2, frames(inAdd).size());
        assertEquals("add(a, b)", frames(inAdd).get(0).get("display"));
        assertEquals(4, line(s.cmd("stepOver")));
        Map<String, Object> back = s.cmd("stepOut");
        assertEquals(1, frames(back).size());
        assertEquals("main", frames(back).get(0).get("method"));
        assertEquals(10, line(back));
        assertEquals(11, line(s.cmd("stepOver")));
        s.ok("stepOver");
        s.event("resumed");
        assertEquals(12, line(s.paused()));
        s.ok("continue");
        s.event("resumed");
        s.event("exited");
    }

    @Test
    void stepOverAndIntoJdkCallDoesNotStopInJdk() throws Exception {
        compile(Map.of("Calc.java", Fixtures.CALC));
        Session s = new Session("Calc");
        s.init("Calc.java", null);
        s.bp("Calc.java", 11);
        s.launch();
        s.ok("start");
        assertEquals(11, line(s.paused()));
        assertEquals(12, line(s.cmd("stepInto")));
        // back to line 11 for stepOver
        s.ok("continue");
        s.event("resumed");
        s.event("exited");

        Session s2 = new Session("Calc");
        s2.init("Calc.java", null);
        s2.bp("Calc.java", 11);
        s2.launch();
        s2.ok("start");
        assertEquals(11, line(s2.paused()));
        Map<String, Object> next = s2.cmd("stepOver");
        assertEquals(12, line(next));
        assertEquals(1, frames(next).size());
        // the program's output is not routed through the agent
        assertTrue(Files.readString(dir.resolve("program.out")).contains("result=12"));
    }

    @Test
    void hiddenHarnessMainIsSkipped() throws Exception {
        String file = Fixtures.SUMME_STUDENT + Fixtures.SUMME_HARNESS;
        compile(Map.of("Summe.java", file));
        Session s = new Session("Summe");
        s.init("Summe.java", "Summe.java:7");
        Map<String, Object> r = s.bp("Summe.java", 2, 9);
        List<?> entries = (List<?>) r.get("breakpoints");
        assertEquals("ignored", ((Map<?, ?>) entries.get(1)).get("state"));
        s.launch();
        s.ok("start");
        Map<String, Object> p = s.paused();
        assertEquals(1, frames(p).size(), "harness main must not appear: " + p);
        assertEquals("addiere(x, y)", frames(p).get(0).get("display"));
        assertEquals(2, line(p));
        assertEquals(3, line(s.cmd("stepOver")));
        // leaving addiere returns into the hidden main; the next stop is mal's first line
        Map<String, Object> mal = s.cmd("stepOut");
        assertEquals(6, line(mal));
        assertEquals("mal(x, y)", frames(mal).get(0).get("display"));
        assertEquals(1, frames(mal).size());
        // stepping out of the last student method ends the program (the harness only prints)
        s.ok("stepOut");
        s.event("resumed");
        s.event("exited");
    }

    @Test
    void stepOverLastLineAlsoSkipsHarness() throws Exception {
        compile(Map.of("Summe.java", Fixtures.SUMME_STUDENT + Fixtures.SUMME_HARNESS));
        Session s = new Session("Summe");
        s.init("Summe.java", "Summe.java:7");
        s.bp("Summe.java", 3);
        s.launch();
        s.ok("start");
        assertEquals(3, line(s.paused()));
        assertEquals(6, line(s.cmd("stepOver")));
        s.ok("continue");
        s.event("resumed");
        s.event("exited");
    }

    @Test
    void variablesAndNotYet() throws Exception {
        compile(Map.of("Vars.java", Fixtures.VARS));
        Session s = new Session("Vars");
        s.init("Vars.java", null);
        s.bp("Vars.java", 9);
        s.launch();
        s.ok("start");
        Map<String, Object> p = s.paused();
        assertEquals(9, line(p));
        assertEquals(2, frames(p).size());
        Map<String, Object> v = s.ok("variables", "frame", 0);
        List<Map<String, Object>> vs = vars(v);
        assertEquals("this", vs.get(0).get("name"));
        assertEquals("Vars", vs.get(0).get("type"));
        assertEquals("object", vs.get(0).get("kind"));
        assertEquals(List.of("this", "it", "data", "text", "c", "flag", "none", "boxed"), vs.stream().map(m -> m.get("name")).toList());
        assertEquals(List.of("d"), notYetNames(v));
        assertEquals(9, ((Number) notYet(v).get(0).get("line")).intValue());
        assertEquals("string", byName(v, "text").get("kind"));
        assertEquals("\"a\\\"b\\n\"", byName(v, "text").get("value"));
        assertEquals("'x'", byName(v, "c").get("value"));
        assertEquals("true", byName(v, "flag").get("value"));
        assertEquals("boolean", byName(v, "flag").get("type"));
        assertEquals("null", byName(v, "none").get("kind"));
        assertEquals("Item", byName(v, "none").get("type"));
        assertEquals("Integer", byName(v, "boxed").get("type"));
        assertEquals("primitive", byName(v, "boxed").get("kind"));
        assertEquals("77", byName(v, "boxed").get("value"));
        assertEquals("int[130]", byName(v, "data").get("type"));
        assertEquals("array", byName(v, "data").get("kind"));
        assertEquals(130L, ((Number) byName(v, "data").get("length")).longValue());

        // after one step d is visible and prints like Java
        Map<String, Object> p2 = s.cmd("stepOver");
        assertEquals(10, line(p2));
        Map<String, Object> v2 = s.ok("variables", "frame", 0);
        assertEquals("1.5", byName(v2, "d").get("value"));
        assertEquals("double", byName(v2, "d").get("type"));
        assertTrue(notYet(v2).isEmpty());

        // caller frame
        Map<String, Object> v1 = s.ok("variables", "frame", 1);
        assertEquals("args", vars(v1).get(0).get("name"));
        assertEquals("String[0]", vars(v1).get(0).get("type"));
        assertFalse(vars(v1).stream().anyMatch(m -> "this".equals(m.get("name"))), "static method has no this");

        // expand the object: superclass fields first, then own, declaration order
        Map<String, Object> it = byName(v2, "it");
        Map<String, Object> fields = s.ok("expand", "ref", it.get("ref"));
        assertEquals(List.of("id", "name", "price", "next"), vars(fields).stream().map(m -> m.get("name")).toList());
        assertEquals("42", byName(fields, "id").get("value"));
        assertEquals("\"Apfel\"", byName(fields, "name").get("value"));
        assertEquals("1.5", byName(fields, "price").get("value"));
        assertEquals("null", byName(fields, "next").get("kind"));
        Map<String, Object> thisFields = s.ok("expand", "ref", vars(v2).get(0).get("ref"));
        assertEquals("3", byName(thisFields, "counter").get("value"));

        // arrays: 100 per page
        Object dataRef = byName(v2, "data").get("ref");
        Map<String, Object> page1 = s.ok("expand", "ref", dataRef);
        assertEquals(100, vars(page1).size());
        assertEquals("[0]", vars(page1).get(0).get("name"));
        assertEquals(30L, ((Number) page1.get("more")).longValue());
        Map<String, Object> page2 = s.ok("expand", "ref", dataRef, "offset", 100);
        assertEquals(30, vars(page2).size());
        assertEquals("[129]", vars(page2).get(29).get("name"));
        assertEquals("129", vars(page2).get(29).get("value"));
        assertEquals(0L, ((Number) page2.get("more")).longValue());

        // refs die on resume
        s.ok("continue");
        s.event("resumed");
        s.event("exited");
    }

    @Test
    void refInvalidAfterResumeAndBadRequests() throws Exception {
        compile(Map.of("Vars.java", Fixtures.VARS));
        Session s = new Session("Vars");
        s.init("Vars.java", null);
        s.bp("Vars.java", 9);
        s.launch();
        s.ok("start");
        s.paused();
        Object ref = byName(s.ok("variables", "frame", 0), "it").get("ref");
        s.ok("stepOver");
        s.event("resumed");
        s.paused();
        Map<String, Object> bad = s.request("expand", "ref", ref);
        assertNotNull(bad.get("error"));
        assertNull(bad.get("ok"));
        assertNotNull(s.request("variables", "frame", 9).get("error"));
        assertNotNull(s.request("nonsense").get("error"));
        // malformed line: error reply (no id), agent keeps running
        s.toAgent.write("this is not json\n");
        s.toAgent.flush();
        s.ok("variables", "frame", 0);
        assertEquals(1, s.unnumberedErrors.get());
    }

    @Test
    void programEndsWhileRunning() throws Exception {
        compile(Map.of("Calc.java", Fixtures.CALC));
        Session s = new Session("Calc");
        s.init("Calc.java", null);
        s.launch();
        s.ok("start");
        s.event("exited");
        assertEquals(0, s.agent.waitFor());
    }

    @Test
    void startBeforeAttachWorks() throws Exception {
        compile(Map.of("Calc.java", Fixtures.CALC));
        Session s = new Session("Calc");
        s.init("Calc.java", null);
        s.bp("Calc.java", 10);
        s.ok("start");
        s.launch();
        assertEquals(10, line(s.paused()));
        s.ok("stop");
        s.event("exited");
    }

    @Test
    void stopWhilePaused() throws Exception {
        compile(Map.of("Calc.java", Fixtures.CALC));
        Session s = new Session("Calc");
        s.init("Calc.java", null);
        s.bp("Calc.java", 7);
        s.launch();
        s.ok("start");
        s.paused();
        s.ok("stop");
        s.event("exited");
        assertEquals(0, s.agent.waitFor());
        assertTrue(s.program.waitFor(20, TimeUnit.SECONDS), "the program must be gone");
    }

    @Test
    void stopWhileRunning() throws Exception {
        compile(Map.of("Loop.java", Fixtures.LOOP));
        Session s = new Session("Loop");
        s.init("Loop.java", null);
        s.launch();
        s.ok("start");
        Thread.sleep(300);
        s.ok("stop");
        s.event("exited");
        assertTrue(s.program.waitFor(20, TimeUnit.SECONDS));
    }

    @Test
    void stdinEofEndsAgent() throws Exception {
        compile(Map.of("Loop.java", Fixtures.LOOP));
        Session s = new Session("Loop");
        s.init("Loop.java", null);
        s.launch();
        s.toAgent.close();
        assertTrue(s.agent.waitFor(20, TimeUnit.SECONDS));
    }

    @Test
    void attachTimeout() throws Exception {
        Session s = new Session("X", "--timeout", "500");
        s.event("listening");
        Map<String, Object> e = s.event("error");
        assertNotNull(e.get("message"));
        assertEquals(1, s.agent.waitFor());
    }

    @Test
    void packageFolderSource() throws Exception {
        compile(Map.of("pkg/Hello.java", """
                package pkg;
                public class Hello {
                    public static void main(String[] args) {
                        int a = 1;
                        int b = 2;
                    }
                }
                """));
        Session s = new Session("pkg.Hello");
        s.init("pkg/Hello.java", null);
        s.bp("pkg/Hello.java", 5);
        s.launch();
        s.ok("start");
        Map<String, Object> p = s.paused();
        assertEquals(5, line(p));
        assertEquals("pkg/Hello.java", frames(p).get(0).get("file"));
        s.ok("continue");
        s.event("resumed");
        s.event("exited");
    }

    @Test
    void notYetUsesScopesAndLines() throws Exception {
        compile(Map.of("Scope.java", Fixtures.SCOPE));
        Session s = new Session("Scope");
        s.init("Scope.java", null);
        s.bp("Scope.java", 7, 13);
        s.launch();
        s.ok("start");
        assertEquals(7, line(s.paused()));
        Map<String, Object> v = s.ok("variables", "frame", 0);
        // the finished loop variable i is not listed; the later locals are, with the line that assigns them
        assertEquals(List.of("ergebnis", "drin", "lang"), notYetNames(v));
        assertEquals(List.of(7, 9, 12), notYet(v).stream().map(m -> ((Number) m.get("line")).intValue()).toList());
        assertEquals(List.of("args", "x"), vars(v).stream().map(m -> m.get("name")).toList());
        s.ok("continue");
        s.event("resumed");
        assertEquals(13, line(s.paused()));
        Map<String, Object> v2 = s.ok("variables", "frame", 0);
        assertTrue(notYet(v2).isEmpty(), "drin is out of scope, not 'not yet': " + notYet(v2));
        Map<String, Object> lang = byName(v2, "lang");
        assertEquals(3000L, ((Number) lang.get("length")).longValue());
        String value = (String) lang.get("value");
        assertTrue(value.startsWith("\"xxx") && value.endsWith("\u2026\""), value);
        assertEquals(1002, value.length());
        Map<String, Object> shortOne = byName(v2, "ergebnis");
        assertEquals("3", shortOne.get("value"));
        s.ok("continue");
        s.event("resumed");
        s.event("exited");
    }

    @Test
    void notYetWithoutClassDirHasNoLines() throws Exception {
        compile(Map.of("Scope.java", Fixtures.SCOPE));
        Session s = new Session("Scope");
        s.withClassDir = false;
        s.init("Scope.java", null);
        s.bp("Scope.java", 7);
        s.launch();
        s.ok("start");
        s.paused();
        Map<String, Object> v = s.ok("variables", "frame", 0);
        assertTrue(notYetNames(v).containsAll(List.of("ergebnis", "drin", "lang")), notYetNames(v).toString());
        for (Map<String, Object> m : notYet(v)) assertNull(m.get("line"));
        s.ok("stop");
        s.event("exited");
    }

    @Test
    void notYetWithMissingClassFileFallsBack() throws Exception {
        compile(Map.of("Scope.java", Fixtures.SCOPE));
        Session s = new Session("Scope");
        s.init("Scope.java", null);
        // wrong classDir: files cannot be read
        s.ok("init", "sources", List.of(Map.of("path", "Scope.java")), "classDir", dir.resolve("nope").toString());
        s.bp("Scope.java", 7);
        s.launch();
        s.ok("start");
        s.paused();
        Map<String, Object> v = s.ok("variables", "frame", 0);
        assertTrue(notYetNames(v).contains("ergebnis"));
        for (Map<String, Object> m : notYet(v)) assertNull(m.get("line"));
        s.ok("stop");
        s.event("exited");
    }
}
