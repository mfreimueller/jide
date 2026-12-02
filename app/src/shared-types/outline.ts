// Types of the java-helper `outline` op (T72); shared with the renderer for the class diagram (T73).

export interface HelperOutlineRequest {
  files: { path: string; content: string }[];
}
export interface OutlineParam {
  name: string;
  type: string;
}
/** A non-private method or constructor (constructors: returnType null, name = class name). */
export interface OutlineMember {
  name: string;
  returnType: string | null;
  params: OutlineParam[];
  static: boolean;
  line: number;
}
export interface OutlineClass {
  name: string;
  kind: "class" | "abstract" | "interface" | "enum" | "record";
  nested: boolean;
  /** Name of the enclosing class for nested classes, else null. */
  outer: string | null;
  file: string;
  line: number;
  /** Project superclass or null. */
  extends: string | null;
  /** Project interfaces (for an interface: the project interfaces it extends). */
  implements: string[];
  /** Other project classes referenced (fields, parameters, return types, locals, new). */
  uses: string[];
  constructors: OutlineMember[];
  methods: OutlineMember[];
}
export interface HelperOutlineResponse {
  /** false if the code had syntax errors (the outline then contains what could be parsed). */
  complete: boolean;
  classes: OutlineClass[];
}
