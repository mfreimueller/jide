# Die App für Schüler:innen

Dieses Kapitel zeigt, was Ihre Schüler:innen in der App erleben. Sie können es als Anleitung für die erste Stunde verwenden.

![Die App mit Angabe, Editor und Tests](/images/screenshot-student-app.png)

## Installieren

Die App läuft unter **Windows und Linux**. Die Anleitung für Linux steht weiter unten.

### Windows

1. Öffnen Sie die [Seite der Programmversionen](https://github.com/mfreimueller/jide/releases) und laden Sie die neueste Datei `JDE-Setup-<Version>.exe` herunter.
2. Starten Sie die Datei. Die Installation gilt nur für die eigene Person. Es sind **keine Administratorrechte** nötig.
3. Windows warnt eventuell, weil die App nicht signiert ist (SmartScreen: „More info“ → „Run anyway“, in der deutschen Oberfläche die entsprechenden Einträge).
4. Danach gibt es Verknüpfungen mit dem Namen „J;DE“.

Java muss nicht installiert werden. Die App bringt es mit.

### Linux

Unterstützt sind Debian 12 und 13 sowie Ubuntu 22.04 und 24.04, jeweils mit einem 64-Bit-Prozessor (x64). Die App kommt als AppImage. Es gibt keine Installation mit Administratorrechten. Nur das FUSE-Paket (Schritt 4) und, auf Ubuntu 24.04, das empfohlene AppArmor-Profil (Schritt 5) brauchen einmalig `sudo`.

1. Öffnen Sie die [Seite der Programmversionen](https://github.com/mfreimueller/jide/releases) und laden Sie die neueste Datei `JDE-<Version>.AppImage` herunter. Das ist dieselbe Seite wie beim Windows-Installer.
2. Legen Sie den Ordner `~/Applications` an und speichern Sie die Datei dort unter dem festen Namen `JDE.AppImage`:

   ```bash
   mkdir -p ~/Applications
   mv ~/Downloads/JDE-<Version>.AppImage ~/Applications/JDE.AppImage
   ```

   Der Name ist fest und enthält keine Versionsnummer. So ersetzt ein Update die Datei an Ort und Stelle. Der Ordner bleibt derselbe, und die Registrierung für Übungs-Links (siehe unten) funktioniert weiter.
3. Machen Sie die Datei ausführbar:

   ```bash
   chmod +x ~/Applications/JDE.AppImage
   ```

4. Installieren Sie das Paket FUSE 2. Ein AppImage braucht es zum Starten. Der Paketname hängt von der Version ab:

   | System | Befehl |
   |---|---|
   | Ubuntu 22.04 | `sudo apt install libfuse2` |
   | Ubuntu 24.04 | `sudo apt install libfuse2t64` |
   | Debian 12 | `sudo apt install libfuse2` |
   | Debian 13 | `sudo apt install libfuse2t64` |

5. **Nur Ubuntu 24.04, empfohlen:** Richten Sie einmalig ein AppArmor-Profil ein. Ubuntu 24.04 schränkt sogenannte unprivilegierte User Namespaces ein. Die Schutzfunktion (Sandbox) der App braucht sie. Ohne das Profil startet J;DE trotzdem, aber ohne Sandbox, und zeigt beim Start den Hinweis „J;DE läuft ohne Sandbox.“ Das Profil erlaubt die Namespaces für J;DE. Es muss unter dem festen Pfad liegen, den Schritt 2 festlegt. Die Datei `/etc/apparmor.d/jde` bekommt diesen Inhalt:

   <!-- verify on a real Ubuntu 24.04 (T68) -->
   ```
   abi <abi/4.0>,
   include <tunables/global>

   profile jde /home/*/Applications/JDE.AppImage flags=(unconfined) {
     userns,
   }
   ```

   Dazu öffnen Sie im Terminal einen Editor mit Administratorrechten, zum Beispiel `sudo nano /etc/apparmor.d/jde`, fügen den Text ein und speichern. Danach laden Sie das Profil:

   ```bash
   sudo apparmor_parser -r /etc/apparmor.d/jde
   ```

   Das ist nur einmal nötig. Auf Debian und auf Ubuntu 22.04 entfällt dieser Schritt.

6. Starten Sie die App im Terminal mit `~/Applications/JDE.AppImage` oder aus dem Dateimanager.

Beim ersten Start melden sich die Schüler:innen mit dem persönlichen Code an, genau wie unter Windows (siehe nächster Abschnitt). Die App trägt sich dabei selbst als Programm für `jide://`-Links ein. Ein Klick auf einen [Übungs-Link](/uebungs-links) im Browser öffnet dann J;DE. Updates installieren sich von selbst, wie unter Windows (siehe [Updates](#updates)).

**Wenn die App nicht startet:**

- Ist das FUSE-Paket aus Schritt 4 installiert?
- Erscheint der Hinweis „J;DE läuft ohne Sandbox.“: Wurde das AppArmor-Profil aus Schritt 5 geladen, und liegt die Datei genau unter `~/Applications/JDE.AppImage`?
- Starten Sie die App in einem Terminal mit `~/Applications/JDE.AppImage`. Dort erscheint die Fehlermeldung. Diese Meldung hilft bei der Suche nach der Ursache.

## Erster Start mit dem persönlichen Code

Beim ersten Start sieht die Person die Seite „Willkommen!“.

1. Unter „Dein Code“ den Code vom Zettel eintippen oder einfügen. Er hat acht Zeichen. Groß- und Kleinschreibung und der Bindestrich sind egal.
2. „Anmelden“ klicken.

Das muss man **nur einmal** machen. Der Code funktioniert auch auf mehreren Laptops. Abgaben von einem anderen Gerät holt die App beim Öffnen der Aufgabe (mit Internet): Ist der Code hier unverändert, wird er ersetzt. Hat man hier weitergearbeitet, fragt die App „Neuere Abgabe von einem anderen Gerät“ mit „Abgabe laden“ (ersetzt den Code hier) und „Meinen Stand behalten“. Nicht abgegebene Entwürfe bleiben auf dem Laptop. Wer den Zettel verliert, fragt die Lehrkraft nach einem neuen Code (siehe [Code zurücksetzen](/schueler#code-zurucksetzen)).

Auf der Anmeldeseite gibt es außerdem „Ohne Code: Scratch öffnen“. In Scratch schreiben Schüler:innen eigene Programme. Sie bleiben nur auf diesem Laptop und werden nicht abgegeben.

## Meine Aufgaben

Nach der Anmeldung zeigt die App „Meine Aufgaben“. Oben stehen der Kurs, zum Beispiel „POS · 1AHIF“, und der Name der Person. „Verbunden“ oder „Offline“ zeigt, ob der Server erreichbar ist. Offline sieht man die zuletzt geladenen Aufgaben.

Jede Aufgabe zeigt:

- den Titel und die Kategorie als kleines Schild: „Pflicht“, „Übung“ oder „Bonus“ (ohne Angabe in der Aufgabe gilt „Pflicht“; in der Prüfung gibt es das Schild nicht)
- die Frist, zum Beispiel „bis 15.01.2027“
- einen Status: „Neu“, „In Arbeit“, „Abgegeben“, „Abgegeben · verspätet“ oder „Frist vorbei · Abgabe noch möglich“
- bei einer Beurteilung das Symbol
- einen Knopf „Öffnen“, „Weiterarbeiten“ oder „Ansehen“

Aufgaben in Gruppen stehen unter dem Namen der Gruppe. Alle ohne Gruppe stehen unter „Weitere Übungen“.

## Arbeiten an einer Aufgabe

- Links steht die Liste „Dateien“, in der Mitte der Editor und rechts die **Angabe**. Unten gibt es die Reiter „Konsole“, „Probleme“ und „Tests“.
- Der Code wird **automatisch gespeichert** und nach kurzer Pause geprüft. Fehler erscheinen als rote und gelbe Wellenlinien und in der Liste „Probleme“.
- „▶ Ausführen“ startet das Programm in der Konsole. Eingaben mit `Scanner` tippt man direkt in die Konsole. „■ Stopp“ beendet das Programm. Die Taste F5 startet es ebenfalls.
- „✓ Testen“ führt Ihre Tests aus. Das gibt es nur bei Aufgaben mit Tests. Die Tastenkombination ist Umschalt+F5. Bestehen alle Tests, steht dort „Dein Code sieht richtig aus!“.
- Mit dem Symbol ⧉ in der Kopfzeile eines Bereichs öffnet man ihn in einem eigenen Fenster.

### Der Reiter „Tests“

Jeder Test steht in einer eigenen Zeile mit ✓ oder ✗. Ein Klick auf die Zeile klappt sie auf oder zu. Bestandene Tests sind zugeklappt. Der erste fehlgeschlagene Test mit einem Vergleich ist schon aufgeklappt.

- **Ausgabe-Tests** (`io`): Aufgeklappt zeigt der Test unter „EINGABE“ die Eingabe, die er ins Programm getippt hat. Ist er fehlgeschlagen, folgt der Vergleich Zeile für Zeile: links „ERWARTET“, rechts „DEINE AUSGABE“. Ist er bestanden, steht darunter die Ausgabe des Programms. Hat das Programm nichts ausgegeben, steht dort „(keine Ausgabe)“.
- **„kommt vor“-Tests** (`match: contains`): Links steht der Text, der in der Ausgabe vorkommen muss, rechts die ganze Ausgabe.
- **Prüfungen mit Aufruf** (`check` mit `call`): Unter „AUFRUF“ steht der Aufruf, z. B. `maximum(3, 7)`. Darunter steht das Ergebnis, bei einem Fehler neben dem erwarteten Wert.
- **Prüfungen mit Code** (`check` mit `code`): Unter „PRÜFUNG“ steht der Prüfcode der Lehrkraft.

Endet ein Test mit einem Fehler (Ausnahme, Zeitüberschreitung), steht die Meldung unter dem Testnamen. Ein Klick auf „Zeile N“ springt im Editor zu dieser Zeile.

Eingaben, Aufrufe und Prüfcode der Tests sind damit für Schüler:innen sichtbar, auch im Prüfungsmodus.

### Dateien anderer Aufgaben nachschauen

Unter der Liste „Dateien“ öffnet „+ Andere Datei öffnen…“ eine Auswahl mit den eigenen anderen Aufgaben und den Scratch-Programmen. Dort stehen nur Aufgaben, an denen man schon gearbeitet hat, auch ausgeblendete. Ein Klick auf eine Aufgabe zeigt ihre Java-Dateien, ein Klick auf eine Datei öffnet sie als eigenen Tab.

- Die Datei ist **nur zum Ansehen**: Man kann daraus kopieren, aber nichts ändern. Bei einer beurteilten Aufgabe sieht man die beurteilte Abgabe.
- Sie steht in der Liste „Dateien“ unter „Zum Nachschauen“. Mit × schließt man sie.
- „Ausführen“, „Testen“ und „Abgeben“ gelten weiter nur für die offene Aufgabe.
- Beim Verlassen der Aufgabe schließen sich diese Tabs.
- Im Prüfungsmodus gibt es das nicht.

## Klassendiagramm und Objektbank

Aufgaben mit `objectBench: true` (siehe [Aufgaben](/aufgaben#objektbank-aufgaben)) haben vor den Dateireitern einen Reiter **„▦ Klassen“**. Er zeigt die Klassen der Aufgabe als Diagramm und darunter die **Objektbank**. Hier probiert man Klassen aus, ohne ein Hauptprogramm zu schreiben: Objekt erzeugen, Methode aufrufen, Ergebnis ansehen. Das ist so ähnlich wie in BlueJ.

![Klassendiagramm mit dem Menü einer Klasse und der Objektbank](/images/objektbank-klassenmenue.png)

### Das Diagramm lesen

- Jede Klasse ist ein Kasten mit dem Namen. Mit der Maus lassen sich die Kästen verschieben. Die Anordnung merkt sich die App pro Aufgabe **nur auf diesem Laptop**. In der Abgabe ist sie nicht enthalten.
- Ein **gestrichelter Pfeil mit offener Spitze** heißt „benutzt“: Die Klasse verwendet die andere, zum Beispiel als Attribut, Parameter, Rückgabetyp oder mit `new`.
- Ein **durchgezogener Pfeil mit hohlem Dreieck** heißt „erbt von“ (auch „implementiert“). Die Oberklasse steht oberhalb.
- Eine Klasse mit **gestricheltem Rand** und dem Hinweis „nicht übersetzt“ wurde seit dem letzten erfolgreichen Übersetzen geändert. Bei Fehlern im Code bleibt das zuletzt gültige Diagramm stehen.
- Ein Doppelklick auf eine Klasse öffnet ihre Datei im Editor. Dasselbe macht „Im Editor öffnen“ im Menü.

Unten rechts steht eine Legende.

### Objekt erzeugen und Methoden aufrufen

1. **Rechtsklick auf eine Klasse.** Das Menü hat „Objekt erzeugen“ (ein Eintrag je Konstruktor), „Statische Methoden“ und „Im Editor öffnen“. Es zeigt alle Konstruktoren und Methoden, die nicht `private` sind. Für abstrakte Klassen, Interfaces und Enums gibt es kein „Objekt erzeugen“.
2. Bei „Objekt erzeugen“ öffnet sich ein Fenster. Es hat den **Namen des Objekts** (vorgeschlagen wird zum Beispiel `konto1`, dann `konto2` …) und ein Feld je Parameter. Fehler stehen gleich beim Feld, das Fenster bleibt dann offen.
3. Das neue Objekt erscheint in der Leiste **OBJEKTE** als roter Kasten „name : Klasse“.
4. **Rechtsklick auf ein Objekt** öffnet sein Menü: „Methoden von &lt;Klasse&gt;“, darunter „Geerbt von &lt;Oberklasse&gt; ›“ (eine Gruppe je Oberklasse aus der Aufgabe) und „Geerbt von Object ›“ mit `equals`, `hashCode` und `toString`. Dann folgen „Inspizieren“ und „Entfernen“. Hat eine Methode Parameter, öffnet sich wieder das Fenster mit den Feldern. Ohne Parameter wird sie sofort aufgerufen.
5. Statische Methoden ruft man im Klassenmenü unter „Statische Methoden“ auf, zum Beispiel `Konto.getAnzahlKonten()`.

![Fenster „Neues Konto-Objekt“ mit einem Hinweis beim Feld](/images/objektbank-dialog.png)

Das Ergebnis erscheint in der **Konsole**. Jede Aktion steht dort als graue Zeile mit ▶, dahinter in Grün das Ergebnis:

```
▶ new Konto("Anna", 100) → konto1
▶ konto1.einzahlen(50)
▶ konto1.getStand() → 150.0
```

Zahlen und Texte werden so ausgegeben, wie Java sie ausgibt (`150.0`, `"Anna"`). Methoden ohne Rückgabe (`void`) zeigen kein Ergebnis. Gibt der Aufruf selbst etwas aus, steht das Ergebnis nach der Ausgabe. Wirft die Methode eine Exception, steht sie in Rot mit Meldung, Datei und Zeile, zum Beispiel `✕ IllegalArgumentException: Der Stand darf nicht negativ werden.` und darunter `bei Konto.abheben (Konto.java, Zeile 18)`. Braucht ein Aufruf eine Eingabe (`Scanner`), tippt man sie direkt in die Konsole.

### Was man in die Felder schreibt

Die Felder verstehen nur Werte, keine Java-Ausdrücke:

| Typ | Schreibweise | Beispiel |
|---|---|---|
| Text (`String`) | in Anführungszeichen | `"Ben"` |
| Ganze Zahl (`int`, `long`) | Ziffern | `42` |
| Kommazahl (`double`, `float`) | mit Komma **oder** Punkt | `100,5` oder `100.5` |
| Zeichen (`char`) | in Apostrophen | `'a'` |
| Wahrheitswert (`boolean`) | klein geschrieben | `true`, `false` |
| „kein Objekt“ | `null` | `null` |
| Objekt der Objektbank | sein Name | `konto1` |

Passt eine Eingabe nicht, steht unter dem Feld ein Hinweis, zum Beispiel „Text muss in Anführungszeichen stehen, z. B. "Ben".“ Für Arrays kann man hier noch nichts eingeben. `null` geht nicht für einfache Datentypen wie `int`.

### Objekte ansehen

- **Inspizieren** (Menü des Objekts oder Doppelklick auf den roten Kasten) öffnet ein Fenster mit den **Attributen** des Objekts (Typ, Name, Wert) und den statischen Attributen der Klasse. Ist ein Attribut selbst ein Objekt, steht es als Kasten da. Ein Klick öffnet es im selben Fenster, mit „‹“ geht man zurück. Der Inspektor aktualisiert sich nach jedem Aufruf.
- **Gibt ein Aufruf ein Objekt zurück**, das noch nicht auf der Objektbank liegt, erscheint ein kleines Fenster mit „Inspizieren“ und **„Auf Objektbank legen“**. Beim Ablegen vergibt man einen Namen. Danach kann man damit weiterarbeiten, auch als Argument.
- **Entfernen** nimmt ein Objekt von der Objektbank.

![Inspektor eines Kontos und das Fenster für ein zurückgegebenes Objekt](/images/objektbank-inspektor.png)

### Wann die Objektbank geleert wird

Die Objekte leben in einem eigenen Java-Prozess, der beim ersten Erzeugen oder Aufrufen startet. Die Objektbank ist leer, wenn:

- man **„■ Stopp“** klickt (Konsole: „■ Objektbank beendet.“),
- man **„▶ Ausführen“** klickt (nur bei Aufgaben mit `mainFile`; es läuft immer nur ein Programm in der Konsole),
- sich der **Code ändert** und die Übersetzung wieder gelingt (Konsole: „Code geändert – Objektbank geleert.“),
- das Programm sich beendet, zum Beispiel durch `System.exit` (Konsole: „■ Programm beendet (System.exit?) – Objektbank geleert.“),
- man die Aufgabe verlässt oder die App schließt.

„✓ Testen“ lässt die Objektbank dagegen unverändert, denn die Tests laufen in einem eigenen Prozess. Solange ein mit „Ausführen“ gestartetes Programm läuft, sind die Einträge der Objektbank ausgegraut. Dasselbe gilt kurz, während ein Aufruf noch arbeitet.

### Gut zu wissen

- In der **beurteilten, schreibgeschützten** Ansicht gibt es weder Diagramm noch Objektbank.
- Im **Prüfungsmodus** stehen beide zur Verfügung (siehe [Prüfungsmodus](/pruefungsmodus)).
- Löst man den Code-Bereich in ein **eigenes Fenster** (⧉) ab, zeigt dieses nur das Diagramm. Die Einträge für „Objekt erzeugen“ und „Statische Methoden“ sind dort ausgegraut („Die Objektbank gibt es nur im Hauptfenster, nicht im eigenen Code-Fenster.“).

## Abgeben

1. Auf „Abgeben“ klicken.
2. Waren die Tests nicht erfolgreich oder noch nicht ausgeführt, oder wurde der Code seit dem letzten Testen geändert, fragt die App nach: „Wirklich abgeben?“ Der Text sagt, warum: „Du hast deinen Code seit dem letzten Testen geändert. Teste noch einmal, bevor du abgibst.“, „Du hast deinen Code noch nicht getestet.“ oder „Da sind noch Fehler in deinem Programm.“ Leerzeichen am Zeilenende und leere Zeilen am Ende der Datei zählen nicht als Änderung. Mit „Weiterarbeiten“ geht man zurück, mit „Trotzdem abgeben“ gibt man ab.
3. Danach heißt der Knopf „Erneut abgeben“.

Man darf mehrmals abgeben. **Es zählt die letzte Abgabe.** Nach der Frist ist die Abgabe noch möglich, sie wird aber als „verspätet“ markiert. Nach der Beurteilung ist die Aufgabe gesperrt.

## Ausblenden

Aufgaben lassen sich aus der Liste ausblenden, auch solche, die noch offen sind. Im Menü „⋯“ der Aufgabe steht „Ausblenden“. Beurteilte Aufgaben wandern sieben Tage nach der Beurteilung von selbst in den Bereich „Ausgeblendet“. Mit „Wieder anzeigen“ holt man sie zurück. Das Ausblenden betrifft nur diesen Laptop.

## Scratch und Übungen

Der Bereich „Scratch“ am Ende der Liste enthält eigene Programme („+ Neues Programm“). Über „Aufgabe importieren …“ lässt sich ein Aufgabenordner oder eine ZIP-Datei laden. Im Menü „⋯“ einer Aufgabe kopiert „In Scratch kopieren …“ sie zum Üben, ohne Abgabe. Auch [Übungs-Links](/uebungs-links) landen hier.

## Updates

Die installierte App aktualisiert sich **von selbst**, unter Windows und unter Linux. Sie prüft beim Start, ob es eine neue Version gibt, lädt sie im Hintergrund und installiert sie, wenn die Person die App beendet. Die Schüler:innen müssen nichts tun und sehen nichts davon. Im Prüfungsmodus gibt es keine Updates.
