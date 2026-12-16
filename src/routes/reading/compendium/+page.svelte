<script lang="ts">
  import type { PageData } from "./$types";

  import PostTimeline from "#lib/components/content/PostTimeline.svelte";
  import PageHero from "#lib/components/layout/PageHero.svelte";
  import PageShell from "#lib/components/layout/PageShell.svelte";
  import { READING_BOOKS } from "#lib/constants/content.js";
  import { m } from "#lib/paraglide/messages.js";

  let { data }: { data: PageData } = $props();
</script>

<PageShell hero={heroPane} panes={[contentPane]} />

{#snippet heroPane()}
  <PageHero
    titleText={READING_BOOKS.compendium}
    intro={m["content.reading.compendium_intro"]()}
    meta={m["content.reading.chapter_count"]({ count: data.entries.length })}
  >
    {#snippet title()}{READING_BOOKS.compendium}{/snippet}
  </PageHero>
{/snippet}

{#snippet contentPane()}
  {#if data.entries.length === 0}
    <div class="text-center text-white-70">{m["content.no_posts"]()}</div>
  {:else}
    <PostTimeline entries={data.entries} showCategory={false} />
  {/if}
{/snippet}
