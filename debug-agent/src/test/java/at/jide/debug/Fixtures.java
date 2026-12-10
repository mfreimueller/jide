package at.jide.debug;

/** Fixture programs; the line numbers in the tests refer to these texts (line 1 = first line). */
final class Fixtures {
    private Fixtures() {}

    /** Classic program with a static helper. */
    static final String CALC = """
            public class Calc {
                static int add(int a, int b) {
                    int sum = a + b;
                    return sum;
                }
                public static void main(String[] args) {
                    int x = 5;
                    // a comment line
                    int y = 7;
                    int result = add(x, y);
                    System.out.println("result=" + result);
                    System.out.println("done");
                }
            }
            """;

    /** Comment before the first statement, blank line between methods. */
    static final String GAP = """
            public class Gap {
                static int one() {
                    // first comment
                    return 1;
                }

                static int two() {
                    return 2;
                }
                public static void main(String[] args) {
                    System.out.println(one() + two());
                }
            }
            """;

    /** Objects, arrays, strings, null, boxed values. */
    static final String VARS = """
            public class Vars {
                static class Base { protected int id = 42; }
                static class Item extends Base {
                    private String name; private double price; Item next;
                    Item(String name, double price) { this.name = name; this.price = price; }
                }
                int counter = 3;
                void show(Item it, int[] data, String text, char c, boolean flag, Item none, Integer boxed) {
                    double d = it.price;
                    System.out.println(d);
                }
                public static void main(String[] args) {
                    Item it = new Item("Apfel", 1.5);
                    int[] data = new int[130];
                    for (int i = 0; i < data.length; i++) data[i] = i;
                    new Vars().show(it, data, "a\\"b\\n", 'x', true, null, 77);
                }
            }
            """;

    /** The student's part of an exercise (implicit class), 7 lines. */
    static final String SUMME_STUDENT = """
            int addiere(int x, int y) {
                int ergebnis = x + y;
                return ergebnis;
            }
            int mal(int x, int y) {
                return x * y;
            }
            """;

    /** The hidden harness, appended after the student's 7 lines. */
    static final String SUMME_HARNESS = """
            void main() {
                int a = addiere(1, 2);
                int b = mal(a, 4);
                System.out.println(b);
            }
            """;

    /** Never ends until killed. */
    static final String LOOP = """
            public class Loop {
                public static void main(String[] args) throws Exception {
                    int n = 0;
                    while (true) {
                        n++;
                        Thread.sleep(20);
                    }
                }
            }
            """;

    /** Scopes: a finished loop, a local in a later if block, a long string. */
    static final String SCOPE = """
            public class Scope {
                public static void main(String[] args) {
                    int x = 1;
                    for (int i = 0; i < 2; i++) {
                        x += i;
                    }
                    int ergebnis = x + 1;
                    if (ergebnis > 0) {
                        String drin = "a" + ergebnis;
                        System.out.println(drin);
                    }
                    String lang = "x".repeat(3000);
                    System.out.println(lang);
                }
            }
            """;
}
