<script lang="ts">
	import ExerciseEditor from '#lib/components/ExerciseEditor.svelte';

	let { data } = $props();
</script>

{#key data.exerciseId}
	<ExerciseEditor course={data.course} initial={data.doc} isNew={false} savedAt={data.savedAt} usage={data.usage} harnessFile={data.harnessFile} />
{/key}
