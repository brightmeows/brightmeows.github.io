<script lang="ts">
  import type { PageData } from "./$types";

  import PostListPage from "#lib/components/content/PostListPage.svelte";
  import { m } from "#lib/paraglide/messages.js";

  let { data }: { data: PageData } = $props();
</script>

<PostListPage
  heading={m["content.category.reading"]()}
  intro={m["content.reading.intro"]()}
  meta={m["content.reading.book_summary"]({
    books: data.bookCount,
    chapters: data.chapterCount,
  })}
  entries={data.entries}
  active="reading"
/>
