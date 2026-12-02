package at.jide.helper;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import com.google.gson.Gson;
import java.io.IOException;
import java.util.List;
import javax.tools.ToolProvider;
import org.junit.jupiter.api.Test;

class OutlinerTest {

    private final Outliner outliner = new Outliner(ToolProvider.getSystemJavaCompiler());

    private Outline outline(SourceFile... files) throws IOException {
        return outliner.outline(List.of(files));
    }

    private static Outline.ClassInfo cls(Outline o, String name) {
        return o.classes().stream().filter(c -> c.name().equals(name)).findFirst().orElseThrow();
    }

    private static final SourceFile KONTO = new SourceFile("Konto.java", """
            public class Konto {
                private double saldo;
                public Konto(double start) { saldo = start; }
                public void einzahlen(double betrag) { saldo += betrag; }
                double getSaldo() { return saldo; }
                private void intern() {}
                public static int zaehler() { return 0; }
            }
            """);
    private static final SourceFile GIRO = new SourceFile("Girokonto.java", """
            public class Girokonto extends Konto implements Verzinsbar {
                public Girokonto() { super(0); }
            }
            """);
    private static final SourceFile VERZ = new SourceFile("Verzinsbar.java", """
            interface Verzinsbar { double zins(); }
            """);

    @Test
    void emptyProject() throws IOException {
        Outline o = outline();
        assertTrue(o.complete());
        assertTrue(o.classes().isEmpty());
    }

    @Test
    void inheritanceAndInterfaces() throws IOException {
        Outline o = outline(KONTO, GIRO, VERZ);
        assertTrue(o.complete());
        Outline.ClassInfo g = cls(o, "Girokonto");
        assertEquals("Konto", g.extendsName());
        assertEquals(List.of("Verzinsbar"), g.implementsNames());
        assertEquals("class", g.kind());
        assertEquals("Girokonto.java", g.file());
        assertEquals(1, g.line());
        assertTrue(g.uses().isEmpty(), "supertypes are not repeated in uses");
        assertEquals("interface", cls(o, "Verzinsbar").kind());
        assertNull(cls(o, "Konto").extendsName());
    }

    @Test
    void jdkSupertypesAreIgnored() throws IOException {
        Outline o = outline(new SourceFile("A.java", "class A extends Thread implements Runnable { public void run() {} }"));
        assertNull(cls(o, "A").extendsName());
        assertTrue(cls(o, "A").implementsNames().isEmpty());
    }

    @Test
    void interfaceExtendsIsReportedAsImplements() throws IOException {
        Outline o = outline(new SourceFile("A.java", "interface A {}\ninterface B extends A {}"));
        assertEquals(List.of("A"), cls(o, "B").implementsNames());
        assertNull(cls(o, "B").extendsName());
    }

    @Test
    void membersExcludePrivateAndKeepStatic() throws IOException {
        Outline.ClassInfo k = cls(outline(KONTO), "Konto");
        assertEquals(1, k.constructors().size());
        assertEquals("Konto", k.constructors().get(0).name());
        assertNull(k.constructors().get(0).returnType());
        assertEquals("start", k.constructors().get(0).params().get(0).name());
        assertEquals("double", k.constructors().get(0).params().get(0).type());
        assertEquals(List.of("einzahlen", "getSaldo", "zaehler"),
                k.methods().stream().map(Outline.Member::name).toList());
        Outline.Member z = k.methods().get(2);
        assertTrue(z.isStatic());
        assertEquals("int", z.returnType());
        assertEquals(7, z.line());
        assertFalse(k.methods().get(0).isStatic());
        assertEquals("void", k.methods().get(0).returnType());
    }

    @Test
    void usesFromFieldParamReturnGenericLocalAndNew() throws IOException {
        Outline o = outline(KONTO, GIRO, VERZ,
                new SourceFile("Bank.java", """
                        import java.util.ArrayList;
                        import java.util.List;
                        public class Bank {
                            private ArrayList<Konto> konten = new ArrayList<>();
                            public void add(Konto k) { konten.add(k); }
                            public Girokonto neu() { return null; }
                            public List<Verzinsbar> alle() { return null; }
                            public void tu() { Object x = new Kunde(); String s = "a"; Kunde[] arr; }
                        }
                        """),
                new SourceFile("Kunde.java", "class Kunde {}"));
        Outline.ClassInfo b = cls(o, "Bank");
        assertEquals(List.of("Konto", "Girokonto", "Verzinsbar", "Kunde"), b.uses());
        Outline.Member add = b.methods().get(0);
        assertEquals("add", add.name());
        assertEquals("Konto", add.params().get(0).type());
        assertEquals("List<Verzinsbar>", b.methods().get(2).returnType());
        assertFalse(b.uses().contains("String"));
        assertFalse(b.uses().contains("ArrayList"));
    }

    @Test
    void selfIsNotUsed() throws IOException {
        Outline o = outline(new SourceFile("A.java", "class A { A next; A copy() { return new A(); } }"));
        assertTrue(cls(o, "A").uses().isEmpty());
    }

    @Test
    void typeTextHasNoPackageAndKeepsArraysAndGenerics() throws IOException {
        Outline o = outline(new SourceFile("A.java",
                "class A { public java.util.List<String> f(int[] a, java.util.Map<String, Integer> m, String... rest) { return null; } }"));
        Outline.Member f = cls(o, "A").methods().get(0);
        assertEquals("List<String>", f.returnType());
        assertEquals("int[]", f.params().get(0).type());
        assertEquals("Map<String, Integer>", f.params().get(1).type());
        assertEquals("String[]", f.params().get(2).type());
    }

    @Test
    void nestedClassesEnumsRecordsAbstract() throws IOException {
        Outline o = outline(new SourceFile("Outer.java", """
                public class Outer {
                    class Inner { void m() {} }
                    static class Hilfe {}
                    enum Farbe { ROT, GRUEN }
                }
                abstract class Form { abstract double flaeche(); }
                record Punkt(int x, int y) {}
                """));
        assertEquals("class", cls(o, "Outer").kind());
        assertFalse(cls(o, "Outer").nested());
        assertTrue(cls(o, "Inner").nested());
        assertEquals("Outer", cls(o, "Inner").outer());
        assertEquals(2, cls(o, "Inner").line());
        assertEquals("enum", cls(o, "Farbe").kind());
        assertEquals("abstract", cls(o, "Form").kind());
        assertEquals("flaeche", cls(o, "Form").methods().get(0).name());
        assertEquals("record", cls(o, "Punkt").kind());
        assertEquals(6, o.classes().size());
    }

    @Test
    void nestedUsesBelongToTheNestedClass() throws IOException {
        Outline o = outline(new SourceFile("A.java", "class A { class N { B b; } }\nclass B {}"));
        assertTrue(cls(o, "A").uses().isEmpty());
        assertEquals(List.of("B"), cls(o, "N").uses());
    }

    @Test
    void syntaxErrorGivesPartialResultAndIncomplete() throws IOException {
        Outline o = outline(KONTO, new SourceFile("Kaputt.java", "class Kaputt {\n  void m() { int x = ; \n}\n"));
        assertFalse(o.complete());
        assertEquals("class", cls(o, "Konto").kind());
        assertEquals("Kaputt", cls(o, "Kaputt").name());
    }

    @Test
    void compactSourceFileGetsFileNameAsClass() throws IOException {
        Outline o = outline(new SourceFile("Maximum.java", "int maximum(int a, int b) {\n    return a;\n}\nvoid main() {}\n"));
        assertTrue(o.complete());
        assertEquals(1, o.classes().size());
        Outline.ClassInfo c = cls(o, "Maximum");
        assertEquals("class", c.kind());
        assertTrue(c.constructors().isEmpty());
        assertEquals(List.of("maximum", "main"), c.methods().stream().map(Outline.Member::name).toList());
    }

    private static List<String> sig(List<Outline.Member> ms) {
        return ms.stream().map(m -> m.name() + "("
                + String.join(",", m.params().stream().map(Outline.Param::type).toList()) + ")").toList();
    }

    @Test
    void classWithoutConstructorGetsDefaultOne() throws IOException {
        Outline o = outline(new SourceFile("A.java", "\nclass A {}\nabstract class B {}\ninterface I {}\nenum E { X }"));
        assertEquals(List.of("A()"), sig(cls(o, "A").constructors()));
        assertEquals(2, cls(o, "A").constructors().get(0).line());
        assertEquals(List.of("B()"), sig(cls(o, "B").constructors()));
        assertTrue(cls(o, "I").constructors().isEmpty());
        assertTrue(cls(o, "E").constructors().isEmpty());
    }

    @Test
    void explicitConstructorSuppressesDefaultOne() throws IOException {
        Outline o = outline(new SourceFile("A.java", "class A { A(int x) {} }\nclass P { private P() {} }"));
        assertEquals(List.of("A(int)"), sig(cls(o, "A").constructors()));
        assertTrue(cls(o, "P").constructors().isEmpty());
    }

    @Test
    void recordWithoutExplicitConstructorHasCanonicalAndAccessors() throws IOException {
        Outline.ClassInfo r = cls(outline(new SourceFile("A.java", "record Punkt(int x, String name) {}")), "Punkt");
        assertEquals(List.of("Punkt(int,String)"), sig(r.constructors()));
        assertEquals("x", r.constructors().get(0).params().get(0).name());
        assertEquals(List.of("x()", "name()"), sig(r.methods()));
        assertEquals("String", r.methods().get(1).returnType());
    }

    @Test
    void recordWithExplicitCanonicalOrCompactConstructorListsItOnce() throws IOException {
        Outline o = outline(new SourceFile("A.java", """
                record A(int x) { A(int x) { this.x = x; } }
                record B(int x) { B { if (x < 0) throw new IllegalArgumentException(); } }
                record C(int x) { C() { this(0); } public int x() { return x; } }
                """));
        assertEquals(List.of("A(int)"), sig(cls(o, "A").constructors()));
        assertEquals(List.of("B(int)"), sig(cls(o, "B").constructors()));
        assertEquals("x", cls(o, "B").constructors().get(0).params().get(0).name());
        assertEquals(List.of("C()", "C(int)"), sig(cls(o, "C").constructors()));
        assertEquals(List.of("x()"), sig(cls(o, "C").methods()));
    }

    @Test
    void typeParametersShadowProjectClasses() throws IOException {
        Outline o = outline(new SourceFile("A.java", """
                class T {}
                class U {}
                class Box<T> { T inhalt; U other; class In { T t; } }
                class M { <U> U id(U u) { return u; } T t; }
                """));
        assertEquals(List.of("U"), cls(o, "Box").uses());
        assertTrue(cls(o, "In").uses().isEmpty());
        assertEquals(List.of("T"), cls(o, "M").uses());
    }

    @Test
    void protocolShape() {
        Protocol p = new Protocol(ToolProvider.getSystemJavaCompiler());
        String json = p.handle(new Gson().toJson(java.util.Map.of("id", 4, "op", "outline", "files",
                List.of(java.util.Map.of("path", "A.java", "content", "class A extends B {}\nclass B { static void f() {} }")))));
        assertTrue(json.contains("\"ok\":true"));
        assertTrue(json.contains("\"complete\":true"));
        assertTrue(json.contains("\"extends\":\"B\""));
        assertTrue(json.contains("\"static\":true"));
        String bad = p.handle("{\"id\":5,\"op\":\"outline\"}");
        assertTrue(bad.contains("\"ok\":false"));
    }
}
