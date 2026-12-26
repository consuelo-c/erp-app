<script lang="ts">
	import NotesMark from './NotesMark.svelte';
</script>

<span class="labelled-notes-mark">
	<NotesMark />
	<span class="labelled-notes-mark__text" aria-hidden="true">Notas</span>
</span>

<style>
	.labelled-notes-mark {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		vertical-align: middle;
		color: var(--text-secondary);
	}

	.labelled-notes-mark__text {
		display: none;
		font-size: var(--text-sm);
	}

	@media (width >= 1024px) {
		.labelled-notes-mark__text {
			display: inline;
		}
	}
</style>
