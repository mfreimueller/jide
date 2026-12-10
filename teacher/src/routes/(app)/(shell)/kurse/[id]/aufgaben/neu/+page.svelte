<script lang="ts">
	import ExerciseEditor from '#lib/components/ExerciseEditor.svelte';
	import { emptyDoc } from '#lib/editor_doc.js';

	let { data } = $props();
</script>

<ExerciseEditor course={data.course} initial={emptyDoc()} isNew savedAt={null} usage={null} />
