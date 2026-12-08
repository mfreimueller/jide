<script lang="ts">
  import { t } from "./translate";
  import type { TestResult } from "../../../shared-types/api";
  import ContainsView from "./ContainsView.svelte";
  import TestBox from "./TestBox.svelte";
  import TestDiff from "./TestDiff.svelte";
  import {
    containsSummary,
    failSummary,
    firstDiffIndex,
    hasLineDiff,
    isContainsFail,
    passedSummary,
    splitAtLine,
    textLines
  } from "./diff-view";
  import { allPassed, countLabel, MSG_TESTS_FAILED, MSG_TESTS_OK } from "./test-state";

  /** The result list of the Tests panel; the same in the bottom panel and in the Tests window. */
  let {
    last,
    onopenat
  }: {
    last: { results: TestResult[]; summary: { passed: number; total: number } } | undefined;
    /** The "line N" link of an error message was clicked. */
    onopenat: (line: number) => void;
  } = $props();

  const ok = $derived(last ? allPassed(last.summary) : false);

  // T34/M16: every row can be opened. Passed rows start closed, the first failed row with a comparison open;
  // clicks override that per row, a new run resets it.
  const firstDiff = $derived(last ? firstDiffIndex(last.results) : -1);
  let isOpen = $state<Record<number, boolean>>({});
  $effect(() => {
    last;
    isOpen = {};
  });

  /** The grey text after the test name. */
  function summary(r: TestResult): string {
    if (r.status === "passed") return r.input !== undefined ? passedSummary(r.input) : "";
    if (r.status !== "failed") return "";
    if (r.match === "contains") return containsSummary(r.input);
    return hasLineDiff(r) ? failSummary(r.input, r.match) : "";
  }
</script>

<div class="tests" data-testid="tests">
  {#if last}
    <div class="banner" class:ok class:warn={!ok} data-testid="tests-banner">
      <span>{ok ? "✓" : "!"}</span>{ok ? MSG_TESTS_OK() : MSG_TESTS_FAILED()}
      <span class="spacer"></span>
      <span class="count">{countLabel(last.summary)}</span>
    </div>
    {#each last.results as r, i}
      {@const open = isOpen[i] ?? i === firstDiff}
      {@const parts = r.message ? splitAtLine(r.message, r.line) : undefined}
      {@const hasInput = r.input !== undefined && r.input !== ""}
      <div class="trow" data-testid="test-row" data-status={r.status}>
        <span class={r.status === "passed" ? "pass" : "fail"}>{r.status === "passed" ? "✓" : "✗"}</span>
        <div class="tbody">
          <button
            class="thead"
            aria-expanded={open}
            data-testid="test-head"
            onclick={() => (isOpen = { ...isOpen, [i]: !open })}
          >
            <span class="chev">{open ? "⌄" : "›"}</span>
            <span class="tname">{r.name}</span>
            {#if summary(r)}<span class="tsum">{summary(r)}</span>{/if}
          </button>
          {#if r.message}
            <div class="msgline" data-testid="test-message">
              {#if parts}{parts.before}<button class="lineref" data-testid="test-line-link" onclick={() => onopenat(r.line!)}>{t("ui.diff.lineWord", { line: r.line! })}</button>{parts.after}{:else}{r.message}{/if}
            </div>
          {/if}
          {#if r.hint}<div class="tnote" data-testid="test-hint">{r.hint}</div>{/if}
          {#if open}
            <div class="more" data-testid="test-more">
              {#if r.input !== undefined}
                {#if hasInput}<TestBox label={t("ui.tests.labelInput")} lines={textLines(r.input ?? "")} />{/if}
                {#if hasLineDiff(r)}
                  <TestDiff actual={r.actual ?? ""} expected={r.expected ?? ""} match={r.match} />
                {:else if isContainsFail(r)}
                  <ContainsView expected={r.expected ?? ""} actual={r.actual ?? ""} />
                {:else if r.status === "passed"}
                  <TestBox label={t("ui.tests.labelOutput")} variant="head" placeholder={t("ui.tests.noOutput")} lines={textLines(r.actual ?? "")} />
                {/if}
              {:else if r.call !== undefined}
                <TestBox label={t("ui.tests.labelCall")} lines={textLines(r.call)} />
                {#if hasLineDiff(r)}
                  <TestDiff actual={r.actual ?? ""} expected={r.expected ?? ""} match={r.match} />
                {:else if r.status === "passed"}
                  <TestBox label={t("ui.tests.labelResult")} variant="head" placeholder={t("ui.tests.noOutput")} lines={textLines(r.actual ?? "")} />
                {/if}
              {:else if r.code !== undefined}
                <TestBox label={t("ui.tests.labelCheck")} lines={textLines(r.code)} />
              {/if}
            </div>
          {/if}
        </div>
      </div>
    {/each}
  {:else}
    <p class="empty">{t("ui.tests.notTested")}</p>
  {/if}
</div>

<style>
  .tests {
    padding: 10px 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .banner {
    flex: none;
    border-radius: 10px;
    padding: 10px 14px;
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 14px;
    font-weight: 600;
  }
  .banner.warn {
    background: var(--bg-warn);
    color: var(--text-warn);
    border: 1px solid var(--border-warn);
  }
  .banner.ok {
    background: var(--bg-ok);
    color: var(--text-ok);
    border: 1px solid var(--border-ok);
  }
  .count {
    font-weight: 500;
    font-size: 13px;
  }
  .trow {
    font-size: 13px;
    display: flex;
    gap: 10px;
    align-items: flex-start;
    padding: 3px 4px;
  }
  .pass {
    color: var(--text-ok);
    font-weight: 700;
    width: 16px;
    flex: none;
  }
  .fail {
    color: var(--text-err);
    font-weight: 700;
    width: 16px;
    flex: none;
  }
  .tbody {
    min-width: 0;
    flex: 1;
  }
  .tnote {
    font-size: 12px;
    color: var(--text-faint);
    margin-top: 2px;
    margin-left: 18px;
  }
  .thead {
    font: inherit;
    display: flex;
    align-items: baseline;
    gap: 8px;
    width: 100%;
    padding: 0;
    border: none;
    background: none;
    text-align: left;
    color: inherit;
    cursor: pointer;
  }
  .chev {
    width: 10px;
    flex: none;
    color: var(--text-faint);
  }
  .tsum {
    font-family: var(--jide-code-font);
    font-size: 12px;
    color: var(--text-faint);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .msgline {
    font-size: 12.5px;
    color: var(--text-muted);
    margin-left: 18px;
    overflow-wrap: anywhere;
  }
  .lineref {
    font: inherit;
    padding: 0;
    border: none;
    background: none;
    color: var(--text-link);
    text-decoration: underline;
    cursor: pointer;
  }
  .more {
    margin: 6px 0 4px 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .empty {
    margin: 4px 10px;
    font-size: 13px;
    color: var(--text-faint);
  }
</style>
