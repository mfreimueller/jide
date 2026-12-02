/** Names of objects on the bench (T75): Java identifiers, not reserved, unique. */

const KEYWORDS = new Set(
  (
    "abstract assert boolean break byte case catch char class const continue default do double else enum extends final finally " +
    "float for goto if implements import instanceof int interface long native new package private protected public return short " +
    "static strictfp super switch synchronized this throw throws transient try void volatile while _ true false null"
  ).split(" ")
);

const IDENTIFIER = /^[\p{L}_$][\p{L}\p{N}_$]*$/u;

/** German error for an unusable object name, or undefined when it is fine. `taken` = names already on the bench. */
export function objectNameError(name: string, taken: Iterable<string>): string | undefined {
  if (name.trim() === "") return "Bitte gib dem Objekt einen Namen.";
  if (!IDENTIFIER.test(name)) {
    return `„${name}“ ist kein gültiger Name. Erlaubt sind Buchstaben, Ziffern und _ (am Anfang keine Ziffer, keine Leerzeichen).`;
  }
  if (KEYWORDS.has(name)) return `„${name}“ ist in Java ein reserviertes Wort und kann nicht als Name dienen.`;
  for (const t of taken) if (t === name) return `Es gibt schon ein Objekt mit dem Namen „${name}“.`;
  return undefined;
}

/** `konto1`, `konto2` …: first letter of the class in lower case plus the smallest number that is still free. */
export function defaultObjectName(className: string, taken: Iterable<string>): string {
  const simple = className.slice(className.lastIndexOf(".") + 1);
  const base = simple.charAt(0).toLowerCase() + simple.slice(1);
  const used = new Set(taken);
  let n = 1;
  while (used.has(base + n)) n++;
  return base + n;
}
