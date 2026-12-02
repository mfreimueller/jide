package at.jide.bench;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import javax.tools.JavaCompiler;
import javax.tools.ToolProvider;

/** Student-like sources, compiled with javax.tools into a temp directory (default package, real file names). */
final class Fixtures {
    static final Map<String, String> SOURCES = Map.of(
            "Konto.java", """
                    public class Konto {
                        private static int anzahl = 0;
                        private String inhaber;
                        protected double stand;
                        private final boolean aktiv = true;
                        private char typ = 'K';
                        private Konto partner;

                        public Konto(String inhaber) {
                            this(inhaber, 0);
                        }

                        public Konto(String inhaber, double stand) {
                            this.inhaber = inhaber;
                            this.stand = stand;
                            anzahl++;
                        }

                        public void einzahlen(double betrag) {
                            if (betrag <= 0) {
                                throw new IllegalArgumentException("Betrag muss positiv sein");
                            }
                            stand += betrag;
                        }

                        public void abheben(double betrag) {
                            if (betrag > stand) throw new IllegalStateException("Zu wenig Geld");
                            stand -= betrag;
                        }

                        public double getStand() { return stand; }
                        public String getInhaber() { return inhaber; }
                        public char getTyp() { return typ; }
                        public boolean istAktiv() { return aktiv; }
                        public static int getAnzahl() { return anzahl; }
                        public static double verdopple(double x) { return x * 2; }
                        public static long summe(long a, long b) { return a + b; }
                        public int[] zahlen() { return new int[] {1, 2, 3}; }
                        public String[] namen() { return new String[] {"a", null}; }
                        public Konto kopie() { return new Konto(inhaber, stand); }
                        public boolean hatMehrAls(Konto k) { return stand > k.stand; }
                        public void verbinde(Konto k) { partner = k; }
                        public String text(Object o) { return "obj:" + o; }
                        public String zeichen(char c) { return "c" + c; }
                        public String sag(String s, int n) { return s.repeat(n); }
                        public String nichts() { return null; }
                        public void drucke() {
                            System.out.println("Konto von " + inhaber);
                            System.err.println("Fehlerausgabe");
                        }
                        public void aufrufTief() { tief(0); }
                        private void tief(int n) { tief(n + 1); }
                        public void werfeAusAnderer() { Helfer.werfen(); }
                    }
                    """,
            "Girokonto.java", """
                    public class Girokonto extends Konto {
                        private double dispo;

                        public Girokonto(String inhaber, double stand, double dispo) {
                            super(inhaber, stand);
                            this.dispo = dispo;
                        }

                        @Override
                        public void abheben(double betrag) {
                            if (betrag > stand + dispo) throw new IllegalStateException("Dispo überschritten");
                            stand -= betrag;
                        }
                    }
                    """,
            "Bank.java", """
                    import java.util.ArrayList;

                    public class Bank {
                        private ArrayList<Konto> konten = new ArrayList<>();
                        public void add(Konto k) { konten.add(k); }
                        public Konto getKonto(int i) { return konten.get(i); }
                        public ArrayList<Konto> getKonten() { return konten; }
                    }
                    """,
            "Helfer.java", """
                    public class Helfer {
                        public static void werfen() {
                            throw new UnsupportedOperationException("von Helfer");
                        }
                    }
                    """,
            "Eingabe.java", """
                    import java.util.Scanner;

                    public class Eingabe {
                        public static String frage() {
                            Scanner sc = new Scanner(System.in);
                            System.out.println("Name?");
                            return "Hallo " + sc.nextLine();
                        }
                        public static void beenden() { System.exit(3); }
                        public static void warte() throws InterruptedException { Thread.sleep(1500); }
                        public static int fuenf() { return 5; }
                    }
                    """,
            "Kaputt.java", """
                    public class Kaputt {
                        static int v = Integer.parseInt("x");
                        public static int get() { return v; }
                    }
                    """,
            "Abstrakt.java", """
                    public abstract class Abstrakt { }
                    """);

    static int lineOf(String file, String needle) {
        String[] lines = SOURCES.get(file).split("\n");
        for (int i = 0; i < lines.length; i++) if (lines[i].contains(needle)) return i + 1;
        throw new IllegalArgumentException(needle);
    }

    static Path compile(Path dir) throws IOException {
        JavaCompiler jc = ToolProvider.getSystemJavaCompiler();
        List<String> args = new ArrayList<>(List.of("-d", dir.toString(), "-g"));
        for (var e : SOURCES.entrySet()) {
            Path p = dir.resolve("src").resolve(e.getKey());
            Files.createDirectories(p.getParent());
            Files.writeString(p, e.getValue());
            args.add(p.toString());
        }
        int rc = jc.run(null, null, null, args.toArray(new String[0]));
        if (rc != 0) throw new IllegalStateException("fixture compile failed");
        return dir;
    }
}
