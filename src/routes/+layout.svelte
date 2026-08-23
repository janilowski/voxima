<script lang="ts">
	import '../app.css';

	let { children } = $props();
</script>

<svelte:head>
	<meta name="theme-color" content="#f3f1eb" />
	<meta name="description" content="Voxima is a local-first long-form text-to-speech reader." />
</svelte:head>

{@render children()}
