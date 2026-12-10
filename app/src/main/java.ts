import { t } from "./i18n";
import { join, resolve } from "node:path";
import { app } from "electron";
import { examJavaPath, examMode } from "./exam-state";

export const JAVA_MISSING_MESSAGE = (): string => t("msg.javaMissing");

const exe = process.platform === "win32" ? "java.exe" : "java";

/** The jlink'd JDK shipped inside the installed app (electron-builder extraResources "jdk"). */
function bundledJavaExecutable(): string {
  return join(process.resourcesPath, "jdk", "bin", exe);
}

/**
 * Packaged app: the bundled JDK. Dev/tests: JAVA_HOME/bin/java, otherwise `java` on the PATH.
 * Exam mode has no bundled JDK: the JDK found at start-up (jdkPath -> JAVA_HOME -> PATH, Java 25+, see jdk.ts).
 */
export function javaExecutable(): string {
  if (examMode()) return examJavaPath() ?? "java";
  if (app.isPackaged) return bundledJavaExecutable();
  const home = process.env["JAVA_HOME"];
  if (home) return join(home, "bin", exe);
  return "java";
}

/** Packaged: the jar from extraResources. Dev: the jar built by java-helper (the app folder is app/). */
export function helperJarPath(): string {
  if (app.isPackaged) return join(process.resourcesPath, "java-helper.jar");
  return resolve(app.getAppPath(), "..", "java-helper", "target", "java-helper.jar");
}

/** Packaged: the jar from extraResources. Dev: the jar built by debug-agent (debugger, M23). */
export function debugAgentJarPath(): string {
  if (app.isPackaged) return join(process.resourcesPath, "debug-agent.jar");
  // Unpackaged only (e2e): a test can point at a missing jar to see the fallback.
  const override = process.env["JIDE_DEBUG_AGENT_JAR"];
  if (override) return override;
  return resolve(app.getAppPath(), "..", "debug-agent", "target", "debug-agent.jar");
}

/** Packaged: the jar from extraResources. Dev: the jar built by bench-agent (object bench, M15). */
export function benchAgentJarPath(): string {
  if (app.isPackaged) return join(process.resourcesPath, "bench-agent.jar");
  return resolve(app.getAppPath(), "..", "bench-agent", "target", "bench-agent.jar");
}
