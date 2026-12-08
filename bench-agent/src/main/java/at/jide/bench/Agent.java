package at.jide.bench;

import java.io.BufferedReader;
import java.io.BufferedWriter;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.io.OutputStreamWriter;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Bench agent: runs in a separate JVM next to the student's classes and executes object-bench operations
 * (new/call/inspect/statics/release) on request of the app. See bench-agent/README.md for the protocol.
 *
 * <pre>java -cp &lt;runDir&gt;&lt;sep&gt;bench-agent.jar at.jide.bench.Agent &lt;port&gt; &lt;token&gt; [studentFile...]</pre>
 *
 * stdin/stdout/stderr belong to the student's code; the control channel is a loopback TCP connection.
 */
public final class Agent {
    private final BufferedWriter out;
    private final AtomicBoolean busy = new AtomicBoolean();
    private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "bench-worker");
        t.setDaemon(true);
        return t;
    });
    private final Bench bench;
    /** The process's real stdout/stderr (student code may replace System.out/err). */
    private final PrintStream realOut = System.out;
    private final PrintStream realErr = System.err;

    private Agent(BufferedWriter out, Set<String> studentFiles) {
        this.out = out;
        this.bench = new Bench(studentFiles);
    }

    public static void main(String[] args) throws IOException {
        if (args.length < 2) {
            System.err.println("Aufruf: Agent <port> <token> [Schüler-Datei...]");
            System.exit(2);
        }
        int port = Integer.parseInt(args[0]);
        String token = args[1];
        Set<String> files = new HashSet<>();
        for (int i = 2; i < args.length; i++) {
            String f = args[i].replace('\\', '/');
            files.add(f.substring(f.lastIndexOf('/') + 1));
        }
        Socket socket = new Socket(InetAddress.getLoopbackAddress(), port);
        socket.setTcpNoDelay(true);
        BufferedReader in = new BufferedReader(new InputStreamReader(socket.getInputStream(), StandardCharsets.UTF_8));
        BufferedWriter out = new BufferedWriter(new OutputStreamWriter(socket.getOutputStream(), StandardCharsets.UTF_8));
        Agent agent = new Agent(out, files);
        Map<String, Object> hello = new LinkedHashMap<>();
        hello.put("op", "hello");
        hello.put("token", token);
        agent.send(hello);
        agent.loop(in);
        // The app closed the connection (or died): nothing left to serve. halt() skips shutdown hooks of student code.
        Runtime.getRuntime().halt(0);
    }

    private void loop(BufferedReader in) throws IOException {
        String line;
        while ((line = in.readLine()) != null) {
            if (line.isBlank()) continue;
            Object id = null;
            Map<String, Object> req;
            try {
                Object parsed = Json.parse(line);
                if (!(parsed instanceof Map<?, ?>)) throw new Json.ParseException(Msg.t("JSON-Objekt erwartet.", "JSON object expected."));
                @SuppressWarnings("unchecked")
                Map<String, Object> m = (Map<String, Object>) parsed;
                req = m;
                id = req.get("id");
                Msg.setLang(req.get("lang"));
            } catch (Json.ParseException e) {
                send(error(null, BenchError.badRequest(e.getMessage())));
                continue;
            }
            if (!busy.compareAndSet(false, true)) {
                send(error(id, new BenchError("busy", Msg.t("Der Objektbank-Prozess ist gerade beschäftigt. Bitte warte, bis der laufende Aufruf fertig ist.", "The object bench process is busy. Please wait until the running call has finished."))));
                continue;
            }
            final Object rid = id;
            worker.execute(() -> run(rid, req));
        }
    }

    private void run(Object id, Map<String, Object> req) {
        Map<String, Object> resp;
        try {
            Map<String, Object> body = bench.handle(req);
            resp = new LinkedHashMap<>();
            resp.put("id", id);
            resp.put("ok", Boolean.TRUE);
            resp.putAll(body);
        } catch (BenchError e) {
            resp = error(id, e);
        } catch (Throwable t) {
            resp = error(id, new BenchError("internal", Msg.t("Interner Fehler im Objektbank-Agenten: ", "Internal error in the object bench agent: ") + t));
        }
        // Output of the student's code must reach the app before the result.
        System.out.flush();
        System.err.flush();
        // Sync marker on both pipes (the app strips it): the app knows when it has read all output of this request.
        String marker = SYNC_START + syncId(id) + SYNC_END;
        realOut.print(marker);
        realOut.flush();
        realErr.print(marker);
        realErr.flush();
        busy.set(false);
        try {
            send(resp);
        } catch (IOException e) {
            Runtime.getRuntime().halt(0);
        }
    }

    /** Written to stdout and stderr after the output of each request, before its response. */
    static final String SYNC_START = "\u0001JIDESYNC:";
    static final String SYNC_END = "\u0002";

    private static String syncId(Object id) {
        return id instanceof Number n ? Long.toString(n.longValue()) : "0";
    }

    private static Map<String, Object> error(Object id, BenchError e) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("id", id);
        r.put("ok", Boolean.FALSE);
        r.put("error", e.code);
        r.put("message", e.getMessage());
        r.putAll(e.extra);
        return r;
    }

    private synchronized void send(Object msg) throws IOException {
        out.write(Json.write(msg));
        out.write('\n');
        out.flush();
    }
}
