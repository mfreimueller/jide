<!-- Blue line above the code of a file of another exercise (Figma: Schüler-App 45 / 45d). -->
<script lang="ts">
  import type { PanelReference } from "../../../shared-types/panel-messages";
  import { referenceInfo } from "./reference-ui";

  let { reference }: { reference: PanelReference } = $props();
</script>

<div class="info" data-testid="reference-info">{referenceInfo(reference.exerciseTitle, reference.status)}</div>

<style>
  .info {
    flex: none;
    background: var(--comment-bg);
    border-bottom: 1px solid var(--comment-border);
    color: var(--text-link);
    font-size: 12px;
    line-height: 16px;
    padding: 6px 14px;
  }
</style>
