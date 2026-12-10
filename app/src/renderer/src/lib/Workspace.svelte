<script lang="ts">
  import { t } from "./translate";
  import { onDestroy, onMount, untrack, type Snippet } from "svelte";
  import type { BottomTab } from "../../../shared-types/panel-windows";
  import { bottomPanelVisible, detachTip, panelLabel, chips, panelOfTab, remainingBottomTabs, type DetachablePanel } from "../../../shared-types/panel-windows";
  import type { OpenedExercise, PreviewMode, ReferenceExercise, ReportEnv } from "../../../shared-types/api";
  import { formatDate, formatDateTime, formatTime } from "../../../shared-types/datetime";
  import { commentCounts, feedbackDate } from "../../../shared-types/grade";
  import CopyToScratchDialog from "./CopyToScratchDialog.svelte";
  import GradeChip from "./GradeChip.svelte";
  import { handInToast } from "./exam-ui";
  import AssignmentPanel from "./AssignmentPanel.svelte";
  import BenchUi from "./BenchUi.svelte";
  import { BenchController } from "./bench.svelte";
  import BottomPanel from "./BottomPanel.svelte";
  import ClassDiagram from "./ClassDiagram.svelte";
  import CodeEditor, { type EditorDebug } from "./CodeEditor.svelte";
  import DebugBar from "./DebugBar.svelte";
  import { CLASSES_TAB } from "./class-state";
  import ImageViewer from "./ImageViewer.svelte";
  import ReferenceInfo from "./ReferenceInfo.svelte";
  import ReferencePicker from "./ReferencePicker.svelte";
  import ReferenceTab from "./ReferenceTab.svelte";
  import { referenceFrom } from "./reference-ui";
  import { layout, openBottom, SHORTCUT_PANEL, togglePanel } from "./layout.svelte";
  import {
    BOTTOM_BAR_HEIGHT,
    BOTTOM_MIN,
    clampSize,
    maxBottomHeight,
    maxSideWidth,
    SIDE_MIN,
    STRIP_WIDTH
  } from "./panel-layout";
  import PanelButton from "./PanelButton.svelte";
  import { debugShortcut, isRunShortcutKey, runShortcut } from "./run-shortcuts";
  import { PanelHub } from "./panel-hub.svelte";
  import { followDetachedPanels, isDetached, nextPanelEntry, panels } from "./panels.svelte";
  import PanelStrip from "./PanelStrip.svelte";
  import ResizeHandle from "./ResizeHandle.svelte";
  import { LiveCompiler } from "./problems.svelte";
  import { RunController } from "./run.svelte";
  import { TestController } from "./test.svelte";
  import HandInDialog from "./HandInDialog.svelte";
  import { EditorSession } from "./session.svelte";
  import BugReportDialog from "./BugReportDialog.svelte";
  import { buildReport, reasonLabel, reportFileName } from "./bug-report";
  import { eventLog } from "./event-log";
  import { editableContents, getLastTest, handInReason, planHandIn, type HandInPlan, type HandInReason } from "./test-state";
  import Toolbar from "./Toolbar.svelte";
  import TextDialog from "./TextDialog.svelte";
  import { canDeleteClass } from "./scratch-ui";

  let {
    exercise,
    canHandIn,
    onBack,
    registerSession,
    leading,
    assignmentHeading,
    allowTests = true,
    handInTarget,
    detachable = false,
    canSaveAs = false,
    canReference = false,
    preview
  }: {
    exercise: OpenedExercise;
    /** Online mode: show "Abgeben". */
    canHandIn: boolean;
    onBack: () => void;
    registerSession: (s: EditorSession | undefined) => void;
    /** Exam mode: replaces "← Aufgaben" and the title in the top bar (the exercise tabs). */
    leading?: Snippet;
    /** Exam mode: heading of the assignment panel ("Aufgabe 1: …"). */
    assignmentHeading?: string;
    /** Exam mode with `allowTests: false` passes false: no "Testen", no Tests tab. */
    allowTests?: boolean;
    /** Exam mode: the hand-in drive ("P:\"), named in the success toast. */
    handInTarget?: string;
    /** M10: panels can get their own window (⧉ buttons, chips). Never in exam mode. */
    detachable?: boolean;
    /** "Speichern unter …" (button and Datei menu): the project as a ZIP. Never in exam mode. */
    canSaveAs?: boolean;
    /** "+ Andere Datei öffnen…": files of other exercises as read-only tabs. Never in exam mode. */
    canReference?: boolean;
    /** Teacher preview (T120): header with "← Vorschau schließen", chip and the Musterlösung | Schüleransicht switch; no save status, no hand-in. */
    preview?: { mode: PreviewMode; createdAt: string; onSwitch: (mode: PreviewMode) => void; onClose: () => void };
  } = $props();

  // The exercise never changes for the lifetime of this component (App re-mounts it).
  // svelte-ignore state_referenced_locally
  const session = new EditorSession(exercise);
  // svelte-ignore state_referenced_locally
  registerSession(session);
  // svelte-ignore state_referenced_locally
  const problems = new LiveCompiler(session, exercise.id, session.hasClasses);
  // A graded hand-in is only read: nothing is compiled or run.
  // svelte-ignore state_referenced_locally
  const graded = exercise.graded;
  if (!graded) void problems.compileNow();
  // svelte-ignore state_referenced_locally
  const lineCommentCounts = commentCounts(graded?.lineComments ?? []);
  let copying = $state(false);
  let picking = $state(false);
  let bottomTab = $state<BottomTab>("Konsole");
  // svelte-ignore state_referenced_locally
  const run = new RunController(session, problems, exercise.id, exercise.mainFile, (tab) => (bottomTab = tab));
  // svelte-ignore state_referenced_locally
  const tests = exercise.hasTests && allowTests
    ? new TestController(session, problems, run, exercise.id, exercise.mainFile, (tab) => (bottomTab = tab))
    : undefined;
  // objectBench: the object bench of the Klassen tab (not in the graded view)
  // svelte-ignore state_referenced_locally
  const bench =
    exercise.objectBench === true && !graded
      ? new BenchController(session, problems, exercise.id, (tab) => (bottomTab = tab), () => run.state !== "idle")
      : undefined;
  let benchUi = $state<BenchUi>();
  const errorsByFile = $derived(problems.errorsByFile);
  onDestroy(() => {
    bench?.dispose();
    tests?.dispose();
    run.dispose();
    problems.dispose();
    registerSession(undefined);
    session.dispose();
  });

  // svelte-ignore state_referenced_locally
  let submittedAt = $state<string | null>(exercise.submittedAt);
  // svelte-ignore state_referenced_locally
  let late = $state(exercise.late);
  let handInBusy = $state(false);
  let toast = $state<{ kind: "ok" | "error"; text: string } | undefined>();
  let toastTimer: ReturnType<typeof setTimeout> | undefined;
  onDestroy(() => clearTimeout(toastTimer));

  function showToast(kind: "ok" | "error", text: string): void {
    toast = { kind, text };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toast = undefined), 8000);
  }

  let confirming = $state.raw<{ plan: HandInPlan; reason: HandInReason } | undefined>();
  /** The bug report (T44) on top of the confirmation; the text is fixed when it was opened. */
  let reportText = $state<string | undefined>();
  let reportName = $state("");
  // The exam has no bug report: its hand-in target (the drive) is only given in exam mode.
  const canReport = $derived(handInTarget === undefined);

  async function openReport(): Promise<void> {
    const decision = confirming;
    if (!decision) return;
    const now = new Date();
    let env: ReportEnv = { appVersion: "unbekannt", os: "unbekannt", mode: "online", packageVersion: null };
    try {
      env = await window.jide.reportEnv(exercise.id);
    } catch {
      // the report is still useful without the environment line
    }
    const last = getLastTest(exercise.id);
    reportName = reportFileName(exercise.id, now);
    reportText = buildReport({
      now,
      env,
      exerciseId: exercise.id,
      hasTests: exercise.hasTests,
      allowTests,
      testState: tests?.state ?? "idle",
      programRunning: run.state !== "idle",
      last: last && { at: last.at, summary: last.summary, snapshot: last.snapshot },
      current: editableContents(session.files, session.fileContents()),
      decision: { reason: decision.reason, confirm: decision.plan.confirm, summary: decision.plan.summary },
      events: eventLog.list()
    });
  }

  // Scratch programs: add / delete classes, pick the Angabe.
  // svelte-ignore state_referenced_locally
  const scratch = exercise.scratch === true;
  // svelte-ignore state_referenced_locally
  let assignmentMd = $state(exercise.assignment);
  let classDialog = $state.raw<{ kind: "add" } | { kind: "delete"; path: string } | undefined>();

  async function addClass(name: string): Promise<string | undefined> {
    const r = await window.jide.scratchAddClass(exercise.id, name);
    if (!r.ok) return r.message;
    const opened = await window.jide.openExercise(exercise.id);
    const file = opened.ok ? opened.exercise.files.find((f) => f.path === r.path) : undefined;
    if (file) {
      session.addFile(file);
      session.openFile(file.path);
      void problems.compileNow();
    }
    classDialog = undefined;
    return undefined;
  }

  async function deleteClass(path: string): Promise<string | undefined> {
    const r = await window.jide.scratchDeleteClass(exercise.id, path);
    if (!r.ok) return r.message;
    session.removeFile(path);
    void problems.compileNow();
    classDialog = undefined;
    return undefined;
  }

  async function pickAssignment(): Promise<void> {
    try {
      const r = await window.jide.scratchChooseAssignment(exercise.id);
      if (!r.ok) return showToast("error", r.message);
      if (r.canceled) return;
      const opened = await window.jide.openExercise(exercise.id);
      if (opened.ok) assignmentMd = opened.exercise.assignment;
    } catch {
      showToast("error", t("msg.genericFailure"));
    }
  }

  // Panels in their own windows (M10): this window keeps all state, the panel windows are views of it.
  // svelte-ignore state_referenced_locally
  const canDetach = detachable;
  const entryId = nextPanelEntry();
  let hub: PanelHub | undefined;
  if (canDetach) {
    panels.detached = [];
    // svelte-ignore state_referenced_locally
    window.jide.panels.enter(exercise.title, entryId);
    hub = new PanelHub({
      // svelte-ignore state_referenced_locally
      exercise,
      session,
      problems,
      run,
      tests,
      assignment: () => ({ markdown: assignmentMd, deadline: exercise.deadline, submittedAt, late, ...(preview ? { previewAt: preview.createdAt } : {}) }),
      canPickAssignment: scratch,
      pickAssignment: () => void pickAssignment()
    });
  }
  onMount(() => (canDetach ? followDetachedPanels() : undefined));
  onDestroy(() => {
    if (!canDetach) return;
    hub?.dispose();
    window.jide.panels.leave(entryId);
    panels.detached = [];
  });

  // The editor of this window reads and stores the breakpoints through the controller (M23).
  const editorDebug: EditorDebug = {
    state: () => run.debug.snapshot(),
    setBreakpoints: (path, now) => run.debug.setBreakpoints(path, now.lines, now.ring, now.ignored)
  };
  // A pause (or a click on a frame of the call stack) opens the file of the frame and shows its line, also in the Code window.
  $effect(() => {
    const p = run.debug.paused;
    const frame = p?.frames[run.debug.selectedFrame];
    if (frame) untrack(() => session.openAt(frame.file, frame.line));
  });

  function detachPanel(panel: DetachablePanel): void {
    void window.jide.panels.detach(panel);
  }
  // A pause shows the Variablen tab, so a collapsed Angabe panel opens. Only a new pause does it: collapsing it again
  // while paused sticks. A detached Angabe window is not affected.
  const pauseSeq = $derived(run.debug.paused?.seq ?? 0);
  $effect(() => {
    if (pauseSeq > 0 && !untrack(() => isDetached("assign"))) layout.assignCollapsed = false;
  });
  const bottomTabs = $derived(remainingBottomTabs(panels.detached, tests !== undefined));
  const codeDetached = $derived(isDetached("code"));
  const bottomShown = $derived(!graded && bottomPanelVisible(panels.detached, tests !== undefined));
  const panelChips = $derived(chips(panels.detached, t));

  /** The student picked a file in "Datei zum Nachschauen öffnen": read it, open it as a read-only tab. */
  async function pickReference(e: ReferenceExercise, path: string): Promise<string | undefined> {
    const r = await window.jide.readReferenceFile(e.id, path);
    if (!r.ok) return r.message;
    session.openReference({ exerciseId: e.id, exerciseTitle: r.title, path, status: r.status, content: r.content });
    picking = false;
    if (codeDetached) window.jide.panels.focus("code");
    return undefined;
  }

  /** A click in the file list: the file opens where the editor is (and that window comes to the front). */
  function openFromList(path: string): void {
    session.openFile(path);
    if (codeDetached) window.jide.panels.focus("code");
  }

  /** Flushes pending edits; asks first if the tests do not vouch for the code (SPEC 3.5), then uploads. */
  async function handIn(): Promise<void> {
    if (handInBusy || confirming) return;
    handInBusy = true;
    eventLog.add("Abgeben gedrückt");
    try {
      await session.flush();
      if (!session.clean) {
        eventLog.add("Abgeben abgebrochen: Änderungen nicht gespeichert");
        showToast("error", t("ui.app.saveFailedRetry"));
        return;
      }
      const current = editableContents(session.files, session.fileContents());
      const hasTests = exercise.hasTests && allowTests;
      const last = getLastTest(exercise.id);
      const plan = planHandIn(hasTests, last, current);
      const reason = handInReason(hasTests, last, current);
      eventLog.add(
        `Entscheidung: ${plan.confirm ? "nachfragen" : "nicht nachfragen"} (${reasonLabel(reason)}), Ergebnis an Abgabe: ${
          plan.summary ? `${plan.summary.passed} von ${plan.summary.total}` : "keins"
        }`
      );
      if (plan.confirm) {
        confirming = { plan, reason };
        return;
      }
      await upload(plan);
    } catch {
      showToast("error", t("msg.genericFailure"));
    } finally {
      handInBusy = false;
    }
  }

  async function confirmHandIn(): Promise<void> {
    const plan = confirming?.plan;
    confirming = undefined;
    if (!plan || handInBusy) return;
    eventLog.add("Nachfrage: Trotzdem abgeben");
    handInBusy = true;
    try {
      await upload(plan);
    } catch {
      showToast("error", t("msg.genericFailure"));
    } finally {
      handInBusy = false;
    }
  }

  async function upload(plan: HandInPlan): Promise<void> {
    const r = await window.jide.handIn(exercise.id, plan.summary);
    if (r.ok) {
      submittedAt = r.submittedAt;
      late = r.late;
      showToast(
        "ok",
        handInTarget !== undefined
          ? handInToast(handInTarget, r.submittedAt)
          : r.late
          ? t("ui.ws.handInSavedLate", { when: formatDateTime(r.submittedAt) })
          : t("ui.ws.handInSaved", { when: formatDateTime(r.submittedAt) })
      );
    } else {
      showToast("error", r.message);
    }
  }

  let saveAsBusy = false;
  /** Datei > Speichern unter … / the button: flushes pending edits, then main asks where to save the ZIP. */
  async function saveAs(): Promise<void> {
    if (!canSaveAs || saveAsBusy) return;
    saveAsBusy = true;
    try {
      await session.flush();
      if (!graded && !session.clean) {
        showToast("error", t("ui.app.saveFailedRetry"));
        return;
      }
      const r = await window.jide.saveProjectAs(exercise.id);
      if (!r.ok) showToast("error", r.message);
      else if (!r.canceled) showToast("ok", t("ui.ws.savedZip"));
    } catch {
      showToast("error", t("msg.genericFailure"));
    } finally {
      saveAsBusy = false;
    }
  }
  // The menu asks the focused window; only the workspace that is on screen answers.
  onMount(() =>
    canSaveAs
      ? window.jide.onSaveProjectRequest(() => {
          if (screenEl && screenEl.getClientRects().length > 0 && !confirming && !copying && !picking && !classDialog) void saveAs();
        })
      : undefined
  );

  /** "Abgegeben 10:44" for today, "Abgegeben Do, 12.11." otherwise. */
  function handInChip(iso: string): string {
    const today = formatDate(new Date().toISOString()) === formatDate(iso);
    return t(late ? "ui.ws.chipSubmittedLate" : "ui.ws.chipSubmitted", { when: today ? formatTime(iso) : formatDate(iso) });
  }

  // Panel layout (T29): the sizes live in the shared `layout`; here are only the container sizes for the limits.
  let screenEl: HTMLDivElement;
  let workWidth = $state(0);
  let centerHeight = $state(0);
  let dragStart = 0;

  const sideWidth = (collapsed: boolean, width: number): number => (collapsed ? STRIP_WIDTH : width);
  function dragFiles(delta: number): void {
    const max = maxSideWidth(workWidth, sideWidth(layout.assignCollapsed, layout.assignWidth));
    layout.filesWidth = clampSize(dragStart + delta, SIDE_MIN, max);
  }
  function dragAssign(delta: number): void {
    const max = maxSideWidth(workWidth, sideWidth(layout.filesCollapsed, layout.filesWidth));
    layout.assignWidth = clampSize(dragStart - delta, SIDE_MIN, max);
  }
  function dragBottom(delta: number): void {
    layout.bottomHeight = clampSize(dragStart - delta, BOTTOM_MIN, maxBottomHeight(centerHeight));
  }

  // Alt+1/2/3 toggle the panels. The listener sits on window in the capture phase, so Monaco and the
  // console (xterm) never see the key. Every mounted Workspace listens (the exam keeps one per tab),
  // but only the visible one reacts, so a key toggles exactly once.
  function onShortcut(e: KeyboardEvent): void {
    // paused in the debugger: F5 = Weiter, F10 = Schritt über, F11 = Schritt hinein, Shift+F11 = Schritt heraus
    const step = debugShortcut(e, run.debug.paused !== null);
    if (step !== undefined) {
      if (!screenEl || screenEl.getClientRects().length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) run.debug.control(step);
      return;
    }
    if (isRunShortcutKey(e)) {
      // F5 = Ausführen, Shift+F5 = Testen: only in the visible workspace, with the state of the buttons
      if (!screenEl || screenEl.getClientRects().length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat || confirming || copying || picking || classDialog) return;
      const action = runShortcut(e, { runnable: !graded, hasMain: exercise.mainFile !== undefined, runState: run.state, testsState: tests?.state });
      if (action === "run") void run.start();
      else if (action === "test") void tests?.start();
      return;
    }
    const panel = SHORTCUT_PANEL[e.code];
    if (!panel || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    if (!screenEl || screenEl.getClientRects().length === 0) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat) togglePanel(panel);
  }
  onMount(() => {
    window.addEventListener("keydown", onShortcut, true);
    return () => window.removeEventListener("keydown", onShortcut, true);
  });

  let leaving = false;
  async function back(): Promise<void> {
    if (leaving) return;
    leaving = true;
    await session.flush();
    leaving = false;
    // Stay if saving failed: leaving would drop the unsaved text.
    if (session.clean) onBack();
  }
</script>

<div class="screen" bind:this={screenEl}>
  {#if confirming && reportText !== undefined}
    <BugReportDialog report={reportText} fileName={reportName} onClose={() => (reportText = undefined)} />
  {:else if confirming}
    <HandInDialog
      reason={confirming.reason}
      summary={confirming.plan.summary}
      onCancel={() => {
        eventLog.add("Nachfrage: Weiterarbeiten");
        confirming = undefined;
      }}
      onConfirm={() => void confirmHandIn()}
      onReport={canReport ? () => void openReport() : undefined}
    />
  {/if}
  {#if classDialog?.kind === "add"}
    <TextDialog
      heading={t("ui.ws.newClass")}
      label={t("ui.ws.className")}
      confirmLabel={t("ui.scratch.create")}
      onCancel={() => (classDialog = undefined)}
      onSubmit={addClass}
      testid="class-dialog"
    />
  {:else if classDialog?.kind === "delete"}
    {@const path = classDialog.path}
    <TextDialog
      heading={t("ui.scratch.deleteTitle", { title: path })}
      text={t("ui.ws.deleteFileText")}
      badge="!"
      tone="danger"
      confirmLabel={t("ui.scratch.deleteConfirm")}
      onCancel={() => (classDialog = undefined)}
      onSubmit={() => deleteClass(path)}
      testid="class-dialog"
    />
  {/if}
  {#if picking}
    <ReferencePicker openId={exercise.id} onPick={pickReference} onCancel={() => (picking = false)} />
  {/if}
  {#if copying && graded}
    <CopyToScratchDialog
      exerciseId={exercise.id}
      title={exercise.title}
      onCancel={() => (copying = false)}
      onCopied={() => {
        copying = false;
        showToast("ok", t("ui.ws.copiedToScratch"));
      }}
    />
  {/if}
  <div class="topbar">
    {#if leading}
      {@render leading()}
    {:else if preview}
      <button class="btn ghost" onclick={() => preview.onClose()} data-testid="preview-close">{t("ui.preview.back")}</button>
      <span class="title">{exercise.title}</span>
      <span class="chip preview" data-testid="preview-chip">{t("ui.preview.chip")}</span>
    {:else}
      <button class="btn ghost" onclick={back}>{t("ui.ws.back")}</button>
      <span class="title">{exercise.title}</span>
      {#if scratch}<span class="chip grey" data-testid="scratch-chip">Scratch</span>{/if}
      {#if graded}<GradeChip symbol={graded.symbol} />{/if}
    {/if}
    {#if preview}
      <!-- no save status: nothing of a preview is saved -->
    {:else if graded}
      <span class="status" data-testid="graded-status">{t("ui.ws.gradedStatus", { when: formatDateTime(graded.submittedAt) })}</span>
    {:else if session.saveState === "error"}
      <span class="status err" title={session.saveError} data-testid="save-status">{t("ui.save.failed")}</span>
    {:else if session.saveState === "saving"}
      <span class="status" data-testid="save-status">{t("ui.save.saving")}</span>
    {:else}
      <span class="status" data-testid="save-status">{t("ui.save.saved")}</span>
    {/if}
    {#if submittedAt && !graded && !preview}
      <span class="chip" class:done={!late} class:late-hand={late} data-testid="handed-in">{handInChip(submittedAt)}</span>
    {/if}
    {#each panelChips as c (c.panel)}
      <button class="panel-chip" data-tip={c.tip} aria-label={c.text} onclick={() => window.jide.panels.focus(c.panel)} data-testid="panel-chip-{c.panel}">
        {panelLabel(c.panel, t)}
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M13 9.5V12a1.5 1.5 0 0 1-1.5 1.5h-7A1.5 1.5 0 0 1 3 12V5a1.5 1.5 0 0 1 1.5-1.5H7M13.5 2.5 8 8M10 2.5h3.5V6" />
        </svg>
      </button>
    {/each}
    <span class="spacer"></span>
    {#if preview}
      <div class="seg" role="group" aria-label={t("ui.preview.modes")} data-testid="preview-switch">
        <button class="seg-item" class:active={preview.mode === "solution"} aria-pressed={preview.mode === "solution"} onclick={() => preview.mode !== "solution" && preview.onSwitch("solution")} data-testid="preview-mode-solution">{t("ui.preview.modeSolution")}</button>
        <button class="seg-item" class:active={preview.mode === "starter"} aria-pressed={preview.mode === "starter"} onclick={() => preview.mode !== "starter" && preview.onSwitch("starter")} data-testid="preview-mode-starter">{t("ui.preview.modeStarter")}</button>
      </div>
    {/if}
    {#if canSaveAs}
      <button class="btn ghost" onclick={() => void saveAs()} data-testid="save-as">{t("menu.saveAs")}</button>
    {/if}
    {#if graded}
      <button class="btn" onclick={() => (copying = true)} data-testid="copy-to-scratch">{t("ui.list.copyToScratch")}</button>
    {:else}
      <Toolbar
        {run}
        {tests}
        canRun={exercise.mainFile !== undefined}
        hasBench={exercise.objectBench === true}
        handIn={canHandIn
          ? { label: submittedAt ? t("ui.ws.submitAgain") : t("ui.ws.submit"), busy: handInBusy, onClick: () => void handIn() }
          : undefined}
      />
    {/if}
  </div>
  {#if preview}
    <div class="preview-strip" data-testid="preview-strip">{t("ui.preview.strip")}</div>
  {/if}
  <div class="work" bind:clientWidth={workWidth}>
    {#if layout.filesCollapsed}
      <PanelStrip side="left" label={t("ui.ws.files")} tip={t("ui.ws.filesExpand")} onclick={() => togglePanel("files")} testid="files" />
    {/if}
    <div class="files" class:collapsed={layout.filesCollapsed} style:width="{layout.filesWidth}px" data-testid="file-list">
      <div class="pane-head">
        <span class="pane-title">{t("ui.ws.files")}</span>
        {#if scratch}
          <PanelButton icon="plus" tip={t("ui.ws.newClass")} place="below-right" onclick={() => (classDialog = { kind: "add" })} testid="add-class" />
        {/if}
        <PanelButton icon="left" tip={t("ui.ws.filesCollapse")} onclick={() => togglePanel("files")} testid="files-collapse" />
      </div>
      <div class="file-scroll">
      {#each session.files as f (f.path)}
        <button
          class="file"
          class:active={session.active === f.path}
          onclick={() => openFromList(f.path)}
        >
          <span class="java" class:ro={!f.editable}>J</span>{f.path}
          {#if !f.editable}<span class="lock">{t("ui.ws.readOnly")}</span>{/if}
          {#if errorsByFile.get(f.path)}<span class="err" data-testid="file-errors">{errorsByFile.get(f.path)}</span>{/if}
          {#if lineCommentCounts.get(f.path)}<span class="badge" data-testid="file-comments" title={t("ui.ws.commentsInFile")}>💬 {lineCommentCounts.get(f.path)}</span>{/if}
          {#if scratch && canDeleteClass(f.path, exercise.mainFile, exercise.importedFiles)}
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <span
              class="del"
              role="button"
              tabindex="-1"
              aria-label={t("ui.ws.deleteClass", { path: f.path })}
              onclick={(e) => {
                e.stopPropagation();
                classDialog = { kind: "delete", path: f.path };
              }}
              data-testid="delete-class">×</span
            >
          {/if}
        </button>
      {/each}
      {#each session.images as img (img.path)}
        <button
          class="file"
          class:active={session.active === img.path}
          onclick={() => openFromList(img.path)}
          data-testid="image-file"
        >
          <span class="java img">
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="#fff" stroke-width="1.2" stroke-linejoin="round" aria-hidden="true">
              <rect x="0.8" y="0.8" width="8.4" height="8.4" rx="1" />
              <path d="M1.5 8 L4 4.8 L5.8 6.8 L7 5.6 L8.6 8" />
            </svg>
          </span>{session.label(img.path)}
        </button>
      {/each}
      {#if session.references.length > 0}
        <div class="pane-title ref-title" data-testid="reference-section">{t("ui.ws.forReference")}</div>
        {#each session.references as r (r.key)}
          <button class="file ref" class:active={session.active === r.key} onclick={() => openFromList(r.key)} data-testid="reference-file-row">
            <span class="java ro">J</span>
            <span class="ref-name">
              <span class="ref-file">{r.path}</span>
              <span class="ref-from">{referenceFrom(r.exerciseTitle)}</span>
            </span>
            <!-- svelte-ignore a11y_click_events_have_key_events -->
            <span
              class="del shown"
              role="button"
              tabindex="-1"
              aria-label={t("ui.reference.closeTab", { path: r.path })}
              onclick={(e) => {
                e.stopPropagation();
                session.closeReference(r.key);
              }}
              data-testid="reference-close">×</span
            >
          </button>
        {/each}
      {/if}
      {#if canReference}
        <button class="open-other" onclick={() => (picking = true)} data-testid="open-reference">+&nbsp; {t("ui.ws.openOther")}</button>
      {/if}
      </div>
    </div>
    {#if !layout.filesCollapsed}
      <ResizeHandle dir="col" begin={() => (dragStart = layout.filesWidth)} apply={dragFiles} testid="files-handle" />
    {/if}
    <div class="center-col" bind:clientHeight={centerHeight}>
      {#if !codeDetached}
      <div class="tabbar">
        <div class="tabs" data-testid="tabs">
          {#each session.openTabs as p (p)}
            {@const ref = session.referenceOf(p)}
            {#if ref}
              <ReferenceTab reference={ref} active={session.active === p} onopen={() => session.openFile(p)} onclose={() => session.closeReference(p)} />
            {:else}
              <button class="tab" class:active={session.active === p} onclick={() => session.openFile(p)}>{session.label(p)}</button>
            {/if}
          {/each}
        </div>
        {#if canDetach && !graded}
          <span class="tab-action"><PanelButton icon="external" tip={detachTip("code", t)} place="below-right" onclick={() => detachPanel("code")} testid="detach-code" /></span>
        {/if}
      </div>
      {#if graded && graded.comment.trim() !== ""}
        <div class="feedback" data-testid="feedback">
          <div class="feedback-head">
            <span class="feedback-title">{t("ui.ws.feedback")}</span>
            <span class="feedback-date">{feedbackDate(graded.gradedAt)}</span>
          </div>
          <p class="feedback-text" data-testid="feedback-text">{graded.comment}</p>
        </div>
      {/if}
      {#if session.referenceOf(session.active)}
        <ReferenceInfo reference={session.referenceOf(session.active)!} />
      {/if}
      {#if !graded}
        <DebugBar state={run.debug.snapshot()} onControl={(op) => run.debug.control(op)} />
      {/if}
      <CodeEditor {session} hidden={!session.editorVisible} debug={editorDebug} />
      {#if session.hasClasses}
        <ClassDiagram
          hidden={session.active !== CLASSES_TAB}
          exerciseId={exercise.id}
          classes={problems.outline}
          uncompiled={problems.uncompiled}
          compiled={problems.compileSettled}
          onOpen={(file, line) => session.openAt(file, line)}
          onMember={bench ? (c, kind, m) => benchUi?.start(c, kind, m) : undefined}
          memberDisabled={bench?.disabledReason}
        />
        {#if bench}
          <BenchUi bind:this={benchUi} {bench} classes={problems.outline} hidden={session.active !== CLASSES_TAB} />
        {/if}
      {/if}
      {#if !session.editorVisible && session.active !== CLASSES_TAB}
        {#each session.images.filter((i) => i.path === session.active) as img (img.path)}
          <ImageViewer path={img.path} svg={img.svg} />
        {/each}
      {/if}
      {/if}
      {#if !graded}
        {#if !layout.bottomCollapsed && !codeDetached && bottomShown}
          <ResizeHandle dir="row" begin={() => (dragStart = layout.bottomHeight)} apply={dragBottom} testid="bottom-handle" />
        {/if}
        <BottomPanel
          bind:tab={bottomTab}
          visibleTabs={bottomTabs}
          {problems}
          {session}
          {run}
          {tests}
          collapsed={layout.bottomCollapsed}
          fill={codeDetached}
          height={layout.bottomHeight}
          ontoggle={() => togglePanel("bottom")}
          onopen={openBottom}
          ondetach={canDetach ? (tab) => detachPanel(panelOfTab(tab)) : undefined}
        />
      {/if}
      {#if toast}
        <div
          class="toast"
          class:error={toast.kind === "error"}
          style:bottom="{graded || !bottomShown || codeDetached ? 20 : (layout.bottomCollapsed ? BOTTOM_BAR_HEIGHT : layout.bottomHeight) + 20}px"
          role="status"
          data-testid="toast"
        >
          <span class="mark">{toast.kind === "ok" ? "✓" : "!"}</span>{toast.text}
        </div>
      {/if}
    </div>
    {#if !layout.assignCollapsed && !isDetached("assign")}
      <ResizeHandle dir="col" begin={() => (dragStart = layout.assignWidth)} apply={dragAssign} testid="assign-handle" />
    {/if}
    {#if !isDetached("assign")}
    <AssignmentPanel
      markdown={assignmentMd}
      onpick={scratch ? () => void pickAssignment() : undefined}
      heading={assignmentHeading}
      title={exercise.title}
      deadline={exercise.deadline}
      {submittedAt}
      {late}
      previewAt={preview?.createdAt}
      collapsed={layout.assignCollapsed}
      width={layout.assignWidth}
      ontoggle={() => togglePanel("assign")}
      ondetach={canDetach ? () => detachPanel("assign") : undefined}
      debug={run.debug}
      onselectframe={(i) => run.debug.selectFrame(i)}
    />
    {/if}
  </div>
</div>

<style>
  .screen {
    height: 100%;
    display: flex;
    flex-direction: column;
    background: var(--bg-app);
  }
  .seg {
    display: flex;
    gap: 2px;
    padding: 3px;
    background: var(--bg-subtle);
    border: 1px solid var(--border);
    border-radius: 8px;
    flex: none;
  }
  .seg-item {
    border: 0;
    background: transparent;
    font: inherit;
    font-size: 13px;
    font-weight: 500;
    color: var(--text-muted);
    padding: 4px 12px;
    border-radius: 6px;
    cursor: pointer;
    white-space: nowrap;
  }
  .seg-item.active {
    background: var(--bg-panel);
    color: var(--text);
    font-weight: 600;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
  }
  .preview-strip {
    flex: none;
    background: var(--preview-strip-bg);
    border-bottom: 1px solid var(--preview-strip-border);
    color: var(--preview-strip-text);
    font-size: 12px;
    padding: 7px 20px;
  }
  /* Too little room: the status gives way first, then the title; both stay on one line. */
  .status {
    font-size: 12px;
    color: var(--text-faint);
    white-space: nowrap;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    flex-shrink: 100;
  }
  .topbar .title {
    white-space: nowrap;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .topbar .btn.ghost {
    flex: none;
    white-space: nowrap;
  }
  .status.err {
    color: var(--text-err);
  }
  .work {
    flex: 1;
    display: flex;
    min-height: 0;
  }
  .files {
    flex: none;
    box-sizing: border-box;
    background: var(--bg-panel);
    border-right: 1px solid var(--border);
    padding: 14px 10px;
    display: flex;
    flex-direction: column;
  }
  .files.collapsed {
    display: none;
  }
  .file-scroll {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
    overflow-y: auto;
  }
  .pane-head {
    display: flex;
    align-items: center;
    padding: 0 0 4px;
  }
  .pane-title {
    flex: 1;
    font-size: 11px;
    font-weight: 600;
    line-height: 16px;
    color: var(--text-faint);
    text-transform: uppercase;
    letter-spacing: 0.06em;
    padding: 4px 8px;
  }
  .file {
    font: inherit;
    font-size: 13px;
    text-align: left;
    border: none;
    background: none;
    padding: 7px 10px;
    border-radius: 6px;
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--text-2);
    cursor: pointer;
  }
  .file.active {
    background: var(--bg-selected);
    color: var(--text-link);
    font-weight: 500;
  }
  .file .lock {
    margin-left: auto;
    font-size: 11px;
    color: var(--text-faint);
  }
  .file .err {
    margin-left: auto;
    font-size: 11px;
    color: #fff;
    background: #e5484d;
    border-radius: 999px;
    padding: 0 6px;
  }
  .file .del {
    margin-left: auto;
    display: none;
    width: 18px;
    height: 18px;
    align-items: center;
    justify-content: center;
    border-radius: 4px;
    font-size: 15px;
    line-height: 1;
    color: var(--text-faint);
  }
  .file:hover .del,
  .file:focus-within .del {
    display: flex;
  }
  .file .del.shown {
    display: flex;
  }
  .file .del:hover {
    background: var(--bg-err);
    color: var(--text-err);
  }
  .ref-title {
    flex: none;
    margin-top: 10px;
  }
  .file.ref {
    align-items: center;
  }
  .ref-name {
    display: flex;
    flex-direction: column;
    min-width: 0;
    flex: 1;
  }
  .ref-file {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ref-from {
    font-size: 11px;
    font-weight: 400;
    color: var(--text-faint);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .open-other {
    font: inherit;
    font-size: 12px;
    font-weight: 500;
    text-align: left;
    background: none;
    border: 1px dashed var(--border);
    border-radius: 6px;
    padding: 7px 10px;
    color: var(--text-muted);
    cursor: pointer;
  }
  .open-other:hover {
    background: var(--bg-neutral);
  }
  .file .badge {
    margin-left: auto;
    font-size: 11px;
    line-height: 16px;
    color: var(--text-link);
    background: var(--bg-selected);
    border-radius: 999px;
    padding: 0 6px;
  }
  .file.active .badge {
    background: var(--bg-panel);
  }
  .feedback {
    flex: none;
    background: var(--feedback-bg);
    border-bottom: 1px solid var(--border);
    padding: 12px 16px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .feedback-head {
    display: flex;
    align-items: baseline;
    gap: 8px;
  }
  .feedback-title {
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
  }
  .feedback-date {
    font-size: 12px;
    color: var(--text-faint);
  }
  .feedback-text {
    margin: 0;
    font-size: 14px;
    line-height: 21px;
    color: var(--text);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .file .lock + .err {
    margin-left: 0;
  }
  .java {
    width: 16px;
    height: 16px;
    border-radius: 4px;
    background: #f76b15;
    color: #fff;
    font-size: 9px;
    font-weight: 700;
    display: flex;
    align-items: center;
    justify-content: center;
  }
  .java.img {
    background: var(--icon-img);
  }
  .java.ro {
    background: var(--icon-grey);
  }
  .center-col {
    position: relative;
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .toast {
    position: absolute;
    right: 24px;
    background: var(--bg-dark);
    color: #fff;
    border-radius: 10px;
    padding: 12px 16px;
    font-size: 14px;
    display: flex;
    gap: 10px;
    align-items: center;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
  }
  .toast .mark {
    color: #7ce2a6;
    font-weight: 700;
  }
  .toast.error .mark {
    color: #ffb4b6;
  }
  .tabbar {
    height: 38px;
    flex: none;
    background: var(--bg-subtle);
    border-bottom: 1px solid var(--border);
    display: flex;
    padding-right: 8px;
  }
  .tabs {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: flex-end;
    padding: 0 8px;
    gap: 2px;
  }
  .tab {
    font: inherit;
    font-size: 13px;
    border: none;
    background: none;
    padding: 8px 14px;
    border-radius: 6px 6px 0 0;
    color: var(--text-muted);
    cursor: pointer;
  }
  .tab-action {
    align-self: center;
    display: flex;
  }
  .panel-chip {
    position: relative;
    flex: none;
    font: inherit;
    font-size: 12px;
    line-height: 16px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 10px;
    border: 1px solid var(--border-strong);
    border-radius: 999px;
    background: var(--bg-subtle);
    color: var(--text-2);
    cursor: pointer;
    white-space: nowrap;
  }
  .panel-chip:hover {
    background: var(--bg-selected);
  }
  .panel-chip:hover::after {
    content: attr(data-tip);
    position: absolute;
    top: calc(100% + 6px);
    left: 0;
    z-index: 30;
    background: var(--bg-dark);
    color: #fff;
    font-size: 12px;
    line-height: 16px;
    padding: 6px 10px;
    border-radius: 6px;
    pointer-events: none;
  }
  .tab.active {
    background: var(--bg-panel);
    color: var(--text);
    font-weight: 500;
  }
</style>
