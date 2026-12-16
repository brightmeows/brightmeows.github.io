<script lang="ts">
  import type { PageData } from "./$types";

  import PostCard from "#lib/components/content/PostCard.svelte";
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
    meta={m["content.reading.chapter_count"]({ count: data.posts.length })}
  >
    {#snippet title()}{READING_BOOKS.compendium}{/snippet}
  </PageHero>
{/snippet}

{#snippet contentPane()}
  {#if data.posts.length === 0}
    <div class="text-center text-white-70">{m["content.no_posts"]()}</div>
  {:else}
    <div class="flex flex-col gap-4">
      {#each data.posts as post (post.url)}
        <PostCard {post} />
      {/each}
    </div>
  {/if}
{/snippet}
