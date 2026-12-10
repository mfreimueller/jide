// Texts of the renderer (components, panels, dialogs, exam screens). German is the source of truth.

export const deUi = {
  benchArg: {
    intExpected: "Ganze Zahl erwartet, z. B. 42.",
    intRange: "Die Zahl passt nicht in {type} (erlaubt: {min} bis {max}).",
    decimalExpected: "Zahl erwartet, z. B. 100,5 oder 100.5.",
    decimalTooBig: "Die Zahl ist zu groß für {type}.",
    charHint: "Ein Zeichen muss in Apostrophen stehen, z. B. 'a'.",
    charEmpty: "Zwischen den Apostrophen fehlt ein Zeichen, z. B. 'a'.",
    charEscape: "Unbekannte Schreibweise {text}. Erlaubt sind z. B. '\\n', '\\t', '\\'' und '\\\\'.",
    charOne: "Hier ist genau ein Zeichen erlaubt, z. B. 'a'.",
    charApostrophe: "Ein Apostroph wird als '\\'' geschrieben.",
    stringQuotes: "Text muss in Anführungszeichen stehen, z. B. \"{example}\".",
    stringQuoteInside: "Ein Anführungszeichen im Text schreibst du als \\\".",
    stringEscape: "Unbekannte Schreibweise {text}. Erlaubt sind \\\" \\\\ \\n und \\t.",
    stringEnd: "Am Ende fehlt ein Anführungszeichen.",
    objectUnknown: "Auf der Objektbank gibt es kein Objekt „{name}“.",
    objectExpected: "Hier wird der Name eines Objekts von der Objektbank erwartet, z. B. {example}, oder null.",
    valueRequired: "Bitte gib einen Wert ein.",
    arrayUnsupported: "Für {type} kann man hier noch nichts eingeben.",
    nullPrimitive: "null geht hier nicht: {type} ist ein einfacher Datentyp und braucht einen Wert.",
    booleanExpected: "true oder false erwartet (klein geschrieben)."
  },
  diff: {
    noteNormalised: "Leerzeichen am Zeilenende und Leerzeilen werden nicht verglichen. 3,5 und 3.5 gelten als gleich.",
    noteExact: "Hier muss die Ausgabe genau übereinstimmen.",
    noteContains: "Dieser Text kommt in deiner Ausgabe nicht vor.",
    noteValue: "Leerzeichen am Anfang und Ende werden nicht verglichen. 3,5 und 3.5 gelten als gleich.",
    valueWrong: "Ergebnis stimmt nicht",
    outputWrong: "Ausgabe stimmt nicht",
    inputOutputWrong: "Eingabe: {input} · Ausgabe stimmt nicht",
    textMissing: "Text kommt nicht vor",
    inputTextMissing: "Eingabe: {input} · Text kommt nicht vor",
    input: "Eingabe: {input}",
    lineWord: "Zeile {line}",
    tagExtra: "zu viel",
    tagMissing: "fehlt",
    tagDifferent: "anders",
    tagIgnored: "ignoriert"
  },
  exam: {
    footerOne: "1 Aufgabe · {tests}",
    footerMany: "{count} Aufgaben · {tests}",
    testsAllowed: "Testen ist erlaubt",
    testsNotAllowed: "Testen ist nicht erlaubt",
    tabLabel: "Aufgabe {n}",
    savedAt: "● zuletzt gesichert auf {path} um {time}",
    unreachable: "● {path} nicht erreichbar – deine Arbeit ist nur auf diesem PC gesichert",
    handInSaved: "Abgabe gespeichert auf {path} – {time}",
    programFolder: "Programmordner: {path}",
    cannotStart: "Die Prüfung kann nicht starten",
    configBroken: "Die Datei exam.json ist fehlerhaft. Bitte gib deiner Lehrkraft Bescheid.",
    configErrorLabel: "Fehler in exam.json",
    configFooter: "Für die Lehrkraft: exam.json im Programmordner korrigieren und J;DE neu starten.",
    handInDrive: "Abgabelaufwerk: {path} · kein Internet nötig",
    noJdk: "Java 25 wurde nicht gefunden",
    noJdkText: "J;DE braucht ein JDK 25 oder neuer, um deine Programme zu übersetzen und auszuführen. Bitte gib deiner Lehrkraft Bescheid.",
    noJdkLabel: "Gesucht in dieser Reihenfolge",
    noJdkFooter: "Für die Lehrkraft: JAVA_HOME auf ein JDK 25 setzen oder jdkPath in exam.json eintragen, dann J;DE neu starten.",
    startIntroBefore: "Gib deinen Namen ein. Deine Arbeit wird laufend auf dein Abgabelaufwerk ",
    startIntroAfter: " gesichert.",
    nameLabel: "Vor- und Nachname",
    start: "Prüfung starten",
    badge: "PRÜFUNG",
    quit: "J;DE beenden"
  },
  scratch: {
    classOne: "1 Klasse",
    classMany: "{n} Klassen",
    ownProgram: "Eigenes Programm · {classes}",
    importedLine: "{kind} · {tests}",
    copy: "Kopie",
    imported: "Importiert",
    noTests: "keine Tests",
    oneTest: "1 Test",
    nTests: "{n} Tests",
    importExercise: "Aufgabe importieren …",
    chooseFolder: "Ordner wählen …",
    chooseZip: "ZIP-Datei wählen …",
    newProgram: "+ Neues Programm",
    close: "Schließen",
    rename: "Umbenennen …",
    delete: "Löschen …",
    open: "Öffnen",
    empty: "Noch keine eigenen Programme.",
    newTitle: "Neues Programm",
    newText: "Gib deinem Programm einen Namen. Es startet mit der Datei Main.java – weitere Klassen kannst du später dazugeben.",
    nameLabel: "Name",
    create: "Erstellen",
    renameTitle: "Umbenennen",
    save: "Speichern",
    deleteTitle: "„{title}“ löschen?",
    deleteText: "Das Programm und alle seine Dateien werden von diesem Laptop gelöscht.",
    deleteConfirm: "Löschen"
  },
  reference: {
    wordSubmitted: "abgegeben",
    wordGraded: "beurteilt",
    wordInProgress: "in Arbeit",
    chipSubmitted: "Abgegeben",
    chipGraded: "Beurteilt",
    chipInProgress: "In Arbeit",
    info: "Nur zum Ansehen – aus „{title}“. Kopieren geht, ändern nicht.",
    infoStatus: "Nur zum Ansehen – aus „{title}“ ({status}). Kopieren geht, ändern nicht.",
    from: "aus „{title}“",
    closeTab: "{path} schließen"
  },
  tests: {
    ok: "Dein Code sieht richtig aus!",
    failed: "Da sind noch Fehler in deinem Programm.",
    count: "{passed} von {total} Tests bestanden",
    stale: "Code geändert – bitte neu testen",
    lastTested: "zuletzt getestet {time}",
    lineLink: "Zeile {line}",
    labelInput: "EINGABE",
    labelOutput: "DEINE AUSGABE",
    labelResult: "DEIN ERGEBNIS",
    labelCall: "AUFRUF",
    labelCheck: "PRÜFUNG",
    noOutput: "(keine Ausgabe)",
    notTested: "Noch nicht getestet.",
    labelExpected: "ERWARTET",
    labelExpectedContains: "ERWARTET (KOMMT VOR)"
  },
  bench: {
    programRunning: "Während ein Programm läuft, kann die Objektbank nicht verwendet werden.",
    busy: "Die Objektbank arbeitet noch. Warte kurz, bis der Aufruf fertig ist.",
    onlyMain: "Die Objektbank gibt es nur im Hauptfenster, nicht im eigenen Code-Fenster."
  },
  classes: {
    tab: "▦ Klassen",
    notCompiled: "nicht übersetzt"
  },
  debug: {
    pausedStatus: "⏸  Angehalten · Zeile {line}",
    runningStatus: "●  Läuft – hält am nächsten Haltepunkt",
    continue: "▶ Weiter",
    stepOver: "↷ Schritt über",
    stepInto: "↓ Schritt hinein",
    stepOut: "↑ Schritt heraus",
    continueTip: "Weiter (F5) – bis zum nächsten Haltepunkt",
    stepOverTip: "Schritt über (F10) – führt die Zeile aus, ohne in Methoden hineinzugehen",
    stepIntoTip: "Schritt hinein (F11) – geht in die aufgerufene Methode",
    stepOutTip: "Schritt heraus (⇧F11) – läuft bis zum Ende dieser Methode",
    barLabel: "Debugger",
    breakpointSet: "Haltepunkt setzen (F9)",
    breakpointLater: "Gilt ab dem nächsten Ausführen",
    breakpointRemove: "Haltepunkt entfernen (F9)",
    breakpointIgnored: "Hier kann das Programm nicht anhalten",
    consolePaused: "Programm angehalten – wartet auf dich",
    codeChanged: "Du hast den Code geändert. Das Programm läuft noch mit dem alten Code – zum Übernehmen Stopp drücken und neu ausführen."
  },
  run: {
    hasErrors: "Dein Programm enthält noch Fehler – schau unter Probleme.",
    outputLimit: "Dein Programm hat sehr viel ausgegeben und wurde gestoppt (Endlosschleife?).",
    stopped: "■ Programm wurde gestoppt.",
    ended: "■ Programm beendet.",
    endedError: "■ Programm mit Fehler beendet (Code {code}).",
    startFailed: "Das Programm konnte nicht gestartet werden.",
    running: "▶ {file} wird ausgeführt …"
  },
  test: {
    blocked: "Dein Programm läuft noch. Beende es mit Stopp, dann kannst du testen.",
    startFailed: "Die Tests konnten nicht gestartet werden."
  },
  problems: {
    helperSilent: "Der Java-Helfer hat nicht geantwortet.",
    none: "Keine Probleme gefunden."
  },
  editor: {
    readonly: "Diese Datei ist vorgegeben und kann nicht geändert werden.",
    readonlyGraded: "Diese Abgabe ist beurteilt und kann nicht mehr geändert werden.",
    readonlyReference: "Nur zum Ansehen – Kopieren geht, ändern nicht.",
    saveFailed: "Die Datei konnte nicht gespeichert werden."
  },
  panels: {
    back: "↙ Zurück ins Hauptfenster",
    detachTip: "{panel} in eigenem Fenster öffnen",
    chipTip: "{panel} ist in einem eigenen Fenster – Klick holt es nach vorne. Schließen holt es zurück."
  },
  kind: {
    pflicht: "Pflicht",
    uebung: "Übung",
    bonus: "Bonus"
  },
  app: {
    loadFailed: "Die Aufgaben konnten nicht geladen werden.",
    saveFailedRetry: "Deine Änderungen konnten nicht gespeichert werden. Versuch es gleich nochmal."
  },
  login: {
    welcome: "Willkommen!",
    intro: "Gib deinen persönlichen Code ein. Du findest ihn auf dem Zettel, den du von deiner Lehrkraft bekommen hast.",
    codeLabel: "Dein Code",
    submit: "Anmelden",
    lost: "Code verloren? Frag deine Lehrkraft – sie kann dir einen neuen geben. Du musst den Code nur einmal eingeben.",
    or: "oder",
    scratch: "Ohne Code: Scratch öffnen",
    scratchHint: "In Scratch schreibst du eigene Programme. Sie bleiben nur auf diesem Laptop und werden nicht abgegeben."
  },
  grade: {
    gradedOn: "Beurteilt am {date}",
    gradedOnComments: "Beurteilt am {date} · {n} Kommentare",
    gradedOnComment: "Beurteilt am {date} · 1 Kommentar",
    feedbackDate: "beurteilt am {date}",
    chip: "Beurteilt"
  },
  hiding: {
    graded: "beurteilt {date}",
    submittedOn: "abgegeben {date}",
    submitted: "abgegeben",
    late: "Frist vorbei {date}",
    countOne: "1 Aufgabe",
    countMany: "{n} Aufgaben"
  },
  grouping: {
    other: "Weitere Übungen",
    progress: "{done} / {total} abgegeben"
  },
  benchName: {
    empty: "Bitte gib dem Objekt einen Namen.",
    invalid: "„{name}“ ist kein gültiger Name. Erlaubt sind Buchstaben, Ziffern und _ (am Anfang keine Ziffer, keine Leerzeichen).",
    reserved: "„{name}“ ist in Java ein reserviertes Wort und kann nicht als Name dienen.",
    taken: "Es gibt schon ein Objekt mit dem Namen „{name}“."
  },
  close: {
    title: "Wirklich beenden?",
    text: "Du hast deine letzten Änderungen noch nicht abgegeben.",
    stay: "Weiterarbeiten",
    leave: "Trotzdem beenden"
  },
  newer: {
    title: "Neuere Abgabe von einem anderen Gerät",
    text: "Du hast {when} auf einem anderen Gerät abgegeben. Dein Code hier ist anders. Möchtest du die Abgabe laden? Dein Code hier wird dann ersetzt.",
    keep: "Meinen Stand behalten",
    load: "Abgabe laden"
  },
  list: {
    view: "Ansehen",
    open: "Öffnen",
    continue: "Weiterarbeiten",
    lastSubmitted: "Zuletzt abgegeben: {when}",
    until: "bis {when}",
    chipSubmitted: "Abgegeben",
    chipSubmittedLate: "Abgegeben · verspätet",
    chipDeadlinePassed: "Frist vorbei · Abgabe noch möglich",
    chipNew: "Neu",
    chipWip: "In Arbeit",
    chipNotSubmitted: "Nicht abgegeben",
    more: "Mehr",
    copyToScratch: "In Scratch kopieren …",
    hide: "Ausblenden",
    showAgain: "Wieder anzeigen",
    myExercises: "Meine Aufgaben",
    offline: "Offline",
    connected: "Verbunden",
    loginWithCode: "Mit Code anmelden",
    offlineHint: "Offline – du siehst die zuletzt geladenen Aufgaben.",
    none: "Keine Aufgaben vorhanden.",
    hidden: "Ausgeblendet",
    hiddenHide: "Verbergen ▴",
    hiddenShow: "Anzeigen ▾",
    hiddenHint: "Beurteilte Aufgaben kommen 7 Tage nach der Beurteilung von selbst hierher. „Wieder anzeigen“ holt eine Aufgabe zurück in die Liste.",
    scratchHintLocal: "Nur auf diesem Laptop gespeichert",
    scratchHintOwn: "Deine eigenen Programme – ohne Abgabe"
  },
  dialog: {
    cancel: "Abbrechen"
  },
  copy: {
    title: "In Scratch kopieren",
    text: "„{title}“ wird als eigenes Programm in Scratch kopiert – mit Angabe und Tests. Womit willst du starten?",
    freshTitle: "Neu beginnen",
    freshSub: "mit dem Startcode der Aufgabe",
    mineTitle: "Mit meinem Code",
    mineSub: "mit deinem aktuellen Stand",
    mineSubTests: "mit deinem aktuellen Stand ({tests})",
    confirm: "Kopieren"
  },
  handIn: {
    textChanged: "Du hast deinen Code seit dem letzten Testen geändert. Teste noch einmal, bevor du abgibst.",
    textNever: "Du hast deinen Code noch nicht getestet.",
    textFailed: "Da sind noch Fehler in deinem Programm. Möchtest du wirklich abgeben?",
    bugTip: "Fehlerbericht für deine Lehrkraft",
    title: "Wirklich abgeben?",
    countNumbers: "{passed} von {total}",
    countSuffix: " Tests bestanden",
    later: "Du kannst später noch einmal abgeben – es zählt die letzte Abgabe.",
    keepWorking: "Weiterarbeiten",
    anyway: "Trotzdem abgeben"
  },
  bug: {
    copyFailed: "Das Kopieren hat nicht geklappt.",
    saved: "Gespeichert",
    saveFailed: "Das Speichern hat nicht geklappt.",
    title: "Fehlerbericht",
    text: "Kopiere den Bericht und schick ihn deiner Lehrkraft. Er enthält keine Passwörter oder Codes.",
    close: "Schließen",
    saveAs: "Als Datei speichern …",
    copied: "Kopiert",
    copy: "Kopieren"
  },
  assign: {
    title: "Angabe",
    expand: "Angabe aufklappen (Alt+2)",
    collapse: "Angabe einklappen (Alt+2)",
    change: "Ändern …",
    deadlineUntil: "Abgabe bis {when}",
    deadlinePassed: "Frist vorbei",
    emptyTitle: "Noch keine Angabe",
    emptyText: "Du kannst eine Markdown-Datei (.md) als Angabe dazugeben. Sie wird dann hier angezeigt.",
    pick: "Angabe wählen …"
  },
  vars: {
    tab: "Variablen",
    calls: "Aufrufe",
    at: "{file}, Zeile {line}",
    varsIn: "Variablen in",
    object: "Objekt",
    array: "Array",
    more: "… {n} weitere",
    cut: "… ({n} Zeichen)",
    stringLength: "{n} Zeichen",
    notYet: "{name} erscheint hier, sobald Zeile {line} ausgeführt ist.",
    notYetNoLine: "{name} erscheint hier, sobald die Variable angelegt ist.",
    legend: "Gelb: hat sich seit dem letzten Halt geändert.",
    running: "Programm läuft – Werte erscheinen beim nächsten Halt.",
    unavailable: "Die Werte konnten nicht gelesen werden.",
    none: "Hier gibt es keine Variablen."
  },
  console: {
    clear: "Leeren"
  },
  bottom: {
    expand: "Ausgabe aufklappen (Alt+3)",
    collapse: "Ausgabe einklappen (Alt+3)"
  },
  toolbar: {
    run: "▶ Ausführen",
    stop: "■ Stopp",
    test: "✓ Testen",
    submitting: "Wird abgegeben …"
  },
  image: {
    readOnly: "{path} · nur lesen",
    zoomOut: "Verkleinern",
    zoomIn: "Vergrößern",
    fit: "Einpassen",
    hint: "Strg + Mausrad zoomt · Ziehen/Scrollen verschiebt"
  },
  refpick: {
    title: "Datei zum Nachschauen öffnen",
    sub: "Die Datei öffnet sich als eigener Tab, nur zum Ansehen. Du kannst daraus kopieren, aber nichts ändern.",
    empty: "Du hast noch keine andere Aufgabe bearbeitet.",
    exercises: "AUFGABEN",
    hint: "Hier stehen nur Aufgaben, an denen du schon gearbeitet hast."
  },
  preview: {
    back: "← Vorschau schließen",
    chip: "Vorschau",
    modes: "Ansicht der Vorschau",
    modeSolution: "Musterlösung",
    modeStarter: "Schüleransicht",
    strip: "Vorschau aus dem Lehrer-Web: Code ändern und testen geht, nichts wird gespeichert oder abgegeben. Ein neuer Vorschau-Link ersetzt diese Vorschau.",
    fromEditor: "aus dem Editor, {when}"
  },
  save: {
    failed: "Speichern fehlgeschlagen",
    saving: "Wird gespeichert …",
    saved: "Gespeichert"
  },
  benchDialog: {
    nameLabel: "Name des Objekts",
    hint: "Kommazahlen mit Komma oder Punkt. Für ein Objekt von der Objektbank gib seinen Namen ein, z. B. {example}."
  },
  inspector: {
    title: "Inspektor",
    back: "Zurück",
    close: "Schließen",
    fields: "FELDER",
    noFields: "Dieses Objekt hat keine Felder.",
    staticFields: "STATISCHE FELDER",
    keep: "Auf Objektbank legen",
    foot: "Klick auf ein Objekt öffnet es. Mit „Auf Objektbank legen“ bekommt es einen Namen."
  },
  keep: {
    confirm: "Ablegen"
  },
  result: {
    label: "Zurückgegebenes Objekt",
    returned: "hat ein Objekt zurückgegeben:",
    inspect: "Inspizieren"
  },
  benchStrip: {
    title: "OBJEKTE",
    hint: "Rechtsklick auf eine Klasse erzeugt ein Objekt, Rechtsklick auf ein Objekt ruft eine Methode auf.",
    methodsOf: "Methoden von {name}",
    inheritedFrom: "Geerbt von {name}",
    inspect: "Inspizieren",
    remove: "Entfernen"
  },
  benchUi: {
    newObject: "Neues {name}-Objekt",
    create: "Erzeugen",
    call: "Aufrufen"
  },
  classDiagram: {
    label: "Klassendiagramm",
    legend: "– – ▷ benutzt      ── ▷ erbt von",
    createObject: "Objekt erzeugen",
    statics: "Statische Methoden",
    openInEditor: "Im Editor öffnen"
  },
  ws: {
    handInSavedLate: "Abgabe gespeichert – verspätet ({when})",
    handInSaved: "Abgabe gespeichert – {when}",
    savedZip: "Als ZIP-Datei gespeichert.",
    chipSubmitted: "Abgegeben {when}",
    chipSubmittedLate: "Abgegeben · verspätet {when}",
    newClass: "Neue Klasse",
    className: "Name der Klasse",
    deleteFileText: "Die Datei wird von diesem Laptop gelöscht.",
    copiedToScratch: "In Scratch kopiert – du findest es unter „Scratch“ in der Aufgabenliste.",
    back: "← Aufgaben",
    gradedStatus: "Abgegeben: {when} · nur lesen",
    submitAgain: "Erneut abgeben",
    submit: "Abgeben",
    files: "Dateien",
    filesExpand: "Dateien aufklappen (Alt+1)",
    filesCollapse: "Dateien einklappen (Alt+1)",
    readOnly: "nur lesen",
    commentsInFile: "Kommentare in dieser Datei",
    deleteClass: "{path} löschen",
    forReference: "Zum Nachschauen",
    openOther: "Andere Datei öffnen…",
    feedback: "Rückmeldung"
  }
};
