package at.jide.helper;

import com.google.gson.annotations.SerializedName;
import java.util.List;

/**
 * Structural outline of the student's classes (for the class diagram).
 *
 * <p>Conventions: for an interface, "extends A, B" is reported under {@code implements} (the diagram draws
 * "erbt von" and "implementiert" with the same arrow). Implicit members that Java provides are listed like
 * declared ones: the default constructor of a class (also abstract; not interfaces/enums), the canonical
 * constructor and the component accessors of a record.
 */
public record Outline(boolean complete, List<ClassInfo> classes) {

    public record Param(String name, String type) {}

    /** A non-private method or constructor. Constructors have returnType null and the class name as name. */
    public record Member(String name, String returnType, List<Param> params,
                         @SerializedName("static") boolean isStatic, int line) {}

    public record ClassInfo(String name, String kind, boolean nested, String outer, String file, int line,
                            @SerializedName("extends") String extendsName,
                            @SerializedName("implements") List<String> implementsNames,
                            List<String> uses, List<Member> constructors, List<Member> methods) {}
}
