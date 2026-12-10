import type { Dict } from "@jide/shared/i18n";
import type { deUi } from "./de-ui";

export const enUi: Dict<typeof deUi> = {
  benchArg: {
    intExpected: "Whole number expected, e.g. 42.",
    intRange: "The number does not fit in {type} (allowed: {min} to {max}).",
    decimalExpected: "Number expected, e.g. 100.5 or 100,5.",
    decimalTooBig: "The number is too large for {type}.",
    charHint: "A character must be in single quotes, e.g. 'a'.",
    charEmpty: "There is no character between the quotes, e.g. 'a'.",
    charEscape: "Unknown notation {text}. Allowed are e.g. '\\n', '\\t', '\\'' and '\\\\'.",
    charOne: "Exactly one character is allowed here, e.g. 'a'.",
    charApostrophe: "A single quote is written as '\\''.",
    stringQuotes: "Text must be in double quotes, e.g. \"{example}\".",
    stringQuoteInside: "A double quote inside the text is written as \\\".",
    stringEscape: "Unknown notation {text}. Allowed are \\\" \\\\ \\n and \\t.",
    stringEnd: "The closing double quote is missing at the end.",
    objectUnknown: "There is no object “{name}” on the object bench.",
    objectExpected: "The name of an object from the object bench is expected here, e.g. {example}, or null.",
    valueRequired: "Please enter a value.",
    arrayUnsupported: "Nothing can be entered for {type} here yet.",
    nullPrimitive: "null does not work here: {type} is a primitive type and needs a value.",
    booleanExpected: "true or false expected (lowercase)."
  },
  diff: {
    noteNormalised: "Trailing spaces and blank lines are not compared. 3,5 and 3.5 count as equal.",
    noteExact: "The output has to match exactly here.",
    noteContains: "This text does not appear in your output.",
    noteValue: "Leading and trailing spaces are not compared. 3,5 and 3.5 count as equal.",
    valueWrong: "Result is wrong",
    outputWrong: "Output is wrong",
    inputOutputWrong: "Input: {input} · Output is wrong",
    textMissing: "Text does not appear",
    inputTextMissing: "Input: {input} · Text does not appear",
    input: "Input: {input}",
    lineWord: "line {line}",
    tagExtra: "extra",
    tagMissing: "missing",
    tagDifferent: "different",
    tagIgnored: "ignored"
  },
  exam: {
    footerOne: "1 exercise · {tests}",
    footerMany: "{count} exercises · {tests}",
    testsAllowed: "Testing is allowed",
    testsNotAllowed: "Testing is not allowed",
    tabLabel: "Exercise {n}",
    savedAt: "● last saved to {path} at {time}",
    unreachable: "● {path} not reachable – your work is only saved on this PC",
    handInSaved: "Submission saved to {path} – {time}",
    programFolder: "Program folder: {path}",
    cannotStart: "The exam cannot start",
    configBroken: "The file exam.json is faulty. Please tell your teacher.",
    configErrorLabel: "Error in exam.json",
    configFooter: "For the teacher: correct exam.json in the program folder and restart J;DE.",
    handInDrive: "Submission drive: {path} · no internet needed",
    noJdk: "Java 25 was not found",
    noJdkText: "J;DE needs a JDK 25 or newer to compile and run your programs. Please tell your teacher.",
    noJdkLabel: "Searched in this order",
    noJdkFooter: "For the teacher: set JAVA_HOME to a JDK 25 or enter jdkPath in exam.json, then restart J;DE.",
    startIntroBefore: "Enter your name. Your work is saved continuously to your submission drive ",
    startIntroAfter: ".",
    nameLabel: "First and last name",
    start: "Start exam",
    badge: "EXAM",
    quit: "Quit J;DE"
  },
  scratch: {
    classOne: "1 class",
    classMany: "{n} classes",
    ownProgram: "Own program · {classes}",
    importedLine: "{kind} · {tests}",
    copy: "Copy",
    imported: "Imported",
    noTests: "no tests",
    oneTest: "1 test",
    nTests: "{n} tests",
    importExercise: "Import exercise …",
    chooseFolder: "Choose folder …",
    chooseZip: "Choose ZIP file …",
    newProgram: "+ New program",
    close: "Close",
    rename: "Rename …",
    delete: "Delete …",
    open: "Open",
    empty: "No programs of your own yet.",
    newTitle: "New program",
    newText: "Give your program a name. It starts with the file Main.java – you can add more classes later.",
    nameLabel: "Name",
    create: "Create",
    renameTitle: "Rename",
    save: "Save",
    deleteTitle: "Delete “{title}”?",
    deleteText: "The program and all its files will be deleted from this laptop.",
    deleteConfirm: "Delete"
  },
  reference: {
    wordSubmitted: "submitted",
    wordGraded: "graded",
    wordInProgress: "in progress",
    chipSubmitted: "Submitted",
    chipGraded: "Graded",
    chipInProgress: "In progress",
    info: "View only – from “{title}”. Copying works, editing does not.",
    infoStatus: "View only – from “{title}” ({status}). Copying works, editing does not.",
    from: "from “{title}”",
    closeTab: "Close {path}"
  },
  tests: {
    ok: "Your code looks right!",
    failed: "There are still errors in your program.",
    count: "{passed} of {total} tests passed",
    stale: "Code changed – please test again",
    lastTested: "last tested {time}",
    lineLink: "line {line}",
    labelInput: "INPUT",
    labelOutput: "YOUR OUTPUT",
    labelResult: "YOUR RESULT",
    labelCall: "CALL",
    labelCheck: "CHECK",
    noOutput: "(no output)",
    notTested: "Not tested yet.",
    labelExpected: "EXPECTED",
    labelExpectedContains: "EXPECTED (APPEARS)"
  },
  bench: {
    programRunning: "The object bench cannot be used while a program is running.",
    busy: "The object bench is still working. Wait a moment until the call has finished.",
    onlyMain: "The object bench only exists in the main window, not in the separate Code window."
  },
  classes: {
    tab: "▦ Classes",
    notCompiled: "not compiled"
  },
  debug: {
    pausedStatus: "⏸  Paused · line {line}",
    runningStatus: "●  Running – stops at the next breakpoint",
    continue: "▶ Continue",
    stepOver: "↷ Step over",
    stepInto: "↓ Step into",
    stepOut: "↑ Step out",
    continueTip: "Continue (F5) – to the next breakpoint",
    stepOverTip: "Step over (F10) – runs the line without going into methods",
    stepIntoTip: "Step into (F11) – goes into the called method",
    stepOutTip: "Step out (⇧F11) – runs to the end of this method",
    barLabel: "Debugger",
    breakpointSet: "Set breakpoint (F9)",
    breakpointLater: "Applies from the next run",
    breakpointRemove: "Remove breakpoint (F9)",
    breakpointIgnored: "The program can't stop here",
    consolePaused: "Program paused – waiting for you",
    codeChanged: "You changed the code. The program is still running the old code – press Stop and run again to use the new code."
  },
  run: {
    hasErrors: "Your program still contains errors – see Problems.",
    outputLimit: "Your program printed a lot and was stopped (infinite loop?).",
    stopped: "■ Program was stopped.",
    ended: "■ Program finished.",
    endedError: "■ Program ended with an error (code {code}).",
    startFailed: "The program could not be started.",
    running: "▶ Running {file} …"
  },
  test: {
    blocked: "Your program is still running. Stop it, then you can test.",
    startFailed: "The tests could not be started."
  },
  problems: {
    helperSilent: "The Java helper did not respond.",
    none: "No problems found."
  },
  editor: {
    readonly: "This file is provided and cannot be changed.",
    readonlyGraded: "This submission is graded and can no longer be changed.",
    readonlyReference: "View only – copying works, editing does not.",
    saveFailed: "The file could not be saved."
  },
  panels: {
    back: "↙ Back to the main window",
    detachTip: "Open {panel} in its own window",
    chipTip: "{panel} is in its own window – click brings it to the front. Closing it brings it back."
  },
  kind: {
    pflicht: "Required",
    uebung: "Practice",
    bonus: "Bonus"
  },
  app: {
    loadFailed: "The exercises could not be loaded.",
    saveFailedRetry: "Your changes could not be saved. Please try again in a moment."
  },
  login: {
    welcome: "Welcome!",
    intro: "Enter your personal code. You will find it on the slip your teacher gave you.",
    codeLabel: "Your code",
    submit: "Log in",
    lost: "Lost your code? Ask your teacher – they can give you a new one. You only have to enter the code once.",
    or: "or",
    scratch: "Without a code: open Scratch",
    scratchHint: "In Scratch you write your own programs. They stay on this laptop only and are not submitted."
  },
  grade: {
    gradedOn: "Graded on {date}",
    gradedOnComments: "Graded on {date} · {n} comments",
    gradedOnComment: "Graded on {date} · 1 comment",
    feedbackDate: "graded on {date}",
    chip: "Graded"
  },
  hiding: {
    graded: "graded {date}",
    submittedOn: "submitted {date}",
    submitted: "submitted",
    late: "Deadline passed {date}",
    countOne: "1 exercise",
    countMany: "{n} exercises"
  },
  grouping: {
    other: "More exercises",
    progress: "{done} / {total} submitted"
  },
  benchName: {
    empty: "Please give the object a name.",
    invalid: "“{name}” is not a valid name. Allowed are letters, digits and _ (no digit at the start, no spaces).",
    reserved: "“{name}” is a reserved word in Java and cannot be used as a name.",
    taken: "There is already an object named “{name}”."
  },
  close: {
    title: "Really quit?",
    text: "You have not submitted your latest changes yet.",
    stay: "Keep working",
    leave: "Quit anyway"
  },
  newer: {
    title: "Newer submission from another device",
    text: "You submitted on another device on {when}. Your code here is different. Do you want to load that submission? Your code here will then be replaced.",
    keep: "Keep my version",
    load: "Load submission"
  },
  list: {
    view: "View",
    open: "Open",
    continue: "Continue",
    lastSubmitted: "Last submitted: {when}",
    until: "until {when}",
    chipSubmitted: "Submitted",
    chipSubmittedLate: "Submitted · late",
    chipDeadlinePassed: "Deadline passed · submission still possible",
    chipNew: "New",
    chipWip: "In progress",
    chipNotSubmitted: "Not submitted",
    more: "More",
    copyToScratch: "Copy to Scratch …",
    hide: "Hide",
    showAgain: "Show again",
    myExercises: "My exercises",
    offline: "Offline",
    connected: "Connected",
    loginWithCode: "Log in with code",
    offlineHint: "Offline – you see the exercises loaded last.",
    none: "No exercises available.",
    hidden: "Hidden",
    hiddenHide: "Collapse ▴",
    hiddenShow: "Show ▾",
    hiddenHint: "Graded exercises move here by themselves 7 days after grading. “Show again” brings an exercise back into the list.",
    scratchHintLocal: "Saved on this laptop only",
    scratchHintOwn: "Your own programs – no submission"
  },
  dialog: {
    cancel: "Cancel"
  },
  copy: {
    title: "Copy to Scratch",
    text: "“{title}” will be copied to Scratch as a program of your own – with the assignment and tests. What do you want to start with?",
    freshTitle: "Start fresh",
    freshSub: "with the exercise's starter code",
    mineTitle: "With my code",
    mineSub: "with your current state",
    mineSubTests: "with your current state ({tests})",
    confirm: "Copy"
  },
  handIn: {
    textChanged: "You changed your code since the last test. Test again before you submit.",
    textNever: "You have not tested your code yet.",
    textFailed: "There are still errors in your program. Do you really want to submit?",
    bugTip: "Bug report for your teacher",
    title: "Really submit?",
    countNumbers: "{passed} of {total}",
    countSuffix: " tests passed",
    later: "You can submit again later – the last submission counts.",
    keepWorking: "Keep working",
    anyway: "Submit anyway"
  },
  bug: {
    copyFailed: "Copying did not work.",
    saved: "Saved",
    saveFailed: "Saving did not work.",
    title: "Bug report",
    text: "Copy the report and send it to your teacher. It contains no passwords or codes.",
    close: "Close",
    saveAs: "Save as file …",
    copied: "Copied",
    copy: "Copy"
  },
  assign: {
    title: "Assignment",
    expand: "Expand assignment (Alt+2)",
    collapse: "Collapse assignment (Alt+2)",
    change: "Change …",
    deadlineUntil: "Submit by {when}",
    deadlinePassed: "Deadline passed",
    emptyTitle: "No assignment yet",
    emptyText: "You can add a Markdown file (.md) as the assignment. It will then be shown here.",
    pick: "Choose assignment …"
  },
  vars: {
    tab: "Variables",
    calls: "Calls",
    at: "{file}, line {line}",
    varsIn: "Variables in",
    object: "Object",
    array: "Array",
    more: "… {n} more",
    cut: "… ({n} characters)",
    stringLength: "{n} characters",
    notYet: "{name} appears here once line {line} has been executed.",
    notYetNoLine: "{name} appears here once the variable has been created.",
    legend: "Yellow: changed since the last stop.",
    running: "Program is running – values appear at the next stop.",
    unavailable: "The values could not be read.",
    none: "There are no variables here."
  },
  console: {
    clear: "Clear"
  },
  bottom: {
    expand: "Expand output (Alt+3)",
    collapse: "Collapse output (Alt+3)"
  },
  toolbar: {
    run: "▶ Run",
    stop: "■ Stop",
    test: "✓ Test",
    submitting: "Submitting …"
  },
  image: {
    readOnly: "{path} · read only",
    zoomOut: "Zoom out",
    zoomIn: "Zoom in",
    fit: "Fit",
    hint: "Ctrl + mouse wheel zooms · drag/scroll moves"
  },
  refpick: {
    title: "Open a file to look at",
    sub: "The file opens as its own tab, view only. You can copy from it but not change anything.",
    empty: "You have not worked on any other exercise yet.",
    exercises: "EXERCISES",
    hint: "Only exercises you have already worked on are listed here."
  },
  preview: {
    back: "← Close preview",
    chip: "Preview",
    modes: "Preview view",
    modeSolution: "Model solution",
    modeStarter: "Student view",
    strip: "Preview from the teacher web: you can change and test the code; nothing is saved or handed in. A new preview link replaces this preview.",
    fromEditor: "from the editor, {when}"
  },
  save: {
    failed: "Saving failed",
    saving: "Saving …",
    saved: "Saved"
  },
  benchDialog: {
    nameLabel: "Name of the object",
    hint: "Decimal numbers with a comma or a dot. For an object from the object bench, enter its name, e.g. {example}."
  },
  inspector: {
    title: "Inspector",
    back: "Back",
    close: "Close",
    fields: "FIELDS",
    noFields: "This object has no fields.",
    staticFields: "STATIC FIELDS",
    keep: "Put on object bench",
    foot: "Click an object to open it. “Put on object bench” gives it a name."
  },
  keep: {
    confirm: "Put"
  },
  result: {
    label: "Returned object",
    returned: "returned an object:",
    inspect: "Inspect"
  },
  benchStrip: {
    title: "OBJECTS",
    hint: "Right-click a class to create an object, right-click an object to call a method.",
    methodsOf: "Methods of {name}",
    inheritedFrom: "Inherited from {name}",
    inspect: "Inspect",
    remove: "Remove"
  },
  benchUi: {
    newObject: "New {name} object",
    create: "Create",
    call: "Call"
  },
  classDiagram: {
    label: "Class diagram",
    legend: "– – ▷ uses      ── ▷ extends",
    createObject: "Create object",
    statics: "Static methods",
    openInEditor: "Open in editor"
  },
  ws: {
    handInSavedLate: "Submission saved – late ({when})",
    handInSaved: "Submission saved – {when}",
    savedZip: "Saved as ZIP file.",
    chipSubmitted: "Submitted {when}",
    chipSubmittedLate: "Submitted · late {when}",
    newClass: "New class",
    className: "Class name",
    deleteFileText: "The file will be deleted from this laptop.",
    copiedToScratch: "Copied to Scratch – you will find it under “Scratch” in the exercise list.",
    back: "← Exercises",
    gradedStatus: "Submitted: {when} · read only",
    submitAgain: "Submit again",
    submit: "Submit",
    files: "Files",
    filesExpand: "Expand files (Alt+1)",
    filesCollapse: "Collapse files (Alt+1)",
    readOnly: "read only",
    commentsInFile: "Comments in this file",
    deleteClass: "Delete {path}",
    forReference: "For reference",
    openOther: "Open another file…",
    feedback: "Feedback"
  }
};
