package at.jide.bench;

import java.util.LinkedHashMap;
import java.util.Map;

/** An error answered to the app: {@code {id, ok:false, error:<code>, message:<German text>, ...}}. */
final class BenchError extends RuntimeException {
    final String code;
    final transient Map<String, Object> extra = new LinkedHashMap<>();

    BenchError(String code, String message) {
        super(message);
        this.code = code;
    }

    static BenchError badRequest(String message) {
        return new BenchError("bad_request", "Ungültige Anfrage: " + message);
    }

    static BenchError notFound(String message) {
        return new BenchError("not_found", message);
    }

    static BenchError argument(String message) {
        return new BenchError("argument", message);
    }
}
