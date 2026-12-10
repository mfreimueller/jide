package at.jide.debug;

import com.sun.jdi.AbsentInformationException;
import com.sun.jdi.ArrayReference;
import com.sun.jdi.ArrayType;
import com.sun.jdi.BooleanValue;
import com.sun.jdi.ByteValue;
import com.sun.jdi.CharValue;
import com.sun.jdi.ClassType;
import com.sun.jdi.DoubleValue;
import com.sun.jdi.Field;
import com.sun.jdi.FloatValue;
import com.sun.jdi.IntegerValue;
import com.sun.jdi.LocalVariable;
import com.sun.jdi.Location;
import com.sun.jdi.LongValue;
import com.sun.jdi.Method;
import com.sun.jdi.ObjectReference;
import com.sun.jdi.PrimitiveValue;
import com.sun.jdi.ReferenceType;
import com.sun.jdi.ShortValue;
import com.sun.jdi.StackFrame;
import com.sun.jdi.StringReference;
import com.sun.jdi.ThreadReference;
import com.sun.jdi.Value;
import com.sun.jdi.VMDisconnectedException;
import com.sun.jdi.VirtualMachine;
import com.sun.jdi.event.BreakpointEvent;
import com.sun.jdi.event.ClassPrepareEvent;
import com.sun.jdi.event.Event;
import com.sun.jdi.event.EventSet;
import com.sun.jdi.event.StepEvent;
import com.sun.jdi.event.VMDeathEvent;
import com.sun.jdi.event.VMDisconnectEvent;
import com.sun.jdi.event.VMStartEvent;
import com.sun.jdi.request.BreakpointRequest;
import com.sun.jdi.request.ClassPrepareRequest;
import com.sun.jdi.request.EventRequest;
import com.sun.jdi.request.EventRequestManager;
import com.sun.jdi.request.StepRequest;
import java.lang.classfile.Attributes;
import java.lang.classfile.ClassFile;
import java.lang.classfile.MethodModel;
import java.lang.classfile.attribute.CodeAttribute;
import java.lang.classfile.attribute.LineNumberInfo;
import java.lang.classfile.attribute.LocalVariableInfo;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Deque;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;

/**
 * The debugger logic on top of JDI: breakpoints, stepping, inspection. One instance per attached VM.
 * All state is guarded by {@link #lock}; the event loop runs on its own thread, requests come from the stdin thread.
 * See debug-agent/README.md for the protocol.
 */
final class Debugger {
    /** An error answered to one request; the agent keeps running. */
    static final class RequestError extends RuntimeException {
        RequestError(String message) {
            super(message);
        }
    }

    static final int MAX_ELEMENTS = 100;
    static final int MAX_STRING = 1000;
    private static final String[] JDK_PREFIXES = {"java.", "javax.", "jdk.", "sun.", "com.sun."};

    private final Consumer<Map<String, Object>> events;
    private final Runnable onExited;
    private final Object lock = new Object();

    private VirtualMachine vm;
    private boolean startRequested;
    private boolean started;
    private EventSet startSet;
    private boolean exitedSent;

    // init
    private final List<String> sources = new ArrayList<>();
    private String harnessFile;
    private int harnessAfter = Integer.MAX_VALUE;
    private Path classDir;
    /** Parsed class files by class name (NONE: not readable). The class dir does not change during a run. */
    private final Map<String, Object> classInfo = new HashMap<>();

    private record LocalVar(String name, int startPc) {}

    private record MethodInfo(List<LocalVar> locals, List<int[]> lines) {}

    // breakpoints
    private final Map<String, List<Integer>> wanted = new LinkedHashMap<>();
    private final Map<String, List<BreakpointRequest>> requests = new HashMap<>();
    private final Map<String, List<Map<String, Object>>> lastEntries = new HashMap<>();
    private final Map<ReferenceType, Object> sourceKeys = new HashMap<>();

    // paused state
    private EventSet pausedSet;
    private ThreadReference pausedThread;
    private final List<Integer> frameIndex = new ArrayList<>();
    private final Map<Long, ObjectReference> refs = new HashMap<>();
    private StepRequest step;

    Debugger(Consumer<Map<String, Object>> events, Runnable onExited) {
        this.events = events;
        this.onExited = onExited;
    }

    // ------------------------------------------------------------------ attach / event loop

    void attach(VirtualMachine vm) {
        synchronized (lock) {
            this.vm = vm;
            EventRequestManager erm = vm.eventRequestManager();
            ClassPrepareRequest cp = erm.createClassPrepareRequest();
            for (String p : JDK_PREFIXES) cp.addClassExclusionFilter(p + "*");
            cp.setSuspendPolicy(EventRequest.SUSPEND_ALL);
            cp.enable();
            for (String f : wanted.keySet()) resolveFile(f);
        }
        Thread t = new Thread(this::eventLoop, "debug-events");
        t.setDaemon(true);
        t.start();
        events.accept(event("attached"));
        synchronized (lock) {
            if (startRequested) doStart();
        }
    }

    private void eventLoop() {
        while (true) {
            EventSet set;
            try {
                set = vm.eventQueue().remove();
            } catch (VMDisconnectedException e) {
                exited();
                return;
            } catch (InterruptedException e) {
                return;
            }
            try {
                synchronized (lock) {
                    handle(set);
                }
            } catch (VMDisconnectedException e) {
                exited();
                return;
            } catch (RuntimeException e) {
                System.err.println("debug-agent: event error: " + e);
                e.printStackTrace();
                try {
                    set.resume();
                } catch (RuntimeException ignored) {
                    // VM gone
                }
            }
        }
    }

    private void handle(EventSet set) {
        boolean death = false;
        boolean pause = false;
        String reason = null;
        ThreadReference pauseThread = null;
        ThreadReference restep = null;
        boolean vmStart = false;
        for (Event ev : set) {
            if (ev instanceof VMDeathEvent || ev instanceof VMDisconnectEvent) {
                death = true;
            } else if (ev instanceof VMStartEvent) {
                vmStart = true;
            } else if (ev instanceof ClassPrepareEvent cpe) {
                onClassPrepare(cpe.referenceType());
            } else if (ev instanceof BreakpointEvent be) {
                if (isStudent(be.location())) {
                    pause = true;
                    reason = "breakpoint";
                    pauseThread = be.thread();
                }
            } else if (ev instanceof StepEvent se) {
                deleteRequest(se.request());
                if (step == se.request()) step = null;
                if (isStudent(se.location())) {
                    if (!pause) {
                        pause = true;
                        reason = "step";
                        pauseThread = se.thread();
                    }
                } else {
                    restep = se.thread();
                }
            }
        }
        if (death) {
            exited();
            return;
        }
        if (vmStart) {
            if (startRequested) {
                started = true;
                set.resume();
            } else {
                startSet = set;
            }
            return;
        }
        if (pause) {
            deleteStep();
            pausedSet = set;
            pausedThread = pauseThread;
            buildFrames();
            events.accept(pausedEvent(reason));
        } else if (restep != null && step == null) {
            // Landed in JDK code or on a hidden harness line: keep going until student code is reached again.
            createStep(restep, StepRequest.STEP_INTO);
            set.resume();
        } else {
            set.resume();
        }
    }

    private void exited() {
        synchronized (lock) {
            if (exitedSent) return;
            exitedSent = true;
        }
        events.accept(event("exited"));
        onExited.run();
    }

    /** Called by the agent after a {@code stop} reply was sent, and on stdin EOF. */
    void shutdown(boolean killVm) {
        synchronized (lock) {
            if (vm != null) {
                try {
                    if (killVm) vm.exit(1);
                    else vm.dispose();
                } catch (RuntimeException e) {
                    // already gone
                }
            }
        }
        if (killVm) exited();
    }

    // ------------------------------------------------------------------ requests

    Map<String, Object> handle(String op, Map<String, Object> req) {
        synchronized (lock) {
            switch (op) {
                case "init":
                    return init(req);
                case "breakpoints":
                    return breakpoints(req);
                case "start":
                    startRequested = true;
                    if (vm != null) doStart();
                    return new LinkedHashMap<>();
                case "continue":
                    return resume(-1);
                case "stepOver":
                    return resume(StepRequest.STEP_OVER);
                case "stepInto":
                    return resume(StepRequest.STEP_INTO);
                case "stepOut":
                    return resume(StepRequest.STEP_OUT);
                case "variables":
                    return variables(req);
                case "expand":
                    return expand(req);
                default:
                    throw new RequestError("Unknown op '" + op + "'.");
            }
        }
    }

    private void doStart() {
        if (started) return;
        if (startSet != null) {
            started = true;
            EventSet s = startSet;
            startSet = null;
            s.resume();
        }
        // Without a VMStart set yet, the event loop resumes it when it arrives (startRequested is set).
    }

    @SuppressWarnings("unchecked")
    private Map<String, Object> init(Map<String, Object> req) {
        sources.clear();
        Object src = req.get("sources");
        if (src instanceof List<?> l) {
            for (Object o : l) {
                if (o instanceof Map<?, ?> m && m.get("path") instanceof String p) sources.add(normalize(p));
                else throw new RequestError("sources: entries must be {\"path\":\"...\"}.");
            }
        } else if (src != null) {
            throw new RequestError("sources must be a list.");
        }
        harnessFile = null;
        harnessAfter = Integer.MAX_VALUE;
        Object h = req.get("harness");
        if (h instanceof Map<?, ?> hm) {
            Map<String, Object> m = (Map<String, Object>) hm;
            if (!(m.get("file") instanceof String f) || !(m.get("afterLine") instanceof Number n)) {
                throw new RequestError("harness needs file (string) and afterLine (number).");
            }
            harnessFile = normalize(f);
            harnessAfter = n.intValue();
        } else if (h != null) {
            throw new RequestError("harness must be an object.");
        }
        classDir = null;
        classInfo.clear();
        if (req.get("classDir") instanceof String cd && !cd.isBlank()) classDir = Path.of(cd);
        else if (req.get("classDir") != null) throw new RequestError("classDir must be a string.");
        sourceKeys.clear();
        if (vm != null) for (String f : wanted.keySet()) resolveFile(f);
        return new LinkedHashMap<>();
    }

    private Map<String, Object> breakpoints(Map<String, Object> req) {
        if (!(req.get("file") instanceof String f0)) throw new RequestError("breakpoints needs file (string).");
        if (!(req.get("lines") instanceof List<?> ls)) throw new RequestError("breakpoints needs lines (list of numbers).");
        String file = normalize(f0);
        List<Integer> lines = new ArrayList<>();
        for (Object o : ls) {
            if (!(o instanceof Number n)) throw new RequestError("lines must be numbers.");
            int line = n.intValue();
            if (line >= 1 && !lines.contains(line)) lines.add(line);
        }
        if (lines.isEmpty()) wanted.remove(file);
        else wanted.put(file, lines);
        List<Map<String, Object>> entries = vm != null ? resolveFile(file) : entriesWithoutVm(file, lines);
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("breakpoints", new ArrayList<Object>(entries));
        return r;
    }

    private List<Map<String, Object>> entriesWithoutVm(String file, List<Integer> lines) {
        List<Map<String, Object>> out = new ArrayList<>();
        for (int l : lines) out.add(entry(l, null, isIgnored(file, l) ? "ignored" : "pending"));
        lastEntries.put(file, out);
        return out;
    }

    private static Map<String, Object> entry(int line, Integer effective, String state) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("line", line);
        m.put("effective", effective);
        m.put("state", state);
        return m;
    }

    private Map<String, Object> resume(int stepDepth) {
        if (pausedSet == null) throw new RequestError("The program is not paused.");
        if (stepDepth >= 0) createStep(pausedThread, stepDepth);
        EventSet set = pausedSet;
        clearPaused();
        events.accept(event("resumed"));
        set.resume();
        return new LinkedHashMap<>();
    }

    // ------------------------------------------------------------------ breakpoints

    private static String normalize(String p) {
        String s = p.replace('\\', '/');
        while (s.startsWith("./")) s = s.substring(2);
        return s;
    }

    /** The init source path a class belongs to, or null when it is not student code. */
    private String sourceKey(ReferenceType rt) {
        Object cached = sourceKeys.get(rt);
        if (cached != null) return cached == NONE ? null : (String) cached;
        String key = null;
        try {
            for (String sp : rt.sourcePaths(rt.virtualMachine().getDefaultStratum())) {
                String p = normalize(sp);
                for (String s : sources) {
                    if (s.equals(p) || s.endsWith("/" + p) || p.endsWith("/" + s)) {
                        key = s;
                        break;
                    }
                }
                if (key != null) break;
            }
        } catch (AbsentInformationException | RuntimeException e) {
            key = null;
        }
        sourceKeys.put(rt, key == null ? NONE : key);
        return key;
    }

    private static final Object NONE = new Object();

    private static boolean isJdk(String className) {
        for (String p : JDK_PREFIXES) if (className.startsWith(p)) return true;
        return false;
    }

    private boolean isHidden(String file, int line) {
        return file.equals(harnessFile) && line > harnessAfter;
    }

    private boolean isIgnored(String file, int line) {
        if (isHidden(file, line)) return true;
        return !sources.isEmpty() && !sources.contains(file);
    }

    private boolean isStudent(Location loc) {
        ReferenceType rt = loc.declaringType();
        if (isJdk(rt.name())) return false;
        if (sources.isEmpty()) return true;
        String key = sourceKey(rt);
        return key != null && !isHidden(key, loc.lineNumber());
    }

    private void onClassPrepare(ReferenceType rt) {
        sourceKeys.remove(rt);
        String key = sourceKey(rt);
        if (key == null || !wanted.containsKey(key)) return;
        List<Map<String, Object>> before = lastEntries.get(key);
        List<Map<String, Object>> after = resolveFile(key);
        for (Map<String, Object> e : after) {
            if (!"verified".equals(e.get("state"))) continue;
            boolean changed = true;
            if (before != null) {
                for (Map<String, Object> b : before) {
                    if (b.get("line").equals(e.get("line")) && "verified".equals(b.get("state")) && java.util.Objects.equals(b.get("effective"), e.get("effective"))) changed = false;
                }
            }
            if (changed) {
                Map<String, Object> ev = event("breakpoint");
                ev.put("file", key);
                ev.putAll(e);
                events.accept(ev);
            }
        }
    }

    /** Recreates the BreakpointRequests of one file against all loaded classes; returns one entry per wanted line. */
    private List<Map<String, Object>> resolveFile(String file) {
        EventRequestManager erm = vm.eventRequestManager();
        List<BreakpointRequest> old = requests.remove(file);
        if (old != null) {
            try {
                erm.deleteEventRequests(new ArrayList<EventRequest>(old));
            } catch (RuntimeException e) {
                // VM gone
            }
        }
        List<Integer> lines = wanted.getOrDefault(file, List.of());
        List<ReferenceType> classes = new ArrayList<>();
        if (!lines.isEmpty()) {
            for (ReferenceType rt : vm.allClasses()) {
                if (isJdk(rt.name())) continue;
                if (file.equals(sourceKey(rt))) classes.add(rt);
            }
        }
        List<BreakpointRequest> created = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        List<Map<String, Object>> entries = new ArrayList<>();
        for (int line : lines) {
            if (isIgnored(file, line)) {
                entries.add(entry(line, null, "ignored"));
                continue;
            }
            // The line with code the breakpoint stops at: the requested line, otherwise the smallest line after it
            // that has code in any loaded class of this file. A harness line does not count as code.
            Integer eff = null;
            for (ReferenceType rt : classes) {
                Integer e = mapLine(rt, line);
                if (e != null && (eff == null || e < eff)) eff = e;
            }
            if (eff != null && isHidden(file, eff)) eff = null;
            for (ReferenceType rt : classes) {
                if (eff == null) break;
                try {
                    // one breakpoint per method that has code on the line (lambdas share their line with the enclosing method)
                    Set<Method> methods = new HashSet<>();
                    for (Location loc : rt.locationsOfLine(eff)) {
                        if (!methods.add(loc.method())) continue;
                        if (!seen.add(rt.name() + "#" + loc.method().name() + loc.method().signature() + "@" + eff)) continue;
                        BreakpointRequest br = erm.createBreakpointRequest(loc);
                        br.setSuspendPolicy(EventRequest.SUSPEND_ALL);
                        br.enable();
                        created.add(br);
                    }
                } catch (AbsentInformationException | RuntimeException ex) {
                    // class without line numbers
                }
            }
            entries.add(entry(line, eff, eff != null ? "verified" : "pending"));
        }
        if (!created.isEmpty()) requests.put(file, created);
        lastEntries.put(file, entries);
        return entries;
    }

    /** The line with code that a breakpoint on {@code line} stops at in this class (the line itself or the next one with code in any method), or null. */
    private static Integer mapLine(ReferenceType rt, int line) {
        try {
            if (!rt.locationsOfLine(line).isEmpty()) return line;
            Integer best = null;
            for (Method m : rt.methods()) {
                List<Location> locs = m.allLineLocations();
                if (locs.isEmpty()) continue;
                for (Location l : locs) {
                    int n = l.lineNumber();
                    if (n > line && (best == null || n < best)) best = n;
                }
            }
            return best;
        } catch (AbsentInformationException | RuntimeException e) {
            return null;
        }
    }

    // ------------------------------------------------------------------ stepping / pausing

    private void createStep(ThreadReference thread, int depth) {
        deleteStep();
        EventRequestManager erm = vm.eventRequestManager();
        StepRequest sr = erm.createStepRequest(thread, StepRequest.STEP_LINE, depth);
        for (String p : JDK_PREFIXES) sr.addClassExclusionFilter(p + "*");
        sr.addCountFilter(1);
        sr.setSuspendPolicy(EventRequest.SUSPEND_ALL);
        sr.enable();
        step = sr;
    }

    private void deleteStep() {
        if (step != null) {
            deleteRequest(step);
            step = null;
        }
    }

    private void deleteRequest(EventRequest r) {
        try {
            vm.eventRequestManager().deleteEventRequest(r);
        } catch (RuntimeException e) {
            // already gone
        }
    }

    private void clearPaused() {
        pausedSet = null;
        pausedThread = null;
        frameIndex.clear();
        refs.clear();
    }

    private void buildFrames() {
        frameIndex.clear();
        refs.clear();
        try {
            List<StackFrame> all = pausedThread.frames();
            for (int i = 0; i < all.size(); i++) {
                if (isStudent(all.get(i).location())) frameIndex.add(i);
            }
        } catch (com.sun.jdi.IncompatibleThreadStateException e) {
            throw new IllegalStateException(e);
        }
    }

    private Map<String, Object> pausedEvent(String reason) {
        Map<String, Object> ev = event("paused");
        ev.put("reason", reason);
        List<Object> frames = new ArrayList<>();
        try {
            for (int i = 0; i < frameIndex.size(); i++) {
                Location loc = pausedThread.frame(frameIndex.get(i)).location();
                Map<String, Object> f = new LinkedHashMap<>();
                f.put("index", i);
                Method m = loc.method();
                String name = m.isConstructor() ? simple(loc.declaringType().name()) : m.name();
                f.put("method", name);
                f.put("display", name + "(" + argNames(m) + ")");
                String key = sourceKey(loc.declaringType());
                f.put("file", key != null ? key : fileName(loc));
                f.put("line", loc.lineNumber());
                frames.add(f);
            }
        } catch (com.sun.jdi.IncompatibleThreadStateException e) {
            throw new IllegalStateException(e);
        }
        ev.put("frames", frames);
        return ev;
    }

    private static String fileName(Location loc) {
        try {
            return loc.sourceName();
        } catch (AbsentInformationException e) {
            return "?";
        }
    }

    private static String argNames(Method m) {
        try {
            List<String> names = new ArrayList<>();
            for (LocalVariable v : m.arguments()) names.add(v.name());
            return String.join(", ", names);
        } catch (AbsentInformationException e) {
            return "";
        }
    }

    // ------------------------------------------------------------------ inspection

    private StackFrame frame(Map<String, Object> req) {
        if (pausedThread == null) throw new RequestError("The program is not paused.");
        if (!(req.get("frame") instanceof Number n)) throw new RequestError("frame (number) is missing.");
        int i = n.intValue();
        if (i < 0 || i >= frameIndex.size()) throw new RequestError("No such frame: " + i + ".");
        try {
            return pausedThread.frame(frameIndex.get(i));
        } catch (com.sun.jdi.IncompatibleThreadStateException e) {
            throw new RequestError("The thread is not suspended.");
        }
    }

    private Map<String, Object> variables(Map<String, Object> req) {
        StackFrame f = frame(req);
        List<Object> vars = new ArrayList<>();
        ObjectReference self = f.thisObject();
        if (self != null) vars.add(describe("this", self, self.referenceType().name()));
        List<Object> notYet = new ArrayList<>();
        try {
            Set<LocalVariable> visible = new HashSet<>(f.visibleVariables());
            Set<String> visibleNames = new HashSet<>();
            Method method = f.location().method();
            for (LocalVariable lv : method.variables()) {
                if (visible.contains(lv)) {
                    visibleNames.add(lv.name());
                    vars.add(describe(lv.name(), f.getValue(lv), lv.typeName()));
                }
            }
            notYet.addAll(notYet(f.location(), method, visibleNames));
        } catch (AbsentInformationException e) {
            throw new RequestError("The program was compiled without variable names (javac -g is missing).");
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("vars", vars);
        r.put("notYet", notYet);
        return r;
    }

    /** Locals declared later in the method (scope starts after the current pc), with the line whose execution makes them visible. */
    private List<Map<String, Object>> notYet(Location loc, Method method, Set<String> visibleNames) throws AbsentInformationException {
        MethodInfo mi = methodInfo(loc.declaringType(), method);
        List<Map<String, Object>> out = new ArrayList<>();
        if (mi == null) {
            // no class file: names from JDI, no line
            Set<String> seen = new HashSet<>();
            for (LocalVariable lv : method.variables()) {
                if (!visibleNames.contains(lv.name()) && seen.add(lv.name())) out.add(notYetEntry(lv.name(), null));
            }
            return out;
        }
        String file = sourceKey(loc.declaringType());
        long pc = loc.codeIndex();
        Map<String, Integer> earliest = new LinkedHashMap<>();
        for (LocalVar lv : mi.locals()) {
            if (lv.startPc() <= pc || visibleNames.contains(lv.name())) continue;
            earliest.merge(lv.name(), lv.startPc(), Math::min);
        }
        List<Map.Entry<String, Integer>> sorted = new ArrayList<>(earliest.entrySet());
        sorted.sort(Map.Entry.comparingByValue());
        for (Map.Entry<String, Integer> e : sorted) {
            Integer line = lineBefore(mi.lines(), e.getValue());
            if (line != null && file != null && isHidden(file, line)) continue;
            out.add(notYetEntry(e.getKey(), line));
        }
        return out;
    }

    private static Map<String, Object> notYetEntry(String name, Integer line) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        m.put("line", line);
        return m;
    }

    /** Source line of the instruction immediately before pc. */
    private static Integer lineBefore(List<int[]> lines, int pc) {
        Integer best = null;
        int bestPc = -1;
        for (int[] l : lines) {
            if (l[0] < pc && l[0] >= bestPc) {
                bestPc = l[0];
                best = l[1];
            }
        }
        return best;
    }

    private MethodInfo methodInfo(ReferenceType rt, Method method) {
        if (classDir == null) return null;
        Object cached = classInfo.get(rt.name());
        if (cached == null) {
            Map<String, MethodInfo> parsed = parseClass(rt.name());
            cached = parsed == null ? NONE : parsed;
            classInfo.put(rt.name(), cached);
        }
        if (cached == NONE) return null;
        @SuppressWarnings("unchecked")
        Map<String, MethodInfo> methods = (Map<String, MethodInfo>) cached;
        return methods.get(method.name() + method.signature());
    }

    private Map<String, MethodInfo> parseClass(String className) {
        try {
            Path file = classDir.resolve(className.replace('.', '/') + ".class");
            var model = ClassFile.of().parse(Files.readAllBytes(file));
            Map<String, MethodInfo> out = new HashMap<>();
            for (MethodModel mm : model.methods()) {
                CodeAttribute code = mm.findAttribute(Attributes.code()).orElse(null);
                if (code == null) continue;
                List<LocalVar> locals = new ArrayList<>();
                code.findAttribute(Attributes.localVariableTable()).ifPresent(t -> {
                    for (LocalVariableInfo i : t.localVariables()) locals.add(new LocalVar(i.name().stringValue(), i.startPc()));
                });
                List<int[]> lines = new ArrayList<>();
                code.findAttribute(Attributes.lineNumberTable()).ifPresent(t -> {
                    for (LineNumberInfo i : t.lineNumbers()) lines.add(new int[] {i.startPc(), i.lineNumber()});
                });
                out.put(mm.methodName().stringValue() + mm.methodType().stringValue(), new MethodInfo(locals, lines));
            }
            return out;
        } catch (Exception | LinkageError e) {
            System.err.println("debug-agent: cannot read class file of " + className + ": " + e);
            return null;
        }
    }

    private Map<String, Object> expand(Map<String, Object> req) {
        if (pausedThread == null) throw new RequestError("The program is not paused.");
        if (!(req.get("ref") instanceof Number rn)) throw new RequestError("ref (number) is missing.");
        ObjectReference o = refs.get(rn.longValue());
        if (o == null) throw new RequestError("Unknown ref " + rn + " (refs are only valid while paused at the same stop).");
        List<Object> vars = new ArrayList<>();
        Map<String, Object> r = new LinkedHashMap<>();
        if (o instanceof ArrayReference a) {
            int offset = req.get("offset") instanceof Number on ? Math.max(0, on.intValue()) : 0;
            int len = a.length();
            offset = Math.min(offset, len);
            int count = Math.min(MAX_ELEMENTS, len - offset);
            String comp = ((ArrayType) a.type()).componentTypeName();
            List<Value> values = count > 0 ? a.getValues(offset, count) : List.of();
            for (int i = 0; i < count; i++) vars.add(describe("[" + (offset + i) + "]", values.get(i), comp));
            r.put("vars", vars);
            r.put("more", len - offset - count);
        } else {
            Deque<ClassType> chain = new ArrayDeque<>();
            for (ClassType ct = (ClassType) o.referenceType(); ct != null; ct = ct.superclass()) chain.push(ct);
            for (ClassType ct : chain) {
                for (Field fld : ct.fields()) {
                    if (fld.isStatic() || fld.isSynthetic()) continue;
                    vars.add(describe(fld.name(), o.getValue(fld), fld.typeName()));
                }
            }
            r.put("vars", vars);
        }
        return r;
    }

    private static final Set<String> BOXES = Set.of("java.lang.Integer", "java.lang.Long", "java.lang.Short", "java.lang.Byte",
            "java.lang.Character", "java.lang.Boolean", "java.lang.Float", "java.lang.Double");

    private Map<String, Object> describe(String name, Value v, String declaredType) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("name", name);
        if (v == null) {
            m.put("type", simple(declaredType));
            m.put("kind", "null");
            return m;
        }
        if (v instanceof PrimitiveValue pv) {
            m.put("type", v.type().name());
            m.put("kind", "primitive");
            m.put("value", primitive(pv));
        } else if (v instanceof StringReference s) {
            m.put("type", "String");
            m.put("kind", "string");
            String full = s.value();
            String lit = quote(full, '"');
            if (lit.length() > MAX_STRING) {
                String cut = lit.substring(0, MAX_STRING);
                int bs = 0;
                while (bs < cut.length() && cut.charAt(cut.length() - 1 - bs) == '\\') bs++;
                if (bs % 2 == 1) cut = cut.substring(0, cut.length() - 1);
                m.put("value", cut + "\u2026\"");
                m.put("length", full.length());
            } else {
                m.put("value", lit);
            }
        } else if (v instanceof ArrayReference a) {
            String t = a.type().name();
            int br = t.indexOf("[]");
            m.put("type", simple(t.substring(0, br)) + "[" + a.length() + "]" + t.substring(br + 2));
            m.put("kind", "array");
            m.put("ref", remember(a));
            m.put("length", a.length());
        } else if (v instanceof ObjectReference o) {
            String tn = o.referenceType().name();
            if (BOXES.contains(tn)) {
                m.put("type", simple(tn));
                m.put("kind", "primitive");
                m.put("value", primitive((PrimitiveValue) o.getValue(o.referenceType().fieldByName("value"))));
            } else {
                m.put("type", simple(tn));
                m.put("kind", "object");
                m.put("ref", remember(o));
                if (o.referenceType() instanceof ClassType ct && ct.isEnum()) {
                    Field nameField = enumNameField(ct);
                    if (nameField != null && o.getValue(nameField) instanceof StringReference ns) m.put("value", ns.value());
                }
            }
        } else {
            m.put("type", simple(declaredType));
            m.put("kind", "object");
        }
        return m;
    }

    private static Field enumNameField(ClassType ct) {
        for (ClassType c = ct; c != null; c = c.superclass()) {
            if (c.name().equals("java.lang.Enum")) return c.fieldByName("name");
        }
        return null;
    }

    private long remember(ObjectReference o) {
        refs.put(o.uniqueID(), o);
        return o.uniqueID();
    }

    private static String primitive(PrimitiveValue v) {
        if (v instanceof CharValue c) return quote(String.valueOf(c.charValue()), '\'');
        if (v instanceof BooleanValue b) return String.valueOf(b.booleanValue());
        if (v instanceof ByteValue b) return String.valueOf(b.byteValue());
        if (v instanceof ShortValue s) return String.valueOf(s.shortValue());
        if (v instanceof IntegerValue i) return String.valueOf(i.intValue());
        if (v instanceof LongValue l) return String.valueOf(l.longValue());
        if (v instanceof FloatValue f) return String.valueOf(f.floatValue());
        if (v instanceof DoubleValue d) return String.valueOf(d.doubleValue());
        return v.toString();
    }

    /** Java literal with the given quote character, escapes like Java source. */
    static String quote(String s, char q) {
        StringBuilder b = new StringBuilder().append(q);
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '\\' -> b.append("\\\\");
                case '\n' -> b.append("\\n");
                case '\r' -> b.append("\\r");
                case '\t' -> b.append("\\t");
                case '\b' -> b.append("\\b");
                case '\f' -> b.append("\\f");
                default -> {
                    if (c == q) b.append('\\').append(c);
                    else if (c < 0x20 || c == 0x7f) b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
                }
            }
        }
        return b.append(q).toString();
    }

    /** Simple name: package and outer classes removed; array brackets kept. */
    static String simple(String type) {
        int br = type.indexOf('[');
        String base = br < 0 ? type : type.substring(0, br);
        String rest = br < 0 ? "" : type.substring(br);
        int dot = Math.max(base.lastIndexOf('.'), base.lastIndexOf('$'));
        return base.substring(dot + 1) + rest;
    }

    private static Map<String, Object> event(String name) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("event", name);
        return m;
    }
}
