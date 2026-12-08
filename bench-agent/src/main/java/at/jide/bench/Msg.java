package at.jide.bench;

/**
 * Language of the texts the agent sends to the app (German or English). Set from the system property
 * {@code jide.lang} at start and from the optional {@code "lang"} field of every request (so a language switch
 * in the app applies to a running bench). Calls run one at a time, so a plain static is enough.
 */
final class Msg {
    private static volatile boolean english = "en".equals(System.getProperty("jide.lang"));

    private Msg() {}

    /** Takes over the {@code lang} of a request ({@code "de"} or {@code "en"}); anything else keeps the current one. */
    static void setLang(Object lang) {
        if ("en".equals(lang)) english = true;
        else if ("de".equals(lang)) english = false;
    }

    /** The German or the English text, depending on the current language. */
    static String t(String de, String en) {
        return english ? en : de;
    }
}
