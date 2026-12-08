package at.jide.bench;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Tiny JSON reader/writer (no dependencies: the agent sits on the student's class path).
 * Parsed values: Map (LinkedHashMap), List, String, Long (integers), Double, Boolean, null.
 */
final class Json {
    private Json() {}

    static final class ParseException extends RuntimeException {
        ParseException(String message) {
            super(message);
        }
    }

    // ---------- reader ----------

    static Object parse(String text) {
        Reader r = new Reader(text);
        r.skipWs();
        Object v = r.value();
        r.skipWs();
        if (r.pos != text.length()) throw new ParseException(Msg.t("Unerwartete Zeichen nach dem JSON-Wert.", "Unexpected characters after the JSON value."));
        return v;
    }

    private static final class Reader {
        final String s;
        int pos;

        Reader(String s) {
            this.s = s;
        }

        void skipWs() {
            while (pos < s.length()) {
                char c = s.charAt(pos);
                if (c == ' ' || c == '\t' || c == '\n' || c == '\r') pos++;
                else break;
            }
        }

        Object value() {
            if (pos >= s.length()) throw new ParseException(Msg.t("Unerwartetes Ende des JSON-Texts.", "Unexpected end of the JSON text."));
            char c = s.charAt(pos);
            switch (c) {
                case '{':
                    return object();
                case '[':
                    return array();
                case '"':
                    return string();
                case 't':
                    return literal("true", Boolean.TRUE);
                case 'f':
                    return literal("false", Boolean.FALSE);
                case 'n':
                    return literal("null", null);
                default:
                    if (c == '-' || (c >= '0' && c <= '9')) return number();
                    throw new ParseException(Msg.t("Unerwartetes Zeichen '" + c + "' an Position " + pos + ".", "Unexpected character '" + c + "' at position " + pos + "."));
            }
        }

        Object literal(String word, Object v) {
            if (!s.startsWith(word, pos)) throw new ParseException(Msg.t("Ungültiges JSON bei Position " + pos + ".", "Invalid JSON at position " + pos + "."));
            pos += word.length();
            return v;
        }

        Map<String, Object> object() {
            Map<String, Object> m = new LinkedHashMap<>();
            pos++; // {
            skipWs();
            if (peek() == '}') {
                pos++;
                return m;
            }
            while (true) {
                skipWs();
                if (peek() != '"') throw new ParseException(Msg.t("Objektschlüssel erwartet bei Position " + pos + ".", "Object key expected at position " + pos + "."));
                String k = string();
                skipWs();
                if (peek() != ':') throw new ParseException(Msg.t("':' erwartet bei Position " + pos + ".", "':' expected at position " + pos + "."));
                pos++;
                skipWs();
                m.put(k, value());
                skipWs();
                char c = peek();
                pos++;
                if (c == '}') return m;
                if (c != ',') throw new ParseException(Msg.t("',' oder '}' erwartet bei Position " + (pos - 1) + ".", "',' or '}' expected at position " + (pos - 1) + "."));
            }
        }

        List<Object> array() {
            List<Object> l = new ArrayList<>();
            pos++; // [
            skipWs();
            if (peek() == ']') {
                pos++;
                return l;
            }
            while (true) {
                skipWs();
                l.add(value());
                skipWs();
                char c = peek();
                pos++;
                if (c == ']') return l;
                if (c != ',') throw new ParseException(Msg.t("',' oder ']' erwartet bei Position " + (pos - 1) + ".", "',' or ']' expected at position " + (pos - 1) + "."));
            }
        }

        char peek() {
            if (pos >= s.length()) throw new ParseException(Msg.t("Unerwartetes Ende des JSON-Texts.", "Unexpected end of the JSON text."));
            return s.charAt(pos);
        }

        String string() {
            pos++; // opening quote
            StringBuilder b = new StringBuilder();
            while (true) {
                if (pos >= s.length()) throw new ParseException(Msg.t("Zeichenkette nicht beendet.", "String is not terminated."));
                char c = s.charAt(pos++);
                if (c == '"') return b.toString();
                if (c != '\\') {
                    b.append(c);
                    continue;
                }
                if (pos >= s.length()) throw new ParseException(Msg.t("Zeichenkette nicht beendet.", "String is not terminated."));
                char e = s.charAt(pos++);
                switch (e) {
                    case '"' -> b.append('"');
                    case '\\' -> b.append('\\');
                    case '/' -> b.append('/');
                    case 'b' -> b.append('\b');
                    case 'f' -> b.append('\f');
                    case 'n' -> b.append('\n');
                    case 'r' -> b.append('\r');
                    case 't' -> b.append('\t');
                    case 'u' -> {
                        if (pos + 4 > s.length()) throw new ParseException(Msg.t("Ungültiges \\u-Escape.", "Invalid \\u escape."));
                        try {
                            b.append((char) Integer.parseInt(s.substring(pos, pos + 4), 16));
                        } catch (NumberFormatException ex) {
                            throw new ParseException(Msg.t("Ungültiges \\u-Escape.", "Invalid \\u escape."));
                        }
                        pos += 4;
                    }
                    default -> throw new ParseException(Msg.t("Ungültiges Escape '\\" + e + "'.", "Invalid escape '\\" + e + "'."));
                }
            }
        }

        Object number() {
            int start = pos;
            if (peek() == '-') pos++;
            while (pos < s.length() && "0123456789+-.eE".indexOf(s.charAt(pos)) >= 0) pos++;
            String t = s.substring(start, pos);
            try {
                if (t.indexOf('.') < 0 && t.indexOf('e') < 0 && t.indexOf('E') < 0) return Long.parseLong(t);
                return Double.parseDouble(t);
            } catch (NumberFormatException ex) {
                throw new ParseException(Msg.t("Ungültige Zahl '" + t + "'.", "Invalid number '" + t + "'."));
            }
        }
    }

    // ---------- writer ----------

    static String write(Object v) {
        StringBuilder b = new StringBuilder();
        write(b, v);
        return b.toString();
    }

    @SuppressWarnings("unchecked")
    private static void write(StringBuilder b, Object v) {
        if (v == null) {
            b.append("null");
        } else if (v instanceof String s) {
            quote(b, s);
        } else if (v instanceof Boolean || v instanceof Integer || v instanceof Long) {
            b.append(v);
        } else if (v instanceof Double d) {
            b.append(d.isNaN() || d.isInfinite() ? "null" : d.toString());
        } else if (v instanceof Map<?, ?> m) {
            b.append('{');
            boolean first = true;
            for (Map.Entry<String, Object> e : ((Map<String, Object>) m).entrySet()) {
                if (!first) b.append(',');
                first = false;
                quote(b, e.getKey());
                b.append(':');
                write(b, e.getValue());
            }
            b.append('}');
        } else if (v instanceof List<?> l) {
            b.append('[');
            for (int i = 0; i < l.size(); i++) {
                if (i > 0) b.append(',');
                write(b, l.get(i));
            }
            b.append(']');
        } else {
            throw new IllegalArgumentException("Nicht serialisierbar: " + v.getClass());
        }
    }

    private static void quote(StringBuilder b, String s) {
        b.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> b.append("\\\"");
                case '\\' -> b.append("\\\\");
                case '\n' -> b.append("\\n");
                case '\r' -> b.append("\\r");
                case '\t' -> b.append("\\t");
                default -> {
                    // U+2028/2029 are escaped too: Node's readline treats them as line breaks.
                    if (c < 0x20 || c == ' ' || c == ' ') b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
                }
            }
        }
        b.append('"');
    }
}
