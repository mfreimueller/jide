# Abgaben und Bewertung

Der Bereich „Abgaben“ eines Kurses ist die Startseite im Lehrer-Web. Er zeigt, wer was abgegeben hat. Er hat drei Ebenen: die Liste der Aufgaben, die Schüler:innen einer Aufgabe und die einzelne Abgabe.

## Ebene 1: die Aufgaben

Die Liste zeigt alle **freigeschalteten** Aufgaben des Kurses. Sie ist gruppiert wie die Liste unter „Aufgaben“, in derselben Reihenfolge. Aufgaben ohne Gruppe stehen am Ende unter „Ohne Gruppe“. Hat der Kurs keine Gruppen, ist es eine einfache Liste.

![Liste der Aufgaben mit Abgaben](/images/abgaben-aufgaben.png)

Jede Zeile zeigt:

- den Titel und die Art der Aufgabe („Pflicht“, „Übung“ oder „Bonus“)
- die Frist, als „Frist …“ mit Datum und Uhrzeit, oder „keine Frist“
- „N / M abgegeben“ mit einem Balken: N Personen haben abgegeben, M Personen hat der Kurs. Hat noch niemand abgegeben, steht „noch keine Abgaben“.
- Kennzeichen: „N neu“, „N verspätet“ und „🔒 N beurteilt“

Sind **alle** Abgaben einer Aufgabe beurteilt, wird die Zeile grau und zeigt „✓ alle beurteilt“. Sie bleibt an ihrem Platz. Es gibt nichts auszublenden.

Ein Klick auf eine Zeile öffnet die Aufgabe.

### „neu“

„neu“ heißt: Die Abgabe, die zählt (die letzte), haben Sie noch nicht geöffnet. Das Öffnen der Abgabe (Ebene 3) nimmt das Kennzeichen weg. Gibt die Person danach noch einmal ab, ist die Abgabe wieder „neu“. In der Seitenleiste steht neben „Abgaben“ die Summe über den ganzen Kurs, zum Beispiel „3 neu“.

## Ebene 2: eine Aufgabe

Oben steht der Pfad „Abgaben › Name der Aufgabe“. Ein Klick auf „Abgaben“ führt zurück zur Liste. Darunter stehen Titel, Art und eine Zeile mit Frist, Zahl der Abgaben, verspäteten und beurteilten Abgaben.

![Schüler:innen einer Aufgabe](/images/abgaben-aufgabe.png)

Die Tabelle hat die Spalten „Schüler:in“, „Status“, „Letzte Abgabe“, „Tests“, „Abgaben“ und „Beurteilung“:

- „Status“: „abgegeben“, „verspätet“ (nach der Frist abgegeben) oder „keine Abgabe“
- „Tests“: das Ergebnis der Tests auf dem Laptop der Schüler:in, zum Beispiel „✓ 3/3“ oder „1/3“. Gibt es keine Tests, steht „–“.
- „Abgaben“: wie oft die Person abgegeben hat. Es zählt die **letzte** Abgabe.
- „Beurteilung“: „noch nicht beurteilt“ oder „🔒“ mit dem Symbol. Das Schloss heißt „beurteilt – Abgabe gesperrt“.
- Neben dem Namen steht „neu“, wenn Sie die Abgabe noch nicht geöffnet haben.

Personen ohne Abgabe sind grau und lassen sich nicht anklicken.

::: warning Tests sind nur ein Hinweis
Das Testergebnis kommt vom Laptop der Schüler:innen. Es ist keine Beurteilung.
:::

### Filtern

- Das Feld „Schüler:in suchen“ sucht nach Namen.
- „Nur fehlende Abgaben“ zeigt nur Personen, die diese Aufgabe noch nicht abgegeben haben.

## Ebene 3: eine Abgabe ansehen

Ein Klick auf eine Zeile mit Abgabe öffnet die Abgabe. Oben steht der Pfad „Abgaben › Name der Aufgabe › Name der Person“. Die ersten beiden Teile sind Links zurück zur Aufgabe und zur Liste.

![Eine Abgabe mit Code und Testergebnis](/images/abgabe-detail.png)

- Links steht der **Code** mit Syntaxfarben. Bei mehreren Dateien gibt es für jede einen Reiter. Sie können den Code nicht ändern.
- Rechts stehen die Karten „Abgabe“ (Zeitpunkt, Frist, „Tests (lokal)“), „Testergebnisse“ und „Verlauf“.
- „Verlauf“ listet alle Abgaben dieser Person zur Aufgabe. „zählt“ markiert die letzte. Ein Klick öffnet eine ältere Abgabe.
- Oben rechts springen Sie mit den Knöpfen „← Name“ und „Name →“ zur vorigen oder nächsten Person, die diese Aufgabe abgegeben hat (in der Reihenfolge der Tabelle auf Ebene 2).
- Eine verspätete Abgabe trägt oben das Kennzeichen „verspätet“.

## Alle Abgaben herunterladen

Auf Ebene 2 (einer Aufgabe) steht oben rechts „⤓ Alle Abgaben (ZIP)“. Sie bekommen eine ZIP-Datei mit der letzten Abgabe jeder Person, **ein Ordner pro Schüler:in**.

## Beurteilen

Das Lehrer-Web zeigt Beurteilungen an. Sie tragen sie nicht dort ein, sondern mit dem Programm **Grader** (Gradeflow). Grader liest die Abgaben von J;DE und schreibt die Beurteilung zurück.

Eine Beurteilung besteht aus:

- einem **Symbol**: Plus (+), Plus-Welle (+~), Welle (~), Minus-Welle (−~) oder Minus (−)
- einem **Gesamtkommentar**
- optionalen **Zeilenkommentaren** im Code

![Beurteilte Abgabe mit Zeilenkommentar](/images/abgabe-beurteilt.png)

Eine beurteilte Abgabe ist **gesperrt**:

- Auf Ebene 1 zählt die Abgabe als „🔒 beurteilt“. Auf Ebene 2 steht „🔒“ und das Symbol in der Spalte „Beurteilung“.
- Auf der Abgabeseite zeigt die Karte „Beurteilung“ Note, Zeitpunkt und Kommentar. Die Zeilenkommentare stehen direkt im Code.
- Die Schüler:in kann die Aufgabe **nicht mehr abgeben**. Eine Beurteilung ändern Sie, indem Sie in Grader neu beurteilen.
- Schüler:innen sehen ihre eigene Beurteilung in der App.

### API-Schlüssel für Grader

Grader braucht einen API-Schlüssel von Ihnen.

1. Öffnen Sie links unten „API-Schlüssel“.
2. Geben Sie einen „Namen“ ein, zum Beispiel „Grader am Schul-Laptop“.
3. Klicken Sie auf „Schlüssel erzeugen“.
4. Der Schlüssel wird **nur jetzt** vollständig angezeigt. Klicken Sie auf „Kopieren“. Fügen Sie ihn in Grader ein (Einstellungen → J;DE).

![API-Schlüssel erzeugen](/images/api-schluessel.png)

Der Schlüssel gibt Zugriff auf alle Ihre Kurse, Aufgaben und Abgaben. Geben Sie ihn nicht weiter. Mit „Widerrufen …“ wird er sofort ungültig. Bereits eingetragene Beurteilungen bleiben erhalten.

Die Schnittstelle ist in der [Spezifikation](https://github.com/mfreimueller/jide/blob/main/SPEC.md#grading-api-graders-gradeflow-m8) beschrieben.
