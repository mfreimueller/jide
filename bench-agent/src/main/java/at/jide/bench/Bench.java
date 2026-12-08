package at.jide.bench;

import java.lang.reflect.Array;
import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.util.ArrayList;
import java.util.Collection;
import java.util.IdentityHashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;

/** The operations of the bench agent (reflection on the student's classes). Only the worker thread calls this. */
final class Bench {
    private final Set<String> studentFiles;
    private final Map<Integer, Object> handles = new LinkedHashMap<>();
    private final IdentityHashMap<Object, Integer> refs = new IdentityHashMap<>();
    private int nextRef = 1;

    Bench(Set<String> studentFiles) {
        this.studentFiles = studentFiles;
    }

    // ---------- dispatch ----------

    /** Executes one request and returns the response body (without id/ok). Throws BenchError for errors. */
    Map<String, Object> handle(Map<String, Object> req) {
        Object op = req.get("op");
        if (!(op instanceof String name)) throw BenchError.badRequest(Msg.t("'op' fehlt.", "'op' is missing."));
        try {
            return switch (name) {
                case "new" -> doNew(req);
                case "call" -> doCall(req);
                case "inspect" -> doInspect(req);
                case "statics" -> doStatics(req);
                case "release" -> doRelease(req);
                default -> throw BenchError.badRequest(Msg.t("Unbekannte Operation: '" + name + "'.", "Unknown operation: '" + name + "'."));
            };
        } catch (BenchError e) {
            throw e;
        } catch (InvocationTargetException e) {
            throw mapException(e.getCause() != null ? e.getCause() : e);
        } catch (ClassNotFoundException e) {
            throw BenchError.notFound(Msg.t("Die Klasse '" + e.getMessage() + "' wurde nicht gefunden. Wurde das Projekt übersetzt?", "The class '" + e.getMessage() + "' was not found. Was the project compiled?"));
        } catch (Throwable t) {
            // exceptions of the student's static initialisers, StackOverflowError, LinkageError ...
            throw mapException(t);
        }
    }

    // ---------- ops ----------

    private Map<String, Object> doNew(Map<String, Object> req) throws Exception {
        Class<?> c = loadClass(str(req, "class"));
        if (c.isInterface() || Modifier.isAbstract(c.getModifiers())) {
            throw BenchError.argument(Msg.t("Von " + (c.isInterface() ? "dem Interface " : "der abstrakten Klasse ")
                    + c.getSimpleName() + " kann kein Objekt erzeugt werden.",
                    "Cannot create an object of the " + (c.isInterface() ? "interface " : "abstract class ")
                    + c.getSimpleName() + "."));
        }
        List<String> types = strList(req, "paramTypes");
        Constructor<?> ctor = null;
        for (Constructor<?> k : c.getDeclaredConstructors()) {
            if (k.isSynthetic()) continue;
            if (sameSignature(k.getParameterTypes(), types)) {
                ctor = k;
                break;
            }
        }
        if (ctor == null) {
            throw BenchError.notFound(Msg.t("Der Konstruktor " + c.getSimpleName() + "(" + String.join(", ", types)
                    + ") wurde in der Klasse " + c.getSimpleName() + " nicht gefunden.",
                    "The constructor " + c.getSimpleName() + "(" + String.join(", ", types)
                    + ") was not found in the class " + c.getSimpleName() + "."));
        }
        Object[] args = convertArgs(req, ctor.getParameterTypes(), types);
        trySetAccessible(ctor);
        Object o = ctor.newInstance(args);
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("value", encode(o));
        return r;
    }

    private Map<String, Object> doCall(Map<String, Object> req) throws Exception {
        String method = str(req, "method");
        List<String> types = strList(req, "paramTypes");
        Object target = null;
        Class<?> c;
        if (req.get("ref") != null) {
            target = lookup(req.get("ref"));
            c = target.getClass();
        } else {
            c = loadClass(str(req, "class"));
        }
        Method m = findMethod(c, method, types);
        if (m == null) {
            throw BenchError.notFound(Msg.t("Die Methode " + method + "(" + String.join(", ", types) + ") wurde in der Klasse "
                    + c.getSimpleName() + " nicht gefunden.",
                    "The method " + method + "(" + String.join(", ", types) + ") was not found in the class "
                    + c.getSimpleName() + "."));
        }
        boolean isStatic = Modifier.isStatic(m.getModifiers());
        if (target == null && !isStatic) {
            throw BenchError.argument(Msg.t("Die Methode " + method + " ist nicht statisch. Dafür wird ein Objekt gebraucht.", "The method " + method + " is not static. An object is needed for it."));
        }
        Object[] args = convertArgs(req, m.getParameterTypes(), types);
        trySetAccessible(m);
        Object result = m.invoke(isStatic ? null : target, args);
        Map<String, Object> r = new LinkedHashMap<>();
        if (m.getReturnType() != void.class) r.put("value", encode(result));
        return r;
    }

    private Map<String, Object> doInspect(Map<String, Object> req) {
        Object o = lookup(req.get("ref"));
        Class<?> c = o.getClass();
        List<Object> fields = new ArrayList<>();
        if (c.isArray()) {
            int n = Array.getLength(o);
            String ct = typeName(c.getComponentType());
            for (int i = 0; i < n; i++) fields.add(field(ct, "[" + i + "]", Array.get(o, i), c.getSimpleName()));
        } else {
            // class first, then its superclasses (Object has no fields)
            for (Class<?> k = c; k != null && k != Object.class; k = k.getSuperclass()) {
                for (Field f : k.getDeclaredFields()) {
                    if (f.isSynthetic() || Modifier.isStatic(f.getModifiers())) continue;
                    Map<String, Object> e = readField(f, o);
                    if (e != null) fields.add(e);
                }
            }
            // JDK collections/maps: their private fields are not accessible, so list the contents instead
            if (c.getModule().isNamed()) {
                if (o instanceof Collection<?> col) {
                    int i = 0;
                    for (Object el : col) fields.add(field("Object", "[" + i++ + "]", el, c.getSimpleName()));
                } else if (o instanceof Map<?, ?> map) {
                    for (Map.Entry<?, ?> en : map.entrySet()) {
                        fields.add(field("Object", "[" + keyText(en.getKey()) + "]", en.getValue(), c.getSimpleName()));
                    }
                }
            }
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("className", className(c));
        r.put("fields", fields);
        return r;
    }

    private Map<String, Object> doStatics(Map<String, Object> req) throws Exception {
        Class<?> c = loadClass(str(req, "class"));
        List<Object> fields = new ArrayList<>();
        for (Class<?> k = c; k != null && k != Object.class; k = k.getSuperclass()) {
            for (Field f : k.getDeclaredFields()) {
                if (f.isSynthetic() || !Modifier.isStatic(f.getModifiers())) continue;
                Map<String, Object> e = readField(f, null);
                if (e != null) fields.add(e);
            }
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("className", className(c));
        r.put("fields", fields);
        return r;
    }

    private Map<String, Object> doRelease(Map<String, Object> req) {
        Object list = req.get("refs");
        if (!(list instanceof List<?> l)) throw BenchError.badRequest(Msg.t("'refs' (Liste) fehlt.", "'refs' (list) is missing."));
        int n = 0;
        for (Object x : l) {
            if (!(x instanceof Number num)) throw BenchError.badRequest(Msg.t("'refs' darf nur Zahlen enthalten.", "'refs' may only contain numbers."));
            Object o = handles.remove(num.intValue());
            if (o != null) {
                refs.remove(o);
                n++;
            }
        }
        Map<String, Object> r = new LinkedHashMap<>();
        r.put("released", (long) n);
        return r;
    }

    // ---------- values ----------

    /** A value as seen by the app: {kind:"value"|"null"|"ref", ...}. */
    Map<String, Object> encode(Object v) {
        Map<String, Object> m = new LinkedHashMap<>();
        if (v == null) {
            m.put("kind", "null");
            m.put("text", "null");
        } else if (v instanceof String s) {
            m.put("kind", "value");
            m.put("type", "String");
            m.put("text", literal(s, '"'));
        } else if (v instanceof Character c) {
            m.put("kind", "value");
            m.put("type", "char");
            m.put("text", literal(String.valueOf(c), '\''));
        } else if (v instanceof Boolean || v instanceof Integer || v instanceof Long || v instanceof Double
                || v instanceof Float || v instanceof Short || v instanceof Byte) {
            m.put("kind", "value");
            m.put("type", primitiveName(v.getClass()));
            m.put("text", String.valueOf(v));
        } else {
            Integer ref = refs.get(v);
            if (ref == null) {
                ref = nextRef++;
                refs.put(v, ref);
                handles.put(ref, v);
            }
            m.put("kind", "ref");
            m.put("ref", (long) ref);
            m.put("className", className(v.getClass()));
        }
        return m;
    }

    private static String literal(String s, char quote) {
        StringBuilder b = new StringBuilder().append(quote);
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
                    if (c == quote) b.append('\\').append(c);
                    else if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
                }
            }
        }
        return b.append(quote).toString();
    }

    private static String primitiveName(Class<?> boxed) {
        if (boxed == Integer.class) return "int";
        if (boxed == Long.class) return "long";
        if (boxed == Double.class) return "double";
        if (boxed == Float.class) return "float";
        if (boxed == Boolean.class) return "boolean";
        if (boxed == Short.class) return "short";
        if (boxed == Byte.class) return "byte";
        return "char";
    }

    private static String className(Class<?> c) {
        String s = c.getSimpleName();
        return s.isEmpty() ? c.getName() : s;
    }

    private static final Pattern PACKAGE_PREFIX = Pattern.compile("\\b(?:[A-Za-z_$][\\w$]*\\.)+");

    /** Declared type with simple names and generics, e.g. {@code ArrayList<Konto>}. */
    private static String typeName(java.lang.reflect.Type t) {
        return PACKAGE_PREFIX.matcher(t.getTypeName()).replaceAll("");
    }

    private Map<String, Object> field(String type, String name, Object value, String declaring) {
        Map<String, Object> e = new LinkedHashMap<>();
        e.put("type", type);
        e.put("name", name);
        e.put("value", encode(value));
        e.put("declaringClass", declaring);
        return e;
    }

    private Map<String, Object> readField(Field f, Object o) {
        try {
            f.setAccessible(true);
            return field(typeName(f.getGenericType()), f.getName(), f.get(o), className(f.getDeclaringClass()));
        } catch (RuntimeException | IllegalAccessException ex) {
            return null; // not accessible (JDK internals): skipped
        }
    }

    private String keyText(Object k) {
        if (k == null) return "null";
        if (k instanceof String || k instanceof Character || k instanceof Number || k instanceof Boolean) {
            return String.valueOf(encode(k).get("text"));
        }
        return className(k.getClass());
    }

    // ---------- lookup & matching ----------

    private Object lookup(Object ref) {
        if (!(ref instanceof Number n)) throw BenchError.badRequest(Msg.t("'ref' fehlt.", "'ref' is missing."));
        Object o = handles.get(n.intValue());
        if (o == null) throw BenchError.notFound(Msg.t("Das Objekt #" + n.intValue() + " gibt es nicht (mehr).", "The object #" + n.intValue() + " does not exist (any more)."));
        return o;
    }

    private static Class<?> loadClass(String name) throws ClassNotFoundException {
        return Class.forName(name, true, ClassLoader.getSystemClassLoader());
    }

    private static String str(Map<String, Object> req, String key) {
        Object v = req.get(key);
        if (!(v instanceof String s) || s.isEmpty()) throw BenchError.badRequest(Msg.t("'" + key + "' fehlt.", "'" + key + "' is missing."));
        return s;
    }

    private static List<String> strList(Map<String, Object> req, String key) {
        Object v = req.get(key);
        if (v == null) return List.of();
        if (!(v instanceof List<?> l)) throw BenchError.badRequest(Msg.t("'" + key + "' muss eine Liste sein.", "'" + key + "' must be a list."));
        List<String> out = new ArrayList<>();
        for (Object x : l) {
            if (!(x instanceof String s)) throw BenchError.badRequest(Msg.t("'" + key + "' darf nur Zeichenketten enthalten.", "'" + key + "' may only contain strings."));
            out.add(s);
        }
        return out;
    }

    /** Removes generics (also nested) and spaces; varargs {@code T...} becomes {@code T[]}. */
    static String normalize(String t) {
        StringBuilder b = new StringBuilder();
        int depth = 0;
        for (int i = 0; i < t.length(); i++) {
            char c = t.charAt(i);
            if (c == '<') depth++;
            else if (c == '>') depth--;
            else if (depth == 0 && !Character.isWhitespace(c)) b.append(c);
        }
        String s = b.toString();
        return s.endsWith("...") ? s.substring(0, s.length() - 3) + "[]" : s;
    }

    static boolean typeMatches(Class<?> c, String given) {
        String t = normalize(given);
        String full = c.getTypeName().replace('$', '.');
        return t.equals(c.getSimpleName()) || t.equals(full) || full.endsWith("." + t);
    }

    private static boolean sameSignature(Class<?>[] params, List<String> types) {
        if (params.length != types.size()) return false;
        for (int i = 0; i < params.length; i++) if (!typeMatches(params[i], types.get(i))) return false;
        return true;
    }

    private static Method findMethod(Class<?> c, String name, List<String> types) {
        for (Class<?> k = c; k != null; k = k.getSuperclass()) {
            for (Method m : k.getDeclaredMethods()) {
                if (m.getName().equals(name) && !m.isBridge() && !m.isSynthetic()
                        && sameSignature(m.getParameterTypes(), types)) return m;
            }
        }
        // default methods of interfaces
        for (Class<?> k = c; k != null; k = k.getSuperclass()) {
            for (Class<?> i : k.getInterfaces()) {
                Method m = findInInterface(i, name, types);
                if (m != null) return m;
            }
        }
        return null;
    }

    private static Method findInInterface(Class<?> i, String name, List<String> types) {
        for (Method m : i.getDeclaredMethods()) {
            if (m.getName().equals(name) && !m.isSynthetic() && sameSignature(m.getParameterTypes(), types)) return m;
        }
        for (Class<?> s : i.getInterfaces()) {
            Method m = findInInterface(s, name, types);
            if (m != null) return m;
        }
        return null;
    }

    private static void trySetAccessible(java.lang.reflect.AccessibleObject a) {
        try {
            a.setAccessible(true);
        } catch (RuntimeException ignored) {
            // JDK class in a named module: public members still work without it
        }
    }

    // ---------- arguments ----------

    private Object[] convertArgs(Map<String, Object> req, Class<?>[] params, List<String> types) {
        Object a = req.get("args");
        List<?> args = a == null ? List.of() : a instanceof List<?> l ? l : null;
        if (args == null) throw BenchError.badRequest(Msg.t("'args' muss eine Liste sein.", "'args' must be a list."));
        if (args.size() != params.length) {
            throw BenchError.argument(Msg.t("Es werden " + params.length + " Argument(e) erwartet, übergeben wurden " + args.size() + ".", params.length + " argument(s) expected, but " + args.size() + " given."));
        }
        List<String> names = req.get("paramNames") instanceof List<?> pn ? strListOrEmpty(pn) : List.of();
        Object[] out = new Object[params.length];
        for (int i = 0; i < params.length; i++) {
            if (!(args.get(i) instanceof Map<?, ?> arg)) throw BenchError.badRequest(Msg.t("Argument " + (i + 1) + " ist kein Objekt.", "Argument " + (i + 1) + " is not an object."));
            @SuppressWarnings("unchecked")
            Map<String, Object> typed = (Map<String, Object>) arg;
            String who = "Parameter " + (i + 1) + (i < names.size() ? " '" + names.get(i) + "'" : "") + " (" + typeName(params[i]) + ")";
            out[i] = convert(typed, params[i], who);
        }
        return out;
    }

    private static List<String> strListOrEmpty(List<?> l) {
        List<String> out = new ArrayList<>();
        for (Object x : l) out.add(String.valueOf(x));
        return out;
    }

    private Object convert(Map<String, Object> arg, Class<?> p, String who) {
        Object kindObj = arg.get("kind");
        if (!(kindObj instanceof String kind)) throw BenchError.badRequest(who + Msg.t(": 'kind' fehlt.", ": 'kind' is missing."));
        Object raw = arg.get("value");
        Object natural;
        String kindText;
        switch (kind) {
            case "int" -> {
                natural = (int) integral(raw, Integer.MIN_VALUE, Integer.MAX_VALUE, who);
                kindText = Msg.t("ein int", "an int");
            }
            case "long" -> {
                natural = integral(raw, Long.MIN_VALUE, Long.MAX_VALUE, who);
                kindText = Msg.t("ein long", "a long");
            }
            case "double" -> {
                natural = decimal(raw, who);
                kindText = Msg.t("ein double", "a double");
            }
            case "float" -> {
                natural = (float) decimal(raw, who);
                kindText = Msg.t("ein float", "a float");
            }
            case "boolean" -> {
                if (!(raw instanceof Boolean)) throw BenchError.badRequest(who + Msg.t(": 'value' muss true oder false sein.", ": 'value' must be true or false."));
                natural = raw;
                kindText = Msg.t("ein boolean", "a boolean");
            }
            case "char" -> {
                if (!(raw instanceof String s) || s.length() != 1) throw BenchError.badRequest(who + Msg.t(": 'value' muss genau ein Zeichen sein.", ": 'value' must be exactly one character."));
                natural = s.charAt(0);
                kindText = Msg.t("ein char", "a char");
            }
            case "string" -> {
                if (!(raw instanceof String)) throw BenchError.badRequest(who + Msg.t(": 'value' muss ein Text sein.", ": 'value' must be a string."));
                natural = raw;
                kindText = Msg.t("ein String", "a String");
            }
            case "null" -> {
                if (p.isPrimitive()) throw BenchError.argument(who + Msg.t(": null ist für einen primitiven Typ nicht erlaubt.", ": null is not allowed for a primitive type."));
                return null;
            }
            case "ref" -> {
                Object o = lookup(raw);
                if (!p.isInstance(o)) {
                    throw BenchError.argument(who + Msg.t(": Das Objekt #" + raw + " ist ein " + className(o.getClass())
                            + " und passt nicht zum Typ " + typeName(p) + ".",
                            ": The object #" + raw + " is a " + className(o.getClass())
                            + " and does not match the type " + typeName(p) + "."));
                }
                return o;
            }
            default -> throw BenchError.badRequest(who + Msg.t(": unbekannte Art '" + kind + "'.", ": unknown kind '" + kind + "'."));
        }
        Object converted = p.isPrimitive() ? widenToPrimitive(natural, p) : p.isInstance(natural) ? natural : null;
        if (converted == null) throw BenchError.argument(who + Msg.t(": Erwartet wird " + typeName(p) + ", übergeben wurde aber " + kindText + ".",
                ": " + typeName(p) + " expected, but " + kindText + " was given."));
        return converted;
    }

    private static long integral(Object raw, long min, long max, String who) {
        long v;
        if (raw instanceof Long l) v = l;
        else if (raw instanceof String s) {
            try {
                v = Long.parseLong(s.trim());
            } catch (NumberFormatException e) {
                throw BenchError.badRequest(who + Msg.t(": '" + s + "' ist keine ganze Zahl.", ": '" + s + "' is not an integer."));
            }
        } else throw BenchError.badRequest(who + Msg.t(": 'value' muss eine ganze Zahl sein.", ": 'value' must be an integer."));
        if (v < min || v > max) throw BenchError.argument(who + Msg.t(": Die Zahl " + v + " ist zu groß oder zu klein.", ": The number " + v + " is too large or too small."));
        return v;
    }

    private static double decimal(Object raw, String who) {
        if (raw instanceof Number n) return n.doubleValue();
        if (raw instanceof String s) {
            try {
                return Double.parseDouble(s.trim());
            } catch (NumberFormatException e) {
                throw BenchError.badRequest(who + Msg.t(": '" + s + "' ist keine Zahl.", ": '" + s + "' is not a number."));
            }
        }
        throw BenchError.badRequest(who + Msg.t(": 'value' muss eine Zahl sein.", ": 'value' must be a number."));
    }

    /** Java's widening primitive conversions; returns null when {@code v} does not fit {@code p}. */
    private static Object widenToPrimitive(Object v, Class<?> p) {
        if (p == boolean.class) return v instanceof Boolean ? v : null;
        if (v instanceof Boolean) return null;
        if (p == char.class) return v instanceof Character ? v : null;
        if (p == int.class) return v instanceof Integer ? v : v instanceof Character c ? (Object) (int) c : null;
        boolean integral = v instanceof Character || v instanceof Integer || v instanceof Long;
        long l = v instanceof Character c ? c : v instanceof Number n ? n.longValue() : 0;
        if (p == long.class) return integral ? (Object) l : null;
        if (p == float.class) return integral ? (Object) (float) l : v instanceof Float ? v : null;
        if (p == double.class) {
            if (integral) return (double) l;
            return v instanceof Float f ? (Object) (double) f : v instanceof Double ? v : null;
        }
        return null; // byte/short are not used by the app's literal kinds
    }

    // ---------- exceptions ----------

    private BenchError mapException(Throwable t) {
        while ((t instanceof InvocationTargetException || t instanceof ExceptionInInitializerError) && t.getCause() != null) {
            t = t.getCause();
        }
        BenchError e = new BenchError("exception", t.getMessage() == null ? "" : t.getMessage());
        e.extra.put("exception", t.getClass().getSimpleName());
        e.extra.put("exceptionClass", t.getClass().getName());
        for (StackTraceElement f : t.getStackTrace()) {
            String file = f.getFileName();
            if (file != null && studentFiles.contains(file)) {
                e.extra.put("file", file);
                e.extra.put("line", (long) f.getLineNumber());
                String cn = f.getClassName();
                cn = cn.substring(cn.lastIndexOf('.') + 1).replace('$', '.');
                String mn = f.getMethodName();
                e.extra.put("frameClass", cn);
                e.extra.put("frameMethod", "<init>".equals(mn) ? cn.substring(cn.lastIndexOf('.') + 1) : mn);
                break;
            }
        }
        return e;
    }
}
