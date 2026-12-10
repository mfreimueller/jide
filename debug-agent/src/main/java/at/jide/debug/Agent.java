package at.jide.debug;

import com.sun.jdi.Bootstrap;
import com.sun.jdi.VirtualMachine;
import com.sun.jdi.connect.Connector;
import com.sun.jdi.connect.ListeningConnector;
import java.io.BufferedReader;
import java.io.FileDescriptor;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStreamReader;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Debug agent: its own JVM next to the student's program. Listens for the program's JDWP connection and serves
 * debugger requests as JSON lines on stdin/stdout. See debug-agent/README.md.
 *
 * <pre>java -jar debug-agent.jar [--timeout &lt;ms&gt;]</pre>
 */
public final class Agent {
    private static final PrintStream OUT = new PrintStream(new FileOutputStream(FileDescriptor.out), false, StandardCharsets.UTF_8);
    private static final Object OUT_LOCK = new Object();
    // held while a request is handled and answered, so the exit after the program ended waits for the reply
    private static final Object SERVE_LOCK = new Object();

    private Agent() {}

    static void send(Map<String, Object> msg) {
        synchronized (OUT_LOCK) {
            OUT.print(Json.write(msg));
            OUT.print('\n');
            OUT.flush();
        }
    }

    private static Map<String, Object> event(String name) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("event", name);
        return m;
    }

    private static void fail(String message) {
        Map<String, Object> e = event("error");
        e.put("message", message);
        send(e);
        Runtime.getRuntime().halt(1);
    }

    public static void main(String[] args) throws Exception {
        long timeout = 10_000;
        for (int i = 0; i < args.length; i++) {
            if (args[i].equals("--timeout") && i + 1 < args.length) {
                try {
                    timeout = Long.parseLong(args[++i]);
                } catch (NumberFormatException e) {
                    fail("Invalid --timeout: " + args[i]);
                }
            } else {
                fail("Unknown argument: " + args[i]);
            }
        }

        ListeningConnector connector = null;
        try {
            for (ListeningConnector c : Bootstrap.virtualMachineManager().listeningConnectors()) {
                if (c.name().equals("com.sun.jdi.SocketListen")) connector = c;
            }
        } catch (Throwable t) {
            fail("JDI is not available: " + t);
        }
        if (connector == null) fail("The connector com.sun.jdi.SocketListen is not available.");
        Map<String, Connector.Argument> cargs = connector.defaultArguments();
        cargs.get("port").setValue("0");
        if (cargs.containsKey("localAddress")) cargs.get("localAddress").setValue("127.0.0.1");
        if (cargs.containsKey("timeout")) cargs.get("timeout").setValue(Long.toString(timeout));
        String address = null;
        try {
            address = connector.startListening(cargs);
        } catch (Exception e) {
            fail("Cannot listen on 127.0.0.1: " + e);
        }
        int colon = address.lastIndexOf(':');
        int port = Integer.parseInt(address.substring(colon + 1));

        Debugger dbg = new Debugger(Agent::send, () -> {
            // not on the event thread (it holds the debugger lock that a request being served needs): wait for that reply, then leave
            Thread exit = new Thread(() -> {
                synchronized (SERVE_LOCK) {
                    System.out.flush();
                    Runtime.getRuntime().halt(0);
                }
            }, "debug-exit");
            exit.start();
        });

        Map<String, Object> listening = event("listening");
        listening.put("port", port);
        send(listening);

        final ListeningConnector lc = connector;
        Thread acceptor = new Thread(() -> {
            VirtualMachine vm = null;
            try {
                vm = lc.accept(cargs);
            } catch (Exception e) {
                fail("The program did not attach to the debugger within " + (cargs.containsKey("timeout") ? cargs.get("timeout").value() : "?") + " ms: " + e);
            }
            try {
                lc.stopListening(cargs);
            } catch (Exception ignored) {
                // not needed any more
            }
            dbg.attach(vm);
        }, "debug-accept");
        acceptor.setDaemon(true);
        acceptor.start();

        BufferedReader in = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        String line;
        while ((line = in.readLine()) != null) {
            if (line.isBlank()) continue;
            serve(dbg, line);
        }
        // The app closed stdin: release the VM and leave.
        dbg.shutdown(false);
        Runtime.getRuntime().halt(0);
    }

    private static void serve(Debugger dbg, String line) {
        synchronized (SERVE_LOCK) {
            Object id = null;
            String op = null;
            try {
                Object parsed = Json.parse(line);
                if (!(parsed instanceof Map<?, ?>)) throw new Json.ParseException("JSON object expected.");
                @SuppressWarnings("unchecked")
                Map<String, Object> req = (Map<String, Object>) parsed;
                id = req.get("id");
                if (!(req.get("op") instanceof String o)) throw new Json.ParseException("op (string) is missing.");
                op = o;
                Map<String, Object> body;
                if (op.equals("stop")) {
                    body = new LinkedHashMap<>();
                } else {
                    body = dbg.handle(op, req);
                }
                Map<String, Object> resp = new LinkedHashMap<>();
                resp.put("id", id);
                resp.put("ok", Boolean.TRUE);
                resp.putAll(body);
                send(resp);
                if (op.equals("stop")) dbg.shutdown(true);
            } catch (Json.ParseException | Debugger.RequestError e) {
                sendError(id, e.getMessage());
            } catch (RuntimeException e) {
                e.printStackTrace();
                sendError(id, "Internal error: " + e);
            }
        }
    }

    private static void sendError(Object id, String message) {
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("id", id);
        r.put("error", message);
        send(r);
    }
}
