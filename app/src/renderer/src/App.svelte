<script lang="ts">
  import { t } from "./lib/translate";
  import { onMount, tick } from "svelte";
  import { SvelteMap } from "svelte/reactivity";
  import type { AppNotice, AppSession, ExerciseList as ExerciseListData, NewerHandIn, OpenedExercise, OpenResult, PreviewInfo, PreviewMode, SaveStatus, StudentInfo } from "../../shared-types/api";
  import CloseDialog from "./lib/CloseDialog.svelte";
  import NewerHandInDialog from "./lib/NewerHandInDialog.svelte";
  import ExamBar from "./lib/ExamBar.svelte";
  import ExamProblem from "./lib/ExamProblem.svelte";
  import ExamStart from "./lib/ExamStart.svelte";
  import { saveStatusView } from "./lib/exam-ui";
  import ExamWorkspace from "./lib/ExamWorkspace.svelte";
  import ExerciseList from "./lib/ExerciseList.svelte";
  import Login from "./lib/Login.svelte";
  import type { EditorSession } from "./lib/session.svelte";
  import Workspace from "./lib/Workspace.svelte";

  let exercise = $state<OpenedExercise | undefined>();
  // The teacher preview (T120): shown above everything else, also before login; never in exam mode.
  let preview = $state<{ exercise: OpenedExercise; info: PreviewInfo; mode: PreviewMode; gen: number; show: boolean } | undefined>();
  let error = $state("");
  // Pushed by main, shown as a toast in every view; goes away by itself.
  let notice = $state<AppNotice | undefined>();
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  // Editor sessions that may hold unsaved edits: one in online mode, one per opened exercise in exam mode.
  const sessions = new SvelteMap<string, EditorSession>();
  let session = $state<AppSession | undefined>();
  let student = $state<StudentInfo | null>(null);
  let loginNotice = $state("");
  // Before login: the Scratch-only list (own programs, no backend); also where "← Aufgaben" returns to.
  let scratchOnly = $state(false);
  // Exam mode: undefined while loading, null before "Prüfung starten".
  let examName = $state<string | null | undefined>();
  let examExercises = $state.raw<ExerciseListData | undefined>();
  // Exam mode: result of the last write to the hand-in drive; undefined before the first one.
  let saveStatus = $state<SaveStatus | undefined>();
  // Exam mode: closing with changes that were not handed in (main asks).
  let confirmClose = $state(false);

  async function flushAll(): Promise<void> {
    await Promise.all([...sessions.values()].map((es) => es.flush()));
  }

  async function loadExam(): Promise<void> {
    try {
      const [name, list] = await Promise.all([window.jide.getExamName(), window.jide.listExercises()]);
      examExercises = list;
      examName = name;
    } catch {
      examExercises = { exercises: [], groups: [], errors: [t("ui.app.loadFailed")], offline: false };
      examName = null;
    }
  }

  async function startExam(name: string): Promise<string | undefined> {
    const r = await window.jide.startExam(name);
    if (!r.ok) return r.message;
    examName = r.name;
    return undefined;
  }

  onMount(() => {
    // Main waits for this before the window closes.
    window.jide.onFlushRequest(async () => {
      await flushAll();
    });
    const stopStatus = window.jide.onSaveStatus((s) => (saveStatus = s));
    const stopClose = window.jide.onCloseConfirm(() => (confirmClose = true));
    // The server no longer accepts the stored code (main has deleted it): back to the login.
    const leaveToLogin = async (notice: string): Promise<void> => {
      await flushAll().catch(() => undefined); // edits are local; never lose them
      exercise = undefined;
      student = null;
      scratchOnly = false;
      loginNotice = notice;
    };
    const stop = window.jide.onSessionExpired(leaveToLogin);
    const stopLoggedOut = window.jide.onLoggedOut(() => leaveToLogin(""));
    // Messages from main (e.g. a bad jide:// link), shown in every view including exam mode.
    const stopNotice = window.jide.onNotice((n) => {
      notice = n;
      clearTimeout(noticeTimer);
      noticeTimer = setTimeout(() => (notice = undefined), 8000);
    });
    // A practice link was imported: open it like a click in the list.
    const stopOpen = window.jide.onOpenExercise((id) => void openFromLink(id));
    // A teacher preview was fetched: shown instead of whatever is open; a new one replaces the open one.
    const stopPreview = window.jide.onOpenPreview((info) => void openPreview(info));
    window.jide.notifyAppReady(); // after subscribing: main sends queued links only now
    void window.jide.getSession().then((s) => {
      session = s;
      if (s.mode === "online") student = s.student;
      if (s.mode === "exam" && s.exam.status === "ok") void loadExam();
    });
    return () => {
      stop();
      stopLoggedOut();
      stopNotice();
      stopOpen();
      stopPreview();
      clearTimeout(noticeTimer);
      stopStatus();
      stopClose();
    };
  });

  // A newer hand-in from another device waits for the student's answer; the exercise opens after that.
  let newerHandIn = $state<(NewerHandIn & { id: string }) | undefined>();
  let newerBusy = $state(false);

  async function answerNewerHandIn(choice: "load" | "keep"): Promise<void> {
    const pending = newerHandIn;
    if (!pending || newerBusy) return;
    newerBusy = true;
    try {
      show(await window.jide.resolveNewerHandIn(pending.id, choice));
    } catch {
      error = t("msg.genericFailure");
    } finally {
      newerHandIn = undefined;
      newerBusy = false;
    }
  }

  function show(result: OpenResult): void {
    if (result.ok) {
      error = "";
      exercise = result.exercise;
    } else {
      error = result.message;
    }
  }

  async function open(id: string): Promise<void> {
    const result = await window.jide.openExercise(id);
    if (result.ok && result.newerHandIn) {
      error = "";
      newerHandIn = { id, ...result.newerHandIn };
      return;
    }
    show(result);
  }

  // Link-opened exercises are handled one after another (the open exercise is saved first).
  let linkQueue: Promise<void> = Promise.resolve();
  function openFromLink(id: string): Promise<void> {
    linkQueue = linkQueue.then(() => openFromLinkNow(id)).catch(() => undefined);
    return linkQueue;
  }

  function openPreview(info: PreviewInfo): Promise<void> {
    linkQueue = linkQueue.then(() => openPreviewNow(info)).catch(() => undefined);
    return linkQueue;
  }

  async function openPreviewNow(info: PreviewInfo): Promise<void> {
    notice = undefined;
    const s = session ?? (await window.jide.getSession());
    if (s.mode === "exam") return;
    if (exercise) {
      // Leave a normal exercise as "← Aufgaben" does; the preview's own files are never saved (its old id is gone).
      await sessions.get("current")?.flush();
      if (sessions.get("current") && !sessions.get("current")!.clean) {
        notice = { kind: "error", text: t("ui.app.saveFailedRetry") };
        return;
      }
      exercise = undefined;
    }
    const result = await window.jide.openExercise(info.id);
    if (!result.ok) {
      notice = { kind: "error", text: result.message };
      return;
    }
    preview = { exercise: result.exercise, info, mode: info.mode, gen: (preview?.gen ?? 0) + 1, show: true };
  }

  async function switchPreview(mode: PreviewMode): Promise<void> {
    const p = preview;
    if (!p || p.mode === mode) return;
    const result = await window.jide.previewSwitchMode(mode);
    if (!result.ok) {
      notice = { kind: "error", text: result.message };
      return;
    }
    // Unmount first: editor models are named by exercise id + path, so the new editor cannot exist before the old one is gone.
    if (preview?.info.id !== p.info.id) return; // closed or replaced meanwhile
    preview = { ...p, show: false };
    await tick();
    if (preview?.info.id !== p.info.id) return;
    preview = { ...p, exercise: result.exercise, mode, gen: p.gen + 1, show: true };
  }

  async function closePreview(): Promise<void> {
    preview = undefined; // unmounts the editor first, then the folder goes away
    await window.jide.previewClose().catch(() => undefined);
  }

  async function openFromLinkNow(id: string): Promise<void> {
    notice = undefined; // the "Übung wird geladen …" toast
    const s = session ?? (await window.jide.getSession());
    if (s.mode === "exam") return;
    if (exercise?.id === id) return; // already open
    if (exercise) {
      // Leave it as "← Aufgaben" does: save pending edits, stay if that fails.
      await sessions.get("current")?.flush();
      if (sessions.get("current") && !sessions.get("current")!.clean) {
        notice = { kind: "error", text: t("ui.app.saveFailedRetry") };
        return;
      }
      exercise = undefined;
    }
    await open(id);
  }
</script>

{#snippet content(s: AppSession)}
  {#if preview}
    {#if preview.show}
    {#key `${preview.info.id}:${preview.gen}`}
      <Workspace
        exercise={preview.exercise}
        canHandIn={false}
        detachable
        preview={{ mode: preview.mode, createdAt: preview.info.createdAt, onSwitch: (m) => void switchPreview(m), onClose: () => void closePreview() }}
        onBack={() => void closePreview()}
        registerSession={() => undefined}
      />
    {/key}
    {/if}
  {:else if s.mode === "online" && !student && !scratchOnly}
    <Login
      notice={loginNotice}
      onScratch={() => (scratchOnly = true)}
      onLoggedIn={(st) => {
        student = st;
        loginNotice = "";
      }}
    />
  {:else if exercise}
    {#key exercise.id}
      <Workspace
        {exercise}
        canHandIn={s.mode === "online" && !exercise.scratch && !exercise.graded}
        detachable={s.mode !== "exam"}
        canSaveAs={s.mode !== "exam"}
        canReference={s.mode !== "exam"}
        onBack={() => (exercise = undefined)}
        registerSession={(es) => (es ? sessions.set("current", es) : sessions.delete("current"))}
      />
    {/key}
  {:else}
    {#key scratchOnly}
      <ExerciseList {student} onOpen={open} {scratchOnly} onLogin={() => (scratchOnly = false)} />
    {/key}
    {#if error}
      <div class="toast" role="alert">{error}</div>
    {/if}
  {/if}
{/snippet}

{#if notice}
  <div class="toast notice" class:error={notice.kind === "error"} role="alert" data-testid="app-notice">{notice.text}</div>
{/if}
{#if newerHandIn}
  <NewerHandInDialog
    submittedAt={newerHandIn.submittedAt}
    busy={newerBusy}
    onLoad={() => void answerNewerHandIn("load")}
    onKeep={() => void answerNewerHandIn("keep")}
  />
{/if}
{#if confirmClose}
  <CloseDialog
    onStay={() => {
      confirmClose = false;
      window.jide.answerClose(false);
    }}
    onLeave={() => {
      confirmClose = false;
      window.jide.answerClose(true);
    }}
  />
{/if}
{#if !session}
  <!-- waiting for main -->
{:else if session.mode === "exam"}
  {@const exam = session.exam}
  <div class="exam-root">
    {#if exam.status === "config-error"}
      <ExamBar title="J;DE" info={t("ui.exam.programFolder", { path: exam.programDir })} />
      <ExamProblem
        heading={t("ui.exam.cannotStart")}
        text={t("ui.exam.configBroken")}
        label={t("ui.exam.configErrorLabel")}
        lines={[exam.message]}
        tone="error"
        footer={t("ui.exam.configFooter")}
      />
    {:else}
      <ExamBar
        title={typeof examName === "string" ? examName : exam.title}
        info={typeof examName === "string" ? "" : t("ui.exam.handInDrive", { path: exam.handInPath })}
        status={typeof examName === "string" ? saveStatusView(saveStatus, exam.handInPath) : undefined}
      />
      {#if exam.status === "no-jdk"}
        <ExamProblem
          heading={t("ui.exam.noJdk")}
          text={t("ui.exam.noJdkText")}
          label={t("ui.exam.noJdkLabel")}
          lines={exam.searched}
          tone="neutral"
          footer={t("ui.exam.noJdkFooter")}
        />
      {:else if examName === undefined || !examExercises}
        <!-- loading -->
      {:else if examName === null}
        <ExamStart
          title={exam.title}
          handInPath={exam.handInPath}
          count={examExercises.exercises.length}
          allowTests={exam.allowTests}
          errors={examExercises.errors}
          onStart={startExam}
        />
      {:else}
        <div class="exam-body">
          <ExamWorkspace exercises={examExercises.exercises} allowTests={exam.allowTests} handInPath={exam.handInPath} autosaveMs={exam.autosaveMs} {sessions} />
        </div>
      {/if}
    {/if}
  </div>
{:else}
  {@render content(session)}
{/if}

<style>
  .exam-root {
    height: 100%;
    display: flex;
    flex-direction: column;
  }
  .exam-body {
    flex: 1;
    min-height: 0;
  }
  .toast {
    position: fixed;
    right: 24px;
    bottom: 24px;
    background: var(--bg-dark);
    color: #fff;
    border-radius: 10px;
    padding: 12px 16px;
    font-size: 14px;
  }
  .toast.notice {
    z-index: 100;
  }
</style>
