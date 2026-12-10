# Aufgaben

Eine **Aufgabe** besteht aus Angabe, Startcode und Tests. Sie legen sie direkt im Lehrer-Web im **Editor** an, oder Sie laden einen fertigen Aufgabenordner als ZIP-Datei hoch. Dann schalten Sie sie für einen Kurs frei. Aufgaben gehören Ihnen und sind für alle Ihre Kurse verfügbar.

## Aufgabe im Editor anlegen und bearbeiten

Öffnen Sie im Kurs „Aufgaben“ und klicken Sie auf **„+ Neue Aufgabe“**. Eine vorhandene Aufgabe öffnen Sie mit **„Bearbeiten“** in ihrer Zeile. Das gilt auch für Aufgaben, die Sie als ZIP-Datei hochgeladen haben. Der Editor hat drei Reiter: **Aufgabe**, **Dateien** und **Tests**.

### Reiter „Aufgabe“

![Der Reiter „Aufgabe“ im Editor](/images/aufgabe-editor-text.png)

- **Titel**: so heißt die Aufgabe in der Liste.
- **Kurzname**: der Ordnername der Aufgabe, zum Beispiel `summe`. Er wird aus dem Titel vorgeschlagen (Umlaute werden zu `ae`, `oe`, `ue`, `ss`) und darf bis zum ersten Speichern geändert werden. Danach bleibt er fest. Erlaubt sind Kleinbuchstaben, Ziffern und „-“. „neu“ ist reserviert.
- **Art**: Pflicht (zählt für die Note), Bonus (zählt zur Mitarbeit) oder Übung (freiwillig).
- **Aufgabentext**: schreiben Sie die Angabe wie in einem Textprogramm, mit Überschriften, Fett, Listen, Codeblöcken, Tabellen und Links. „Markdown“ zeigt den Text in der Schreibweise, in der er gespeichert wird. Die Schüler:innen sehen den Text genau so in J;DE.

#### Text aus Word übernehmen

Haben Sie die Angabe schon als Word-Datei, müssen Sie sie nicht abtippen. Die Umwandlung passiert im Browser, die Datei wird nirgendwohin hochgeladen.

![Aufgabentext nach dem Import einer Word-Datei, mit Hinweis über dem Text](/images/aufgabe-editor-word.png)

- **Word-Datei importieren:** klicken Sie rechts in der Leiste über dem Text auf **„⤒ Word-Datei importieren …“** und wählen Sie eine `.docx`-Datei. Statt zu klicken, können Sie die Datei auch auf den Aufgabentext ziehen. Dabei erscheint der Rahmen „Word-Datei hier ablegen“. Andere Dateien, zum Beispiel PDF, werden abgelehnt.
- **Ist der Text noch leer**, wird er sofort durch den Inhalt der Datei ersetzt. **Steht schon Text da**, fragt J;DE: **„Text ersetzen“** ersetzt alles, **„An der Cursorposition einfügen“** setzt den Inhalt der Datei dort ein, wo der Cursor im Text steht. Mit „Abbrechen“ bleibt alles, wie es war.
- **Rückgängig:** wie jede andere Änderung machen Sie auch den Import mit Strg+Z (am Mac ⌘Z) rückgängig.
- **Aus Word einfügen:** markieren Sie in Word den Text, kopieren Sie ihn (Strg+C) und fügen Sie ihn im Aufgabentext ein (Strg+V). Er wird dabei genauso aufgeräumt wie bei einer Datei. Nur wenn dabei etwas Besonderes passiert (zum Beispiel ein Bild weggelassen wurde), erscheint der Hinweis „Aus Word eingefügt“.
- Über dem Text steht nach jedem Import ein **gelber Hinweis**. Er nennt die Datei und, was weggelassen oder umgewandelt wurde. Mit ✕ schließen Sie ihn. Konnte die Datei nicht gelesen werden, ist der Hinweis rot.

**Was übernommen wird:** Überschriften, Fett und Kursiv, Listen (auch nummerierte), Tabellen und Links. Absätze, die in Word mit einem getippten Aufzählungszeichen (`-`, `•`) beginnen, werden zu einer Liste. Text in einer Schriftart mit fester Breite (Courier, Consolas) wird zu Code: ganze Absätze werden ein **Codeblock**, einzelne Wörter im Satz **Code im Text**. Ein UML-Kästchen, das in Word als einspaltige Tabelle gesetzt ist, wird ebenfalls ein Codeblock. Verbindet Word ein Wort über das Zeilenende mit einem Trennstrich, setzt J;DE es in der Regel wieder zusammen.

**Was nicht übernommen wird:**

- **Bilder** werden weggelassen. Der Hinweis zählt sie. Aufgaben zeigen nur SVG-Bilder: laden Sie das Bild im Reiter „Dateien“ mit **„+ SVG-Bild hochladen“** hoch.
- **Seitenzahlen** wie „Seite 1 von 2“ fallen weg.
- **Tabellen mit verbundenen Zellen** lassen sich in Markdown nicht abbilden. Ihr Inhalt wird als Text untereinander übernommen, der Hinweis nennt, wie viele Tabellen davon betroffen waren. Einfache Tabellen bleiben Tabellen.
- Farben, Schriftgrößen und andere Formatierungen entfallen. Nur was der Aufgabentext kennt, bleibt übrig.

::: tip Ergebnis prüfen
Prüfen Sie den Text nach dem Import kurz, am besten in der Ansicht **„Markdown“**. Dort sehen Sie genau, was gespeichert wird. Vor allem PDF-Dateien, die in Word umgewandelt wurden, enthalten oft Zeilenumbrüche und Tabellen, die nachbearbeitet werden müssen.
:::

### Reiter „Dateien“

![Der Reiter „Dateien“ mit markierter Musterlösung](/images/aufgabe-editor-dateien.png)

Hier liegen die Java-Dateien der Aufgabe und die Bilder.

- **„+ Java-Datei“** legt eine neue Datei an. Mit **„+ SVG-Bild hochladen“** fügen Sie ein SVG-Bild hinzu, zum Beispiel ein Klassendiagramm. Optional geben Sie eine Bildunterschrift an. Bilder dürfen höchstens 2 MB groß sein.
- Jede Datei können Sie **umbenennen** und **löschen**. Die letzte Java-Datei bleibt immer erhalten.
- **Hauptdatei**: die Datei, die beim Ausführen gestartet wird. Es gibt immer genau eine.
- **„Schüler:innen dürfen ändern“**: Ist das ausgeschaltet, ist die Datei für die Schüler:innen schreibgeschützt, zum Beispiel eine vorgegebene Klasse.
- Hat die hochgeladene Aufgabe ein verstecktes Hilfsprogramm (`harness/`) oder Eingabedateien (`resources/`), bleiben diese beim Speichern erhalten, sind im Editor aber nicht bearbeitbar. Die Datei, an die das Hilfsprogramm angehängt wird, kann nicht umbenannt oder gelöscht werden.

#### Musterlösung markieren

Sie können in derselben Datei die **Musterlösung** und den **Startcode** für die Schüler:innen schreiben. J;DE erzeugt den Startcode daraus. So haben Sie die Lösung immer griffbereit, und die Schüler:innen bekommen sie nie zu sehen.

1. Schreiben Sie die Datei mit der vollständigen Lösung.
2. Markieren Sie die Zeilen, die die Schüler:innen selbst schreiben sollen, und klicken Sie auf **„Als Lösung markieren“**.
3. Der Editor setzt Markierungen um diese Zeilen und fügt eine Zeile `// TODO` ein. Sie steht gelb hinterlegt und ist das, was die Schüler:innen stattdessen sehen. Sie können diese Zeile ändern, zum Beispiel in „// Hier die Summe berechnen“.

```java
static int summe(int a, int b) {
    //@solution
    return a + b;
    //@starter
    // TODO
    //@end
}
```

- Grün hinterlegt ist, was **nur in der Musterlösung** steht. Gelb hinterlegt ist, was **nur im Startcode** steht. Alles andere steht in beiden.
- Mit dem Schalter **„Musterlösung | Vorgabe“** wechseln Sie zwischen Ihrer Fassung und dem erzeugten Startcode. Die Vorgabe können Sie dort nur ansehen. Ändern Sie immer die Musterlösung.
- Die Markierungen `//@solution`, `//@starter` und `//@end` müssen jeweils **allein in einer Zeile** stehen. Der Teil `//@starter` ist optional. Ohne ihn fehlen die Lösungszeilen im Startcode einfach. Ist etwas falsch, zum Beispiel ein Block ohne `//@end`, zeigt der Editor die Zeile an, und Sie können erst speichern, wenn es behoben ist.

::: tip Die Musterlösung bleibt bei Ihnen
Die Musterlösung wird nur für Sie gespeichert. Sie steckt nicht im Download der Schüler:innen, nicht im Zugriff über API-Schlüssel (Grader) und nicht im ZIP-Export. Wenn Sie eine ZIP-Datei mit derselben Aufgabe hochladen, wird die gespeicherte Musterlösung gelöscht. Vorher fragt J;DE nach.
:::

### Reiter „Tests“

![Der Reiter „Tests“](/images/aufgabe-editor-tests.png)

Die Tests sind eine Rückmeldung für die Schüler:innen und laufen auf deren Laptop. Es gibt drei Arten:

- **Methodenaufrufe**: Eine Tabelle, in der jede Zeile einen Test ergibt. In „Aufruf“ steht der Java-Aufruf, zum Beispiel `summe(2, 3)`, in „Erwartetes Ergebnis“ das Ergebnis, zum Beispiel `5`. Verglichen wird als Text (`7`, `true`, `[1, 2, 3]`, `"Anna"`). Bei Kommazahlen muss das Ergebnis genau stimmen. Wollen Sie eine Toleranz, verwenden Sie „Eigener Prüfcode“. Der Name ist optional, ohne Namen heißt der Test wie der Aufruf.
- **Ausgabe prüfen**: Das Programm bekommt Eingaben, und seine Ausgabe wird verglichen. Sie geben „Eingabe“ (eine Zeile pro Eingabe) und „Erwartete Ausgabe“ ein und wählen den **Vergleich**:
  - **Diese Zeilen kommen in der Ausgabe vor**: Jede erwartete Zeile muss als ganze Zeile in der Ausgabe stehen, in dieser Reihenfolge. Andere Zeilen wie „Zahl eingeben:“ werden ignoriert. Das ist die Voreinstellung und meist die beste Wahl.
  - **Ganze Ausgabe gleich**: Die gesamte Ausgabe muss gleich sein. Leerzeichen und Leerzeilen am Rand zählen nicht.
  - **Exakt gleich**: Die Ausgabe muss Zeichen für Zeichen gleich sein.
  - **Enthält den Text**: Der erwartete Text muss irgendwo in der Ausgabe vorkommen.

  Dazu gibt es ein **Zeitlimit** in Sekunden (Standard 2). Dieser Test braucht eine Hauptdatei.
- **Eigener Prüfcode**: Java-Code, der `true` zurückgibt, wenn der Test besteht. Für alles, was die anderen beiden Arten nicht können.

Tests lassen sich mit den Pfeilen verschieben und löschen. Fehlt etwas, zum Beispiel ein Name oder die erwartete Ausgabe, zeigt der Editor das beim Speichern an. Mehr zur Bedeutung der Tests steht unter [tests.yaml](#tests-yaml).

### Speichern und veröffentlichen

![Hinweis vor dem Veröffentlichen](/images/aufgabe-editor-speichern.png)

- **„Speichern“** veröffentlicht die Aufgabe **sofort**. Einen Entwurf gibt es nicht. Der Knopf ist nur aktiv, wenn es Änderungen gibt. Neben dem Titel steht „● ungespeicherte Änderungen“, solange noch nicht gespeichert ist.
- Hat die Aufgabe schon Abgaben, fragt J;DE vorher „Änderungen veröffentlichen?“. Das Fenster nennt die Kurse, in denen die Aufgabe freigeschaltet ist, und die Anzahl der Abgaben. Nach dem Speichern sehen die Schüler:innen sofort die neue Fassung. Aufgabentext und Tests werden ersetzt. Code, den die Schüler:innen schon geschrieben haben, bleibt erhalten, und bisherige Abgaben und Beurteilungen ändern sich nicht. Ohne Abgaben speichert J;DE ohne Rückfrage.
- Freischaltung, Fristen und Gruppen bleiben beim Speichern erhalten.
- Verlassen Sie den Editor mit ungespeicherten Änderungen, fragt J;DE „Änderungen verwerfen?“. Mit „Weiter bearbeiten“ bleiben Sie im Editor.
- Eine neue Aufgabe ist nach dem ersten Speichern **noch nicht freigeschaltet**. Schalten Sie sie in der Liste frei ([Freischalten](#freischalten)).

::: warning Kommentare in der Beschreibung gehen verloren
Speichert der Editor eine hochgeladene Aufgabe, schreibt er `exercise.yaml` und `tests.yaml` neu. Kommentare, die Sie dort hineingeschrieben haben, gehen dabei verloren. Reihenfolge und Werte bleiben.
:::

### Als ZIP exportieren

**„⤓ Als ZIP exportieren“** oben im Editor lädt die Aufgabe als ZIP-Datei herunter. Sie können sie weitergeben oder für den [Prüfungsmodus](/pruefungsmodus) in den Aufgabenordner legen. Exportiert wird die gespeicherte Fassung, nicht die ungespeicherten Änderungen. Die Musterlösung ist nie enthalten.

### Aufgabe in J;DE testen

Bevor Sie eine Aufgabe freischalten, können Sie sie selbst so ausprobieren, wie die Schüler:innen sie sehen werden. Klicken Sie dazu oben im Editor auf **„▶ In J;DE testen“**. Die Aufgabe öffnet sich in der J;DE-App auf Ihrem Computer, mit Ihrer **Musterlösung**.

![Der Knopf „In J;DE testen“ im Editor mit dem Hinweisfenster](/images/aufgabe-editor-testen.png)

- **Ungespeicherte Änderungen sind dabei.** Die Vorschau zeigt genau den Stand, den Sie im Editor sehen, auch wenn Sie noch nicht auf „Speichern“ geklickt haben. Das geht auch bei einer neuen Aufgabe, die es noch nirgends gibt. Gespeichert oder veröffentlicht wird dabei **nichts**.
- **Die Schüler:innen sehen nichts davon.** Die Vorschau ist nur für Sie. Die Musterlösung bleibt weiter in der Aufgabe verborgen.
- **Dieselben Prüfungen wie beim Speichern.** Sind die Markierungen der Musterlösung fehlerhaft oder fehlt etwas, zum Beispiel der Titel, öffnet sich keine Vorschau. Oben im Editor steht dann in Rot „Vorschau nicht möglich“ mit dem Grund.
- **Der Browser fragt vielleicht nach.** Er will wissen, ob er J;DE öffnen darf. Bestätigen Sie das. Öffnet sich nichts, ist J;DE vielleicht nicht installiert: Das Hinweisfenster hat dafür den Link **„Öffnet sich nichts? J;DE herunterladen“**. Mit **„Erneut öffnen“** erzeugen Sie einen neuen Link.
- **Der Link gilt einmal und 10 Minuten.** Danach (oder bei der zweiten Benutzung) meldet die App, dass der Link abgelaufen ist oder schon benutzt wurde. Klicken Sie dann im Editor noch einmal auf „In J;DE testen“. Sie brauchen in der App keine Anmeldung.
- **Eine neue Vorschau ersetzt die offene.** Haben Sie in der App an der Vorschau etwas geändert, geht das dabei verloren.

![Die Vorschau in der App, oben „← Vorschau schließen“ und der Schalter Musterlösung / Schüleransicht](/images/vorschau-app.png)

In der App erkennen Sie die Vorschau an der violetten Marke **„Vorschau“** und dem violetten Streifen unter der Kopfzeile. Es gibt kein „Abgeben“.

- **Musterlösung:** Die Vorschau beginnt hier. Sie sehen Ihren Code ohne die Markierungen. **Testen** sollte grün werden, sonst stimmt etwas in der Aufgabe nicht.
- **Schüleransicht:** Der Schalter oben wechselt dazu. Das ist genau der Startcode, den die Schüler:innen bekommen (mit `// TODO` an den Stellen der Lösung). **Testen** zeigt, was die Schüler:innen am Anfang sehen, in der Regel rote Tests. Beim Wechsel setzt J;DE den Code zurück, ohne zu fragen.
- Sie können den Code ändern, ausführen und testen, auch mit dem Debugger. Nichts davon wird gespeichert oder abgegeben.
- **„← Vorschau schließen“** beendet die Vorschau, ohne zu fragen. Die Dateien der Vorschau liegen nur vorübergehend auf Ihrem Computer und werden beim Schließen gelöscht, ebenso beim Beenden der App.
- Im **Prüfungsmodus** öffnet die App keine Vorschau-Links.

::: tip Fehler in der Aufgabe gefunden?
Ändern Sie sie im Editor und klicken Sie noch einmal auf „In J;DE testen“. Die neue Vorschau ersetzt die alte.
:::

### Was die Schüler:innen sehen

Sobald Sie die Aufgabe für einen Kurs freigeschaltet haben, laden die Schüler:innen den Text, die Startdateien, Bilder und Tests in der App. In den Dateien steht Ihr Startcode, an den Stellen der Musterlösung also zum Beispiel `// TODO`. Die Markierungen und die Lösung sehen sie nie.

## Aufbau einer Aufgabe (ZIP-Datei)

Die folgenden Abschnitte beschreiben den Ordner, den der Editor für Sie schreibt. Sie brauchen sie vor allem, wenn Sie Aufgaben selbst als Ordner schreiben, zum Beispiel mit [KI](/uebungen-mit-ki).

Das Beispiel `summe`:

```
summe/
  exercise.yaml     Beschreibung der Aufgabe
  aufgabe.md        Angabe, wird in der App schön dargestellt
  files/
    Summe.java      Startcode, den die Schüler:innen sehen
  tests.yaml        Tests (optional)
```

Weitere Beispiele finden Sie im Ordner [`examples/`](https://github.com/mfreimueller/jide/tree/main/examples) des Projekts.

### exercise.yaml

```yaml
id: summe
title: "Summe zweier Zahlen"
files:
  - path: Summe.java
    editable: true
mainFile: Summe.java
kind: pflicht
```

- `id`: eindeutiger Kurzname. Er ist auch der Ordnername bei der Abgabe. Die ID darf nicht mit `scratch-` beginnen.
- `title`: Titel in der Aufgabenliste.
- `files`: Dateien der Aufgabe. `editable: false` macht eine Datei schreibgeschützt, zum Beispiel eine vorgegebene Klasse.
- `mainFile`: Datei, die gestartet wird. Er darf nur fehlen, wenn `objectBench: true` gesetzt ist (siehe unten).
- `kind` (optional): die Kategorie der Aufgabe. Die Aufgabenkarte zeigt sie als kleines Schild. Ohne Angabe gilt `pflicht`. Jeder andere Wert wird beim Hochladen abgelehnt.

  | `kind` | Schild | Bedeutung |
  | --- | --- | --- |
  | `pflicht` | „Pflicht“ | zählt für die Note |
  | `bonus` | „Bonus“ | zählt zur Mitarbeit |
  | `uebung` | „Übung“ | freiwillig, zum Beispiel über [Übungs-Links](/uebungs-links) |

  Das frühere Feld `difficulty` gibt es nicht mehr. Beim Hochladen und beim Import in Scratch kommt eine Fehlermeldung, bitte verwenden Sie `kind`. Bereits hochgeladene Aufgaben zeigen „Pflicht“, bis Sie sie neu hochladen.

Optional gibt es außerdem:

- **`harness`**: ein versteckter `main()`, der ans Ende der Datei gehängt wird. So müssen Schüler:innen nur eine Methode schreiben.
- **`objectBench: true`**: schaltet für die Aufgabe das Klassendiagramm und die Objektbank ein. Mehr dazu im Abschnitt [Objektbank-Aufgaben](#objektbank-aufgaben).
- **`images`**: SVG-Bilder in `files/`, zum Beispiel ein Klassendiagramm.
- **`resources/`**: Eingabedateien, etwa für Dateioperationen.

Alle Felder genau beschrieben stehen in der [Spezifikation, Abschnitt 4](https://github.com/mfreimueller/jide/blob/main/SPEC.md#4-exercise-format).

### Objektbank-Aufgaben

Mit `objectBench: true` in der `exercise.yaml` bekommt die Aufgabe in der App einen Reiter „▦ Klassen“ mit einem Klassendiagramm und einer Objektbank, ähnlich wie in BlueJ. Die Schüler:innen erzeugen Objekte und rufen Methoden auf, ohne ein Hauptprogramm zu schreiben. Wie das in der App aussieht, steht im Kapitel [Die App](/app#klassendiagramm-und-objektbank).

**Wann sinnvoll?** Für Aufgaben, in denen die Schüler:innen mehrere Klassen kennenlernen: Objekte, Methoden, Vererbung, Zustand eines Objekts. Für einzelne Methoden und für Aufgaben mit Ein- und Ausgabe (Schleifen, Arrays, Strings, `Scanner`) lassen Sie `objectBench` weg.

```yaml
id: bankkonto
title: "Bankkonto"
files:
  - path: Bank.java
    editable: false
  - path: Konto.java
    editable: true
objectBench: true      # keine mainFile nötig
```

- **`mainFile` ist optional**, aber nur mit `objectBench: true`. Ohne `objectBench` ist eine fehlende `mainFile` weiterhin ein Fehler. Sie dürfen eine `mainFile` auch bei einer Objektbank-Aufgabe angeben. Dann gibt es zusätzlich „Ausführen“.
- **Ohne `mainFile`** gibt es keinen Knopf „Ausführen“, und F5 tut nichts. „Stopp“ bleibt sichtbar, er beendet die Objektbank. „Testen“ funktioniert.
- Weil kein Hauptprogramm vorhanden ist, sind nur **`check`-Tests** möglich. **`io`-Tests und `harness` brauchen eine `mainFile`.** Ohne `mainFile` werden sie beim Hochladen und beim Import in Scratch abgelehnt (`io-Tests brauchen eine mainFile.` bzw. `harness braucht eine mainFile.`).
- Die `check`-Tests schreiben Sie **mit vollständigen Ausdrücken**, zum Beispiel `new Konto("A", 100).getStand()`. Die Tests laufen in einer eigenen, versteckten Klasse und sehen nur die nicht privaten Teile der Klassen. Fehler in dieser Klasse werden als Fehler im vorgegebenen Code gemeldet, nicht als Fehler der Schüler:innen. Hat die Aufgabe eine `mainFile`, bleibt alles wie bei normalen Aufgaben: Die `check`-Tests dürfen die Methoden direkt aufrufen.
- Klassendiagramm und Objektbank gibt es nicht in der beurteilten (schreibgeschützten) Ansicht. Im Prüfungsmodus funktionieren sie.

Ein vollständiges Beispiel mit vier Klassen (`Bank`, `Konto`, `Girokonto`, `Sparkonto`), Angabe und `check`-Tests ist [`examples/bankkonto`](https://github.com/mfreimueller/jide/tree/main/examples/bankkonto).

### tests.yaml

Es gibt zwei Arten von Tests.

```yaml
tests:
  - name: "3 + 4"
    type: io              # gibt Eingaben vor, vergleicht die Ausgabe
    input: "3\n4\n"
    expected: "Summe: 7"
    match: contains
  - name: "summe(-2, 5)"
    type: check           # Java-Ausdruck, verglichen mit einem erwarteten Wert
    call: "summe(-2, 5)"
    expected: "3"
```

- **`io`**: Das Programm bekommt die `input`-Zeilen und die Ausgabe wird mit `expected` verglichen. `match` legt fest, wie genau: `exact`, `trimmed` (Standard), `contains` oder `lines`.
- **`check`**: Ruft eine Methode auf oder führt einen Codeblock aus. Verwenden Sie `check` für Methoden und `io` nur, wenn die Ausgabe selbst getestet wird.
- Jeder Test hat ein Zeitlimit, standardmäßig 2 Sekunden.

Die Schüler:innen sehen „Dein Code sieht richtig aus!“, wenn alle Tests bestehen. Sonst sehen sie „Da sind noch Fehler in deinem Programm.“ Die Details stehen in der [Spezifikation, Abschnitt 3.4](https://github.com/mfreimueller/jide/blob/main/SPEC.md#34-tests-testen).

::: warning Tests sind nicht geheim
Schüler:innen können die Tests lesen. Sie sind eine Rückmeldung und keine Beurteilung.
:::

## Aufgabe hochladen

1. Packen Sie den Aufgabenordner als ZIP-Datei. Entweder liegt der Ordner (`summe/`) in der ZIP-Datei, oder die Dateien liegen direkt im Stamm.
2. Öffnen Sie im Kurs „Aufgaben“.
3. Ziehen Sie die ZIP-Datei auf „Aufgabe hochladen“. Oder klicken Sie auf „Datei auswählen“.

Das Lehrer-Web prüft das Format. Bei einem Fehler steht „Hochladen nicht möglich“ mit einer deutschen Erklärung. Bei Erfolg steht der Titel der Aufgabe mit „hochgeladen“, zum Beispiel „Summe zweier Zahlen“ hochgeladen, mit dem Hinweis „noch nicht freigeschaltet“.

![Aufgabe hochgeladen](/images/aufgaben-hochgeladen.png)

Die ZIP-Datei darf höchstens 10 MB groß sein.

### Aufgabe aktualisieren

Laden Sie eine ZIP-Datei mit **derselben `id`** hoch. Die Aufgabe wird ersetzt. Dann steht „aktualisiert“ da, und „Freischaltung und Frist bleiben erhalten“.

## Freischalten

Neue Aufgaben sind zuerst **nicht freigeschaltet**. Schüler:innen sehen sie nicht.

In der Spalte „Freigeschaltet“ steht pro Aufgabe ein Schalter. Er gilt **nur für diesen Kurs**. Sobald der Schalter an ist, taucht die Aufgabe in der App der Schüler:innen auf. In der Spalte „Abgaben“ steht dann zum Beispiel „2 / 6“. Bei nicht freigeschalteten Aufgaben steht dort „nicht sichtbar“.

## Abgabefrist

Jede Aufgabe kann pro Kurs eine Frist haben.

1. Wählen Sie in der Spalte „Frist (Wiener Zeit)“ das Datum.
2. Passen Sie bei Bedarf die Uhrzeit an. Ohne Angabe gilt 23:59.
3. Klicken Sie auf „Speichern“.

„Frist entfernen“ löscht die Frist wieder.

Die Frist ist **weich**: Abgaben danach werden angenommen und als „verspätet“ markiert. Verlängern Sie die Frist, verschwindet die Markierung bei bisherigen Abgaben.

## Gruppen

Gruppen ordnen die Aufgaben in der Liste der Schüler:innen, zum Beispiel nach Themen.

- „+ Neue Gruppe“ legt eine Gruppe an („Neue Gruppe“, Feld „Name“, Knopf „Anlegen“).
- In der Spalte „Gruppe“ weisen Sie jeder Aufgabe eine Gruppe zu. „–“ bedeutet keine Gruppe.
- Gruppen können Sie „Umbenennen“ und „Löschen“. Beim Löschen bleiben die Aufgaben erhalten. Sie stehen dann unter „Ohne Gruppe“.
- Schüler:innen sehen Aufgaben ohne Gruppe unter „Weitere Übungen“.

Die Reihenfolge in der App richtet sich nach der Freischaltung. Die neueste Aufgabe steht oben.

![Aufgaben mit Freischaltung, Frist und Gruppe](/images/aufgaben.png)

## Aufgabe löschen

„Löschen“ in der Zeile entfernt die Aufgabe aus **allen** Kursen. Vorher zeigt ein Fenster, welche Kurse betroffen sind und wie viele Abgaben **endgültig gelöscht** werden.
