<script lang="ts">
  import ArrowRight from "@lucide/svelte/icons/arrow-right";
  import { onMount } from "svelte";

  import type { PageData } from "./$types";

  import ContentHub from "#lib/components/content/ContentHub.svelte";
  import PageShell from "#lib/components/layout/PageShell.svelte";
  import HomeHero from "#lib/components/pages/HomeHero.svelte";
  import { btnGhostXs } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { TocItem } from "#lib/types/ui.js";
  import { buildTocFromHeadings } from "#lib/utils/ui/toc.js";
  import { resolve } from "$app/paths";

  let { data }: { data: PageData } = $props();
  let tocItems = $state<TocItem[]>([]);

  onMount(() => {
    tocItems = buildTocFromHeadings({ minLevel: 2, maxLevel: 6 });
  });
</script>

<PageShell {tocItems} hero={heroPane} panes={[contentPane]} />

{#snippet heroPane()}
  <HomeHero />
{/snippet}

{#snippet contentPane()}
  <div class="mb-6 flex flex-wrap items-baseline justify-between gap-3">
    <h2 class="section-title m-0">{data.sectionTitle}</h2>
    <a class={btnGhostXs} href={resolve("/posts")}>
      {m["home.view_all"]()}
      <ArrowRight class="size-4 shrink-0" aria-hidden="true" />
    </a>
  </div>

  <ContentHub entries={data.entries} />
{/snippet}
