<script lang="ts" module>
  import type { PanelDebugState } from "../../../shared-types/panel-messages";

  /** What the editor needs of the debugger (M23): reads the state, stores breakpoint changes. Main window: the controller; Code window: messages to the main window. */
  export interface EditorDebug {
    state: () => PanelDebugState;
    setBreakpoints: (path: string, now: GutterLines) => void;
  }
</script>

<script lang="ts">
  import { onMount } from "svelte";
  import type { GutterLines } from "./breakpoint-gutter";
  import { gutterMark, gutterTip } from "./breakpoint-lines";
  import { t } from "./translate";
  import { editorFont, editorLineHeight, startEditorFont } from "./editor-font.svelte";
  import { expandSuggestDetailsOnce } from "./completion/widget";
  import { CODE_FONT_FAMILY, codeFontReady, monaco, monacoThemeName } from "./monaco";
  import type { EditorSession } from "./session.svelte";

  let { session, hidden = false, debug }: { session: EditorSession; hidden?: boolean; debug?: EditorDebug } = $props();
  let container: HTMLDivElement;

  let live: monaco.editor.IStandaloneCodeEditor | undefined;
  /** Tooltip of the glyph margin (dark, like the other tooltips of the app); positioned at the hovered line. */
  let tip = $state<{ top: number; left: number; text: string } | undefined>();

  // Breakpoints (M23): the gutter reports changes to the owner; what the owner knows is shown. Not in the graded view.
  $effect(() => {
    if (!debug || session.graded) return;
    const gutter = session.gutter;
    gutter.onChange = (path, now) => debug.setBreakpoints(path, now);
    gutter.ringNew = () => debug.state().plainRunning;
    return () => {
      gutter.onChange = undefined;
      gutter.ringNew = () => false;
    };
  });
  $effect(() => {
    if (!debug || session.graded) return;
    const s = debug.state();
    for (const f of session.files) session.gutter.apply(f.path, s.breakpoints[f.path] ?? [], s.deferred[f.path] ?? [], s.ignored[f.path] ?? []);
  });
  // The paused line of the selected frame; gone after an edit of its file (the line numbers would not match any more).
  $effect(() => {
    if (!debug) return;
    const s = debug.state();
    const frame = s.paused?.frames[s.selectedFrame];
    session.gutter.showPaused(frame && !s.editedFiles.includes(frame.file) ? { file: frame.file, line: frame.line } : undefined);
  });

  // Menu changes (and the size arriving after the editor was created) reach every editor here.
  $effect(() => {
    const fontSize = editorFont.size;
    live?.updateOptions({ fontSize, lineHeight: editorLineHeight(fontSize) });
  });

  /** Click in the gutter and F9 toggle a breakpoint; a pale dot shows where a click would set one. */
  function wireBreakpoints(editor: monaco.editor.IStandaloneCodeEditor): void {
    const hover = editor.createDecorationsCollection();
    const clearHover = (): void => {
      hover.clear();
      tip = undefined;
    };
    editor.onMouseDown((e) => {
      if (e.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || !e.event.leftButton || !e.target.position) return;
      if (session.canBreak(session.active)) session.gutter.toggle(session.active, e.target.position.lineNumber);
      clearHover();
    });
    editor.onMouseMove((e) => {
      const line = e.target.position?.lineNumber;
      if (e.target.type !== monaco.editor.MouseTargetType.GUTTER_GLYPH_MARGIN || line === undefined || !session.canBreak(session.active)) return clearHover();
      const now = session.gutter.read(session.active);
      const mark = gutterMark(now.lines, now.ring, line, now.ignored);
      hover.set(mark === undefined ? [{ range: new monaco.Range(line, 1, line, 1), options: { glyphMarginClassName: "jide-bp-hover" } }] : []);
      const text = { set: "ui.debug.breakpointSet", remove: "ui.debug.breakpointRemove", later: "ui.debug.breakpointLater", ignored: "ui.debug.breakpointIgnored" } as const;
      const info = editor.getLayoutInfo();
      tip = {
        top: editor.getTopForLineNumber(line) - editor.getScrollTop(),
        left: info.glyphMarginLeft + info.glyphMarginWidth + 4,
        text: t(text[gutterTip(mark)])
      };
    });
    editor.onMouseLeave(clearHover);
    editor.onDidScrollChange(clearHover);
    editor.addCommand(monaco.KeyCode.F9, () => {
      const line = editor.getPosition()?.lineNumber;
      if (line !== undefined && session.canBreak(session.active)) session.gutter.toggle(session.active, line);
    });
  }

  onMount(() => {
    startEditorFont();
    let editor: monaco.editor.IStandaloneCodeEditor | undefined;
    let cancelled = false;
    // Create the editor only once the bundled code font is loaded, so Monaco measures
    // character widths with JetBrains Mono (otherwise cursor and selection drift).
    void codeFontReady.then(() => {
      if (cancelled) return;
      editor = monaco.editor.create(container, {
        model: null,
        theme: monacoThemeName(),
        fontFamily: CODE_FONT_FAMILY,
        fontSize: editorFont.size,
        lineHeight: editorLineHeight(editorFont.size),
        fontLigatures: false,
        bracketPairColorization: { enabled: false },
        guides: { bracketPairs: false, highlightActiveBracketPair: false },
        wordBasedSuggestions: "off",
        minimap: { enabled: false },
        automaticLayout: true,
        scrollBeyondLastLine: false,
        glyphMargin: !session.graded
      });
      live = editor;
      monaco.editor.remeasureFonts();
      expandSuggestDetailsOnce(editor);
      if (!session.graded) wireBreakpoints(editor);
      session.attach(editor);
    });
    return () => {
      cancelled = true;
      live = undefined;
      if (editor) session.detachEditor(editor);
      editor?.dispose();
    };
  });
</script>

<div class="editor-wrap" class:hidden>
  <div class="editor" bind:this={container}></div>
  {#if tip}
    <div class="bp-tip" style:top="{tip.top}px" style:left="{tip.left}px" data-testid="bp-tip">{tip.text}</div>
  {/if}
</div>

<style>
  .editor-wrap {
    flex: 1;
    min-height: 0;
    position: relative;
    background: var(--bg-panel);
  }
  .editor {
    height: 100%;
  }
  /* Hidden, not unmounted, while an image is shown: models, undo history and view state stay alive. */
  .editor-wrap.hidden {
    display: none;
  }
  .bp-tip {
    position: absolute;
    z-index: 30;
    background: var(--bg-dark);
    color: #fff;
    font-size: 11.5px;
    line-height: 16px;
    padding: 5px 8px;
    border-radius: 6px;
    white-space: nowrap;
    pointer-events: none;
  }

  /* Gutter marks and the paused line (Figma 46/47). Monaco renders the decorations outside this component, hence :global. */
  :global(.jide-bp),
  :global(.jide-bp-hover) {
    position: relative;
  }
  :global(.jide-bp::before),
  :global(.jide-bp-hover::before) {
    content: "";
    position: absolute;
    left: 4px;
    top: 50%;
    width: 10px;
    height: 10px;
    margin-top: -5px;
    box-sizing: border-box;
    border-radius: 50%;
    background: #e5484d;
  }
  :global(.jide-bp-hover::before) {
    background: #f6bfc1;
  }
  /* the debugger said the program can't stop on this line: grey next to the red dot, readable in light and dark */
  :global(.jide-bp-ignored::before) {
    background: #a8acb3;
  }
  :global(.jide-bp-ring::before) {
    background: transparent;
    border: 2px solid #e5484d;
  }
  :global(.jide-paused-line) {
    background: #fff1b8;
  }
  :global(.jide-paused-margin) {
    background: #fff1b8;
    box-shadow: inset 3px 0 0 #f5a524;
  }
  @media (prefers-color-scheme: dark) {
    :global(.jide-paused-line),
    :global(.jide-paused-margin) {
      background: #3a2c06;
    }
  }
</style>
