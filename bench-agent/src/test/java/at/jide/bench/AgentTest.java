package at.jide.bench;

import static org.junit.jupiter.api.Assertions.*;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.File;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** Starts the agent as a real child JVM and talks to it over a loopback socket like the app does. */
class AgentTest {
    static Path dir;
    static final String TOKEN = "geheim-123";

    ServerSocket server;
    Process proc;
    Socket sock;
    BufferedReader in;
    BufferedWriter out;
    final StringBuffer stdout = new StringBuffer();
    final StringBuffer stderr = new StringBuffer();
    int nextId = 1;

    @BeforeAll
    static void compile() throws Exception {
        dir = Files.createTempDirectory("bench-fixtures");
        Fixtures.compile(dir);
    }

    @BeforeEach
    void start() throws Exception {
        startAgent(TOKEN, TOKEN);
    }

    /** @param sentToken the token passed to the agent; the test server expects {@code expected}. */
    void startAgent(String sentToken, String expected) throws Exception {
        server = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
        server.setSoTimeout(15000);
        String agentClasses = Paths.get(Agent.class.getProtectionDomain().getCodeSource().getLocation().toURI()).toString();
        String java = Paths.get(System.getProperty("java.home"), "bin", "java").toString();
        List<String> cmd = new ArrayList<>(List.of(java, "-cp", dir + File.pathSeparator + agentClasses,
                "at.jide.bench.Agent", String.valueOf(server.getLocalPort()), sentToken));
        for (String f : Fixtures.SOURCES.keySet()) cmd.add(dir.resolve("src").resolve(f).toString());
        proc = new ProcessBuilder(cmd).start();
        pump(proc.getInputStream(), stdout);
        pump(proc.getErrorStream(), stderr);
        sock = server.accept();
        sock.setSoTimeout(15000);
        in = new BufferedReader(new InputStreamReader(sock.getInputStream(), StandardCharsets.UTF_8));
        out = new BufferedWriter(new OutputStreamWriter(sock.getOutputStream(), StandardCharsets.UTF_8));
        @SuppressWarnings("unchecked")
        Map<String, Object> hello = (Map<String, Object>) Json.parse(in.readLine());
        assertEquals("hello", hello.get("op"));
        if (!expected.equals(hello.get("token"))) {
            sock.close(); // the app would do exactly this on a wrong token
        }
    }

    static void pump(java.io.InputStream s, StringBuffer sink) {
        Thread t = new Thread(() -> {
            try (var r = new InputStreamReader(s, StandardCharsets.UTF_8)) {
                char[] buf = new char[256];
                int n;
                while ((n = r.read(buf)) >= 0) sink.append(buf, 0, n);
            } catch (IOException ignored) {
            }
        });
        t.setDaemon(true);
        t.start();
    }

    @AfterEach
    void stop() throws Exception {
        proc.destroyForcibly();
        proc.waitFor(5, TimeUnit.SECONDS);
        sock.close();
        server.close();
    }

    // ---------- helpers ----------

    long send(String body) throws IOException {
        long id = nextId++;
        out.write("{\"id\":" + id + "," + body + "}\n");
        out.flush();
        return id;
    }

    @SuppressWarnings("unchecked")
    Map<String, Object> read() throws IOException {
        String line = in.readLine();
        assertNotNull(line, "Verbindung geschlossen");
        return (Map<String, Object>) Json.parse(line);
    }

    Map<String, Object> req(String body) throws IOException {
        long id = send(body);
        Map<String, Object> r = read();
        assertEquals(id, r.get("id"));
        return r;
    }

    Map<String, Object> ok(String body) throws IOException {
        Map<String, Object> r = req(body);
        assertEquals(Boolean.TRUE, r.get("ok"), String.valueOf(r));
        return r;
    }

    @SuppressWarnings("unchecked")
    static Map<String, Object> map(Object o) {
        return (Map<String, Object>) o;
    }

    @SuppressWarnings("unchecked")
    static List<Map<String, Object>> list(Object o) {
        return (List<Map<String, Object>>) o;
    }

    static String str(String v) {
        return "{\"kind\":\"string\",\"value\":\"" + v + "\"}";
    }

    static String num(String kind, String v) {
        return "{\"kind\":\"" + kind + "\",\"value\":" + v + "}";
    }

    long newKonto(String name, double stand) throws IOException {
        Map<String, Object> r = ok("\"op\":\"new\",\"class\":\"Konto\",\"paramTypes\":[\"String\",\"double\"],\"args\":["
                + str(name) + "," + num("double", String.valueOf(stand)) + "]");
        return (Long) map(r.get("value")).get("ref");
    }

    String value(Map<String, Object> r) {
        return (String) map(r.get("value")).get("text");
    }

    Map<String, Object> field(Map<String, Object> inspectResp, String name) {
        return list(inspectResp.get("fields")).stream().filter(f -> name.equals(f.get("name"))).findFirst()
                .orElseThrow(() -> new AssertionError("Feld fehlt: " + name));
    }

    void waitFor(StringBuffer b, String text) throws Exception {
        long end = System.currentTimeMillis() + 10000;
        while (System.currentTimeMillis() < end) {
            if (b.toString().contains(text)) return;
            Thread.sleep(20);
        }
        fail("'" + text + "' nicht ausgegeben: " + b);
    }

    // ---------- tests ----------

    @Test
    void helloWithTokenAndRejection() throws Exception {
        // the happy path already ran in start(); now a wrong token: the app closes, the agent must end
        stop();
        startAgent("falsch", TOKEN);
        assertTrue(proc.waitFor(10, TimeUnit.SECONDS), "Agent beendet sich nicht nach geschlossener Verbindung");
    }

    @Test
    void newWithOverloads() throws Exception {
        Map<String, Object> r = ok("\"op\":\"new\",\"class\":\"Konto\",\"paramTypes\":[\"String\"],\"args\":[" + str("Anna") + "]");
        assertEquals("Konto", map(r.get("value")).get("className"));
        assertEquals("ref", map(r.get("value")).get("kind"));
        long ref = newKonto("Ben", 10);
        Map<String, Object> g = ok("\"op\":\"call\",\"ref\":" + ref + ",\"method\":\"getStand\",\"paramTypes\":[],\"args\":[]");
        assertEquals("10.0", value(g));
    }

    @Test
    void newUnknownAndBadSignatureAndAbstract() throws Exception {
        Map<String, Object> r = req("\"op\":\"new\",\"class\":\"Gibtsnicht\",\"paramTypes\":[],\"args\":[]");
        assertEquals("not_found", r.get("error"));
        assertTrue(((String) r.get("message")).contains("Gibtsnicht"));
        r = req("\"op\":\"new\",\"class\":\"Konto\",\"paramTypes\":[\"int\"],\"args\":[" + num("int", "1") + "]");
        assertEquals("not_found", r.get("error"));
        r = req("\"op\":\"new\",\"class\":\"Abstrakt\",\"paramTypes\":[],\"args\":[]");
        assertEquals("argument", r.get("error"));
        assertTrue(((String) r.get("message")).contains("abstrakten"));
    }

    @Test
    void callInstanceStaticAndFormatting() throws Exception {
        long k = newKonto("Anna \\\"A\\\"", 100);
        ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"einzahlen\",\"paramTypes\":[\"double\"],\"args\":[" + num("double", "50") + "]");
        Map<String, Object> r = ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"getStand\",\"paramTypes\":[],\"args\":[]");
        assertEquals("150.0", value(r));
        assertEquals("double", map(r.get("value")).get("type"));
        r = ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"getInhaber\",\"paramTypes\":[],\"args\":[]");
        assertEquals("\"Anna \\\"A\\\"\"", value(r));
        r = ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"getTyp\",\"paramTypes\":[],\"args\":[]");
        assertEquals("'K'", value(r));
        r = ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"istAktiv\",\"paramTypes\":[],\"args\":[]");
        assertEquals("true", value(r));
        r = ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"nichts\",\"paramTypes\":[],\"args\":[]");
        assertEquals("null", value(r));
        assertEquals("null", map(r.get("value")).get("kind"));
        r = ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"einzahlen\",\"paramTypes\":[\"double\"],\"args\":[" + num("double", "1") + "]");
        assertFalse(r.containsKey("value"), "void hat keinen Wert");
        // static, by class name
        r = ok("\"op\":\"call\",\"class\":\"Konto\",\"method\":\"getAnzahl\",\"paramTypes\":[],\"args\":[]");
        assertEquals("1", value(r));
        r = ok("\"op\":\"call\",\"class\":\"Konto\",\"method\":\"verdopple\",\"paramTypes\":[\"double\"],\"args\":[" + num("double", "2.25") + "]");
        assertEquals("4.5", value(r));
        // non-static method through a class name is refused
        r = req("\"op\":\"call\",\"class\":\"Konto\",\"method\":\"getStand\",\"paramTypes\":[],\"args\":[]");
        assertEquals("argument", r.get("error"));
    }

    @Test
    void methodLookupErrorsAndInheritedMethods() throws Exception {
        long k = newKonto("A", 1);
        Map<String, Object> r = req("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"gibtsnicht\",\"paramTypes\":[],\"args\":[]");
        assertEquals("not_found", r.get("error"));
        r = req("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"einzahlen\",\"paramTypes\":[\"int\"],\"args\":[" + num("int", "1") + "]");
        assertEquals("not_found", r.get("error"));
        r = req("\"op\":\"call\",\"ref\":999,\"method\":\"getStand\",\"paramTypes\":[],\"args\":[]");
        assertEquals("not_found", r.get("error"));
        // inherited + overridden through the subclass
        r = ok("\"op\":\"new\",\"class\":\"Girokonto\",\"paramTypes\":[\"String\",\"double\",\"double\"],\"args\":["
                + str("G") + "," + num("double", "10") + "," + num("double", "100") + "]");
        long g = (Long) map(r.get("value")).get("ref");
        ok("\"op\":\"call\",\"ref\":" + g + ",\"method\":\"abheben\",\"paramTypes\":[\"double\"],\"args\":[" + num("double", "100") + "]");
        r = ok("\"op\":\"call\",\"ref\":" + g + ",\"method\":\"getStand\",\"paramTypes\":[],\"args\":[]");
        assertEquals("-90.0", value(r));
    }

    @Test
    void refArgsAndHandles() throws Exception {
        long a = newKonto("A", 100);
        long b = newKonto("B", 50);
        Map<String, Object> r = ok("\"op\":\"call\",\"ref\":" + a + ",\"method\":\"hatMehrAls\",\"paramTypes\":[\"Konto\"],\"args\":[{\"kind\":\"ref\",\"value\":" + b + "}]");
        assertEquals("true", value(r));
        ok("\"op\":\"call\",\"ref\":" + a + ",\"method\":\"verbinde\",\"paramTypes\":[\"Konto\"],\"args\":[{\"kind\":\"ref\",\"value\":" + b + "}]");
        Map<String, Object> ins = ok("\"op\":\"inspect\",\"ref\":" + a);
        // the same object keeps its handle
        assertEquals(b, map(field(ins, "partner").get("value")).get("ref"));
        // new object returned
        r = ok("\"op\":\"call\",\"ref\":" + a + ",\"method\":\"kopie\",\"paramTypes\":[],\"args\":[]");
        assertEquals("ref", map(r.get("value")).get("kind"));
        assertNotEquals(a, map(r.get("value")).get("ref"));
        // wrong class for the parameter
        Map<String, Object> bad = req("\"op\":\"call\",\"ref\":" + a + ",\"method\":\"hatMehrAls\",\"paramTypes\":[\"Konto\"],\"args\":[" + str("x") + "]");
        assertEquals("argument", bad.get("error"));
        // released handle
        r = ok("\"op\":\"release\",\"refs\":[" + b + "]");
        assertEquals(1L, r.get("released"));
        bad = req("\"op\":\"call\",\"ref\":" + a + ",\"method\":\"hatMehrAls\",\"paramTypes\":[\"Konto\"],\"args\":[{\"kind\":\"ref\",\"value\":" + b + "}]");
        assertEquals("not_found", bad.get("error"));
    }

    @Test
    void argumentConversion() throws Exception {
        long k = newKonto("A", 0);
        // int -> double widening
        ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"einzahlen\",\"paramTypes\":[\"double\"],\"args\":[" + num("int", "5") + "]");
        assertEquals("5.0", value(ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"getStand\",\"paramTypes\":[],\"args\":[]")));
        // int -> long
        assertEquals("30", value(ok("\"op\":\"call\",\"class\":\"Konto\",\"method\":\"summe\",\"paramTypes\":[\"long\",\"long\"],\"args\":[" + num("int", "10") + "," + num("long", "20") + "]")));
        // String / int / null for Object, char
        assertEquals("\"obj:abc\"", value(ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"text\",\"paramTypes\":[\"Object\"],\"args\":[" + str("abc") + "]")));
        assertEquals("\"obj:7\"", value(ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"text\",\"paramTypes\":[\"Object\"],\"args\":[" + num("int", "7") + "]")));
        assertEquals("\"obj:null\"", value(ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"text\",\"paramTypes\":[\"Object\"],\"args\":[{\"kind\":\"null\"}]")));
        assertEquals("\"cx\"", value(ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"zeichen\",\"paramTypes\":[\"char\"],\"args\":[{\"kind\":\"char\",\"value\":\"x\"}]")));
        assertEquals("\"ababab\"", value(ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"sag\",\"paramTypes\":[\"String\",\"int\"],\"args\":[" + str("ab") + "," + num("int", "3") + "]")));
    }

    @Test
    void wrongArgumentKindsGiveGermanErrors() throws Exception {
        long k = newKonto("A", 0);
        Map<String, Object> r = req("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"einzahlen\",\"paramTypes\":[\"double\"],\"paramNames\":[\"betrag\"],\"args\":[" + str("viel") + "]");
        assertEquals("argument", r.get("error"));
        String m = (String) r.get("message");
        assertTrue(m.contains("Parameter 1 'betrag' (double)") && m.contains("String"), m);
        // double -> long is a narrowing conversion
        r = req("\"op\":\"call\",\"class\":\"Konto\",\"method\":\"summe\",\"paramTypes\":[\"long\",\"long\"],\"args\":[" + num("double", "1.5") + "," + num("long", "2") + "]");
        assertEquals("argument", r.get("error"));
        assertTrue(((String) r.get("message")).contains("Parameter 1"));
        // null for a primitive
        r = req("\"op\":\"call\",\"class\":\"Konto\",\"method\":\"verdopple\",\"paramTypes\":[\"double\"],\"args\":[{\"kind\":\"null\"}]");
        assertEquals("argument", r.get("error"));
        // wrong count
        r = req("\"op\":\"call\",\"class\":\"Konto\",\"method\":\"verdopple\",\"paramTypes\":[\"double\"],\"args\":[]");
        assertEquals("argument", r.get("error"));
        // boolean for a double
        r = req("\"op\":\"call\",\"class\":\"Konto\",\"method\":\"verdopple\",\"paramTypes\":[\"double\"],\"args\":[" + num("boolean", "true") + "]");
        assertEquals("argument", r.get("error"));
    }

    @Test
    void messagesFollowTheLangOfTheRequest() throws Exception {
        Map<String, Object> r = req("\"lang\":\"en\",\"op\":\"tanzen\"");
        assertEquals("Invalid request: Unknown operation: 'tanzen'.", r.get("message"));
        r = req("\"lang\":\"de\",\"op\":\"tanzen\"");
        assertEquals("Ungültige Anfrage: Unbekannte Operation: 'tanzen'.", r.get("message"));
        r = req("\"lang\":\"en\",\"op\":\"new\",\"class\":\"Gibtsnicht\",\"paramTypes\":[],\"args\":[]");
        assertEquals("The class 'Gibtsnicht' was not found. Was the project compiled?", r.get("message"));
        // a request without lang keeps the last language (the app sends it on every request)
        r = req("\"op\":\"tanzen\"");
        assertTrue(((String) r.get("message")).startsWith("Invalid request"));
        // back to German (the language is a static of the JVM: leave it as the other tests expect it)
        req("\"lang\":\"de\",\"op\":\"tanzen\"");
        r = req("\"op\":\"tanzen\"");
        assertTrue(((String) r.get("message")).startsWith("Ungültige Anfrage"));
    }

    @Test
    void badRequests() throws Exception {
        out.write("das ist kein json\n");
        out.flush();
        Map<String, Object> r = read();
        assertEquals("bad_request", r.get("error"));
        assertTrue(((String) r.get("message")).startsWith("Ungültige Anfrage"));
        r = req("\"op\":\"tanzen\"");
        assertEquals("bad_request", r.get("error"));
        r = req("\"foo\":1");
        assertEquals("bad_request", r.get("error"));
        // agent still alive
        assertEquals(Boolean.TRUE, ok("\"op\":\"release\",\"refs\":[]").get("ok"));
    }

    @Test
    void inspectIncludesPrivateAndInheritedFields() throws Exception {
        Map<String, Object> r = ok("\"op\":\"new\",\"class\":\"Girokonto\",\"paramTypes\":[\"String\",\"double\",\"double\"],\"args\":["
                + str("G") + "," + num("double", "10") + "," + num("double", "100") + "]");
        long g = (Long) map(r.get("value")).get("ref");
        Map<String, Object> ins = ok("\"op\":\"inspect\",\"ref\":" + g);
        assertEquals("Girokonto", ins.get("className"));
        assertEquals("100.0", map(field(ins, "dispo").get("value")).get("text"));
        assertEquals("Girokonto", field(ins, "dispo").get("declaringClass"));
        assertEquals("\"G\"", map(field(ins, "inhaber").get("value")).get("text"));
        assertEquals("Konto", field(ins, "inhaber").get("declaringClass"));
        assertEquals("String", field(ins, "inhaber").get("type"));
        assertEquals("10.0", map(field(ins, "stand").get("value")).get("text"));
        assertEquals("'K'", map(field(ins, "typ").get("value")).get("text"));
        assertEquals("true", map(field(ins, "aktiv").get("value")).get("text"));
        assertEquals("null", map(field(ins, "partner").get("value")).get("text"));
        assertEquals("Konto", field(ins, "partner").get("type"));
        assertTrue(list(ins.get("fields")).stream().noneMatch(f -> "anzahl".equals(f.get("name"))), "statics gehören nicht in inspect");
        assertEquals("Girokonto", list(ins.get("fields")).get(0).get("declaringClass"), "Klasse zuerst, dann Oberklassen");
    }

    @Test
    void staticsOfAClass() throws Exception {
        newKonto("A", 1);
        newKonto("B", 2);
        Map<String, Object> st = ok("\"op\":\"statics\",\"class\":\"Konto\"");
        assertEquals(1, list(st.get("fields")).size());
        assertEquals("anzahl", field(st, "anzahl").get("name"));
        assertEquals("int", field(st, "anzahl").get("type"));
        assertEquals("2", map(field(st, "anzahl").get("value")).get("text"));
        assertEquals("not_found", req("\"op\":\"statics\",\"class\":\"Nope\"").get("error"));
    }

    @Test
    void arraysAndCollections() throws Exception {
        long k = newKonto("A", 1);
        Map<String, Object> r = ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"zahlen\",\"paramTypes\":[],\"args\":[]");
        assertEquals("int[]", map(r.get("value")).get("className"));
        long arr = (Long) map(r.get("value")).get("ref");
        Map<String, Object> ins = ok("\"op\":\"inspect\",\"ref\":" + arr);
        assertEquals(3, list(ins.get("fields")).size());
        assertEquals("[1]", list(ins.get("fields")).get(1).get("name"));
        assertEquals("2", map(list(ins.get("fields")).get(1).get("value")).get("text"));
        assertEquals("int", list(ins.get("fields")).get(1).get("type"));
        r = ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"namen\",\"paramTypes\":[],\"args\":[]");
        ins = ok("\"op\":\"inspect\",\"ref\":" + map(r.get("value")).get("ref"));
        assertEquals("\"a\"", map(list(ins.get("fields")).get(0).get("value")).get("text"));
        assertEquals("null", map(list(ins.get("fields")).get(1).get("value")).get("text"));

        // Bank with ArrayList<Konto>
        r = ok("\"op\":\"new\",\"class\":\"Bank\",\"paramTypes\":[],\"args\":[]");
        long bank = (Long) map(r.get("value")).get("ref");
        ok("\"op\":\"call\",\"ref\":" + bank + ",\"method\":\"add\",\"paramTypes\":[\"Konto\"],\"args\":[{\"kind\":\"ref\",\"value\":" + k + "}]");
        r = ok("\"op\":\"call\",\"ref\":" + bank + ",\"method\":\"getKonto\",\"paramTypes\":[\"int\"],\"args\":[" + num("int", "0") + "]");
        assertEquals(k, map(r.get("value")).get("ref"), "dasselbe Objekt, dasselbe Handle");
        r = ok("\"op\":\"call\",\"ref\":" + bank + ",\"method\":\"getKonten\",\"paramTypes\":[],\"args\":[]");
        assertEquals("ArrayList", map(r.get("value")).get("className"));
        ins = ok("\"op\":\"inspect\",\"ref\":" + map(r.get("value")).get("ref"));
        assertEquals(1, list(ins.get("fields")).size());
        assertEquals(k, map(list(ins.get("fields")).get(0).get("value")).get("ref"));
        ins = ok("\"op\":\"inspect\",\"ref\":" + bank);
        assertEquals("ArrayList<Konto>", field(ins, "konten").get("type"));
        // parameter type names with generics/spaces match by erasure
        r = ok("\"op\":\"call\",\"ref\":" + bank + ",\"method\":\"getKonto\",\"paramTypes\":[\"int \"],\"args\":[" + num("int", "0") + "]");
        assertEquals("ref", map(r.get("value")).get("kind"));
    }

    @Test
    void exceptionsAreMappedToStudentFileAndLine() throws Exception {
        long k = newKonto("A", 0);
        Map<String, Object> r = req("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"einzahlen\",\"paramTypes\":[\"double\"],\"args\":[" + num("double", "-5") + "]");
        assertEquals("exception", r.get("error"));
        assertEquals(Boolean.FALSE, r.get("ok"));
        assertEquals("IllegalArgumentException", r.get("exception"));
        assertEquals("Betrag muss positiv sein", r.get("message"));
        assertEquals("Konto.java", r.get("file"));
        assertEquals((long) Fixtures.lineOf("Konto.java", "throw new IllegalArgumentException"), r.get("line"));
        assertEquals("Konto", r.get("frameClass"));
        assertEquals("einzahlen", r.get("frameMethod"));
        // exception thrown in another student file: first student frame
        r = req("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"werfeAusAnderer\",\"paramTypes\":[],\"args\":[]");
        assertEquals("UnsupportedOperationException", r.get("exception"));
        assertEquals("Helfer.java", r.get("file"));
        assertEquals((long) Fixtures.lineOf("Helfer.java", "throw new"), r.get("line"));
        assertEquals("Helfer", r.get("frameClass"));
        // static initialiser failure: ExceptionInInitializerError is unwrapped
        r = req("\"op\":\"call\",\"class\":\"Kaputt\",\"method\":\"get\",\"paramTypes\":[],\"args\":[]");
        assertEquals("exception", r.get("error"));
        assertEquals("NumberFormatException", r.get("exception"));
        assertEquals("Kaputt.java", r.get("file"));
        // StackOverflowError is reported, the agent survives
        r = req("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"aufrufTief\",\"paramTypes\":[],\"args\":[]");
        assertEquals("StackOverflowError", r.get("exception"));
        assertEquals("Konto.java", r.get("file"));
        assertEquals("0.0", value(ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"getStand\",\"paramTypes\":[],\"args\":[]")));
    }

    @Test
    void syncMarkerFollowsEveryResponseOnBothPipes() throws Exception {
        long id = send("\"op\":\"release\",\"refs\":[]");
        read();
        waitFor(stdout, Agent.SYNC_START + id + Agent.SYNC_END);
        waitFor(stderr, Agent.SYNC_START + id + Agent.SYNC_END);
    }

    @Test
    void busyWhileACallRuns() throws Exception {
        long slow = send("\"op\":\"call\",\"class\":\"Eingabe\",\"method\":\"warte\",\"paramTypes\":[],\"args\":[]");
        Thread.sleep(300);
        long second = send("\"op\":\"call\",\"class\":\"Eingabe\",\"method\":\"fuenf\",\"paramTypes\":[],\"args\":[]");
        Map<String, Object> r = read();
        assertEquals(second, r.get("id"));
        assertEquals("busy", r.get("error"));
        assertTrue(((String) r.get("message")).contains("beschäftigt"));
        r = read();
        assertEquals(slow, r.get("id"));
        assertEquals(Boolean.TRUE, r.get("ok"));
        // free again
        assertEquals("5", value(ok("\"op\":\"call\",\"class\":\"Eingabe\",\"method\":\"fuenf\",\"paramTypes\":[],\"args\":[]")));
    }

    @Test
    void outputArrivesBeforeTheResult() throws Exception {
        long k = newKonto("Anna", 1);
        ok("\"op\":\"call\",\"ref\":" + k + ",\"method\":\"drucke\",\"paramTypes\":[],\"args\":[]");
        // the response is already here; the child's pipes must have the text (flushed before the response)
        waitFor(stdout, "Konto von Anna");
        waitFor(stderr, "Fehlerausgabe");
    }

    @Test
    void readsProcessStdin() throws Exception {
        long id = send("\"op\":\"call\",\"class\":\"Eingabe\",\"method\":\"frage\",\"paramTypes\":[],\"args\":[]");
        waitFor(stdout, "Name?");
        proc.getOutputStream().write("Ben\n".getBytes(StandardCharsets.UTF_8));
        proc.getOutputStream().flush();
        Map<String, Object> r = read();
        assertEquals(id, r.get("id"));
        assertEquals("\"Hallo Ben\"", value(r));
    }

    @Test
    void systemExitEndsTheProcess() throws Exception {
        send("\"op\":\"call\",\"class\":\"Eingabe\",\"method\":\"beenden\",\"paramTypes\":[],\"args\":[]");
        assertTrue(proc.waitFor(10, TimeUnit.SECONDS));
        assertEquals(3, proc.exitValue());
        try {
            assertNull(in.readLine(), "Verbindung wird geschlossen");
        } catch (java.net.SocketException e) {
            // Windows resets the connection of a process that exits instead of closing it: also the end
        }
    }

    @Test
    void jsonRoundTrip() {
        Object o = Json.parse("{\"a\":[1,2.5,\"x\\n\\u00e4\",true,null],\"b\":{}}");
        assertEquals("{\"a\":[1,2.5,\"x\\nä\",true,null],\"b\":{}}", Json.write(o));
        assertEquals("\"\\u2028\"", Json.write("\u2028"));
        assertThrows(Json.ParseException.class, () -> Json.parse("{\"a\":"));
    }
}
