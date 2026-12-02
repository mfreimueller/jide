package at.jide.helper;

import com.sun.source.tree.ClassTree;
import com.sun.source.tree.CompilationUnitTree;
import com.sun.source.tree.IdentifierTree;
import com.sun.source.tree.LineMap;
import com.sun.source.tree.MemberSelectTree;
import com.sun.source.tree.MethodTree;
import com.sun.source.tree.NewClassTree;
import com.sun.source.tree.ParameterizedTypeTree;
import com.sun.source.tree.Tree;
import com.sun.source.tree.VariableTree;
import com.sun.source.util.JavacTask;
import com.sun.source.util.SourcePositions;
import com.sun.source.util.TreeScanner;
import com.sun.source.util.Trees;
import java.io.IOException;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import javax.lang.model.element.Modifier;
import javax.tools.Diagnostic;
import javax.tools.DiagnosticCollector;
import javax.tools.JavaCompiler;
import javax.tools.JavaFileObject;
import javax.tools.SimpleJavaFileObject;
import javax.tools.StandardJavaFileManager;

/**
 * Builds an {@link Outline} from the parse trees of the project files. Only syntax is used (no attribution):
 * project classes are recognised by simple name, so the outline also works for code that does not compile.
 */
public final class Outliner {

    private final JavaCompiler compiler;

    public Outliner(JavaCompiler compiler) {
        this.compiler = compiler;
    }

    private static final class Src extends SimpleJavaFileObject {
        final String path;
        final String content;

        Src(String path, String content) {
            super(URI.create("string:///" + path.replace('\\', '/').replace("%", "%25").replace(" ", "%20")),
                    Kind.SOURCE);
            this.path = path;
            this.content = content;
        }

        @Override public CharSequence getCharContent(boolean ignoreEncodingErrors) { return content; }
    }

    private record Decl(ClassTree tree, String name, String kind, boolean nested, String outer,
                        String file, CompilationUnitTree unit) {}

    public Outline outline(List<SourceFile> files) throws IOException {
        if (compiler == null) throw new IllegalStateException(HelperCompiler.NO_COMPILER);
        if (files.isEmpty()) return new Outline(true, List.of());

        List<Src> sources = new ArrayList<>();
        for (SourceFile f : files) sources.add(new Src(f.path(), f.content()));
        DiagnosticCollector<JavaFileObject> collector = new DiagnosticCollector<>();
        try (StandardJavaFileManager fm =
                     compiler.getStandardFileManager(collector, Locale.GERMAN, StandardCharsets.UTF_8)) {
            JavacTask task = (JavacTask) compiler.getTask(null, fm, collector,
                    List.of("--release", "25", "-proc:none", "-encoding", "UTF-8"), null, sources);
            Iterable<? extends CompilationUnitTree> units = task.parse();
            SourcePositions pos = Trees.instance(task).getSourcePositions();

            boolean complete = collector.getDiagnostics().stream()
                    .noneMatch(d -> d.getKind() == Diagnostic.Kind.ERROR);

            List<Decl> decls = new ArrayList<>();
            int i = 0;
            for (CompilationUnitTree u : units) {
                String file = sources.get(i++).path;
                for (Tree t : u.getTypeDecls()) {
                    if (t instanceof ClassTree c) collect(c, false, null, file, u, decls);
                }
            }
            Set<String> projectNames = new LinkedHashSet<>();
            for (Decl d : decls) projectNames.add(d.name);

            List<Outline.ClassInfo> out = new ArrayList<>();
            for (Decl d : decls) out.add(describe(d, projectNames, pos));
            return new Outline(complete, out);
        }
    }

    private static void collect(ClassTree c, boolean nested, String outer, String file,
                                CompilationUnitTree u, List<Decl> out) {
        String name = c.getSimpleName().toString();
        if (name.isEmpty()) name = implicitName(file);
        out.add(new Decl(c, name, kindOf(c), nested, outer, file, u));
        for (Tree m : c.getMembers()) {
            if (m instanceof ClassTree n) collect(n, true, name, file, u, out);
        }
    }

    /** Compact source file (Java 25): the implicit class is named after the file. */
    private static String implicitName(String file) {
        String n = file.replace('\\', '/');
        n = n.substring(n.lastIndexOf('/') + 1);
        return n.endsWith(".java") ? n.substring(0, n.length() - 5) : n;
    }

    private static String kindOf(ClassTree c) {
        return switch (c.getKind()) {
            case INTERFACE, ANNOTATION_TYPE -> "interface";
            case ENUM -> "enum";
            case RECORD -> "record";
            default -> c.getModifiers().getFlags().contains(Modifier.ABSTRACT) ? "abstract" : "class";
        };
    }

    private Outline.ClassInfo describe(Decl d, Set<String> project, SourcePositions pos) {
        ClassTree c = d.tree;
        String ext = null;
        if (c.getExtendsClause() != null) {
            String n = simpleName(c.getExtendsClause());
            if (n != null && project.contains(n) && !n.equals(d.name)) ext = n;
        }
        // For an interface javac stores "extends A, B" in the implements clause: reported under "implements".
        List<String> impl = new ArrayList<>();
        for (Tree t : c.getImplementsClause()) {
            String n = simpleName(t);
            if (n != null && project.contains(n) && !n.equals(d.name) && !impl.contains(n)) impl.add(n);
        }

        Set<String> uses = new LinkedHashSet<>();
        List<Outline.Member> ctors = new ArrayList<>();
        List<Outline.Member> methods = new ArrayList<>();
        LineMap lm = d.unit.getLineMap();

        for (Tree m : c.getMembers()) {
            if (m instanceof ClassTree) continue; // nested classes are described on their own
            if (m instanceof VariableTree v) { // fields, enum constants, record components
                typeNames(v.getType(), uses);
                if (v.getInitializer() != null) bodyNames(v.getInitializer(), uses);
            } else if (m instanceof MethodTree mt) {
                collectMethod(mt, d, lm, pos, uses, ctors, methods);
            } else {
                bodyNames(m, uses); // initializer blocks
            }
        }
        uses.retainAll(project);
        uses.remove(d.name);
        if (ext != null) uses.remove(ext);
        impl.forEach(uses::remove);

        return new Outline.ClassInfo(d.name, d.kind, d.nested, d.outer, d.file, lineOf(lm, pos, d.unit, c),
                ext, impl, new ArrayList<>(uses), ctors, methods);
    }

    private void collectMethod(MethodTree mt, Decl d, LineMap lm, SourcePositions pos, Set<String> uses,
                               List<Outline.Member> ctors, List<Outline.Member> methods) {
        if (mt.getReturnType() != null) typeNames(mt.getReturnType(), uses);
        for (VariableTree p : mt.getParameters()) typeNames(p.getType(), uses);
        for (Tree t : mt.getThrows()) typeNames(t, uses);
        if (mt.getBody() != null) bodyNames(mt.getBody(), uses);

        if (mt.getModifiers().getFlags().contains(Modifier.PRIVATE)) return;
        boolean ctor = mt.getReturnType() == null;
        List<Outline.Param> params = new ArrayList<>();
        for (VariableTree p : mt.getParameters()) {
            params.add(new Outline.Param(p.getName().toString(), typeText(p.getType())));
        }
        String ret = ctor ? null : typeText(mt.getReturnType());
        boolean isStatic = mt.getModifiers().getFlags().contains(Modifier.STATIC);
        Outline.Member member = new Outline.Member(ctor ? d.name : mt.getName().toString(), ret, params,
                isStatic, lineOf(lm, pos, d.unit, mt));
        (ctor ? ctors : methods).add(member);
    }

    /** Type as written, without package qualifiers (java.util.List&lt;String&gt; becomes List&lt;String&gt;). */
    private static String typeText(Tree type) {
        return type.toString().replaceAll("\\b(?:[A-Za-z_$][\\w$]*\\.)+(?=[A-Za-z_$])", "");
    }

    private static int lineOf(LineMap lm, SourcePositions pos, CompilationUnitTree u, Tree t) {
        long p = pos.getStartPosition(u, t);
        return p < 0 ? 1 : (int) lm.getLineNumber(p);
    }

    /** Last identifier of a (possibly qualified, possibly generic) type name. */
    private static String simpleName(Tree t) {
        return switch (t) {
            case IdentifierTree id -> id.getName().toString();
            case MemberSelectTree ms -> ms.getIdentifier().toString();
            case ParameterizedTypeTree pt -> simpleName(pt.getType());
            default -> null;
        };
    }

    /** All simple names in a type tree (generic arguments, arrays, wildcards included). */
    private static void typeNames(Tree type, Set<String> out) {
        if (type == null) return;
        new TreeScanner<Void, Void>() {
            @Override public Void visitIdentifier(IdentifierTree n, Void v) {
                out.add(n.getName().toString());
                return null;
            }

            @Override public Void visitMemberSelect(MemberSelectTree n, Void v) {
                out.add(n.getIdentifier().toString()); // pkg.Konto -> Konto
                return null;
            }
        }.scan(type, null);
    }

    /** Types used inside code: local variable types and {@code new X()}; local/anonymous class bodies are skipped. */
    private static void bodyNames(Tree body, Set<String> out) {
        new TreeScanner<Void, Void>() {
            @Override public Void visitVariable(VariableTree n, Void v) {
                typeNames(n.getType(), out);
                return super.visitVariable(n, v);
            }

            @Override public Void visitNewClass(NewClassTree n, Void v) {
                typeNames(n.getIdentifier(), out);
                return super.visitNewClass(n, v);
            }

            @Override public Void visitClass(ClassTree n, Void v) {
                return null;
            }
        }.scan(body, null);
    }
}
