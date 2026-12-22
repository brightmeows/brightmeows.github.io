<script lang="ts">
  import type { LevelRefItem } from "@brightmeows/bms/format";

  import InlineEmpty from "#lib/components/ui/InlineEmpty.svelte";
  import LoadingProgress from "#lib/components/ui/LoadingProgress.svelte";
  import { m } from "#lib/paraglide/messages.js";
  import { errorMessageOf } from "#lib/utils/infra/error.js";
  import { fetchStream, FetchStreamError } from "#lib/utils/infra/fetch-stream.js";
  import { progressDetail, progressView } from "#lib/utils/infra/progress.js";
  import { resolveUrl } from "#lib/utils/infra/url.js";

  interface Props {
    headerUrl?: string;
    hasData?: boolean;
    loadState?: "idle" | "loading" | "done" | "not-found" | "error";
  }

  let {
    headerUrl = undefined,
    hasData = $bindable(false),
    loadState = $bindable("idle"),
  }: Props = $props();

  let levelRefData = $state<LevelRefItem[]>([]);
  let loadErrorMessage = $state("");
  let loadProgress = $state({ loaded: 0, total: 0 });

  let requestToken = 0;

  // 宽松表格密度：表头与单元格共享底色与边框，内边距比紧凑档宽一级
  const thRoomy =
    "border-b-2 border-white-10 bg-accent/20 px-4 py-3 text-left font-semibold text-white";
  const tdRoomy = "border-b border-white-5 px-4 py-3 text-white-90";

  let hasContent = $derived(levelRefData.length > 0);
  let loadProgressView = $derived(progressView(loadProgress.loaded, loadProgress.total));

  let tableHalves = $derived.by(() => {
    const midIndex = Math.ceil(levelRefData.length / 2);
    return [
      { id: "left" as const, items: levelRefData.slice(0, midIndex) },
      { id: "right" as const, items: levelRefData.slice(midIndex) },
    ];
  });

  function buildLevelRefUrl(headerUrlRaw: string): string {
    try {
      let url = headerUrlRaw;
      if (!/^https?:\/\//i.test(url)) {
        url = resolveUrl(headerUrlRaw);
      }
      const parts = url.split("/");
      parts[parts.length - 1] = "level-ref.json";
      return parts.join("/");
    } catch (err) {
      console.error("构建 level-ref.json URL 失败:", err);
      return "";
    }
  }

  async function loadLevelRefData(header: string | undefined): Promise<void> {
    if (!header) return;

    requestToken += 1;
    const token = requestToken;

    loadState = "loading";
    loadErrorMessage = "";
    loadProgress = { loaded: 0, total: 0 };

    try {
      const levelRefUrl = buildLevelRefUrl(header);
      if (!levelRefUrl) {
        loadState = "error";
        loadErrorMessage = m["levelref.url_build_failed"]();
        return;
      }

      const { response, bytes } = await fetchStream(levelRefUrl, undefined, (progress) => {
        if (token !== requestToken) return;
        loadProgress = { loaded: progress.loaded, total: progress.total };
      });
      if (token !== requestToken) return;

      if (response.ok) {
        const data = JSON.parse(new TextDecoder().decode(bytes)) as LevelRefItem[];
        if (token !== requestToken) return;

        if (Array.isArray(data)) {
          levelRefData = data;
          hasData = data.length > 0;
          loadState = "done";
        } else {
          console.warn("level-ref.json 格式不正确，应为数组");
          hasData = false;
          loadState = "error";
          loadErrorMessage = m["levelref.bad_format"]();
        }
      } else if (response.status === 404) {
        hasData = false;
        loadState = "not-found";
      } else {
        throw new Error(`HTTP ${response.status} ${response.statusText}`);
      }
    } catch (err) {
      if (token !== requestToken) return;
      if (err instanceof FetchStreamError && err.status === 404) {
        hasData = false;
        loadState = "not-found";
        return;
      }
      console.error("加载难度对照表数据失败:", err);
      hasData = false;
      loadState = "error";
      loadErrorMessage = errorMessageOf(err, m["common.unknown_error"]());
    }
  }

  $effect(() => {
    void loadLevelRefData(headerUrl);
  });

  $effect(() => {
    hasData = hasContent;
  });
</script>

{#if loadState === "loading"}
  <LoadingProgress
    variant="compact"
    message={m["levelref.loading"]()}
    progress={loadProgressView.determinate ? loadProgressView.percent : -1}
    detail={progressDetail(loadProgress.loaded, loadProgress.total)}
  />
{:else if loadState === "error"}
  <div class="message-error">
    {m["common.load_failed_with_error"]({ error: loadErrorMessage })}
  </div>
{:else if hasContent}
  <div class="flex flex-wrap items-start justify-center gap-8">
    {#each tableHalves as half (half.id)}
      <div class="min-w-[18rem] flex-1">
        <!-- 键盘滚动入口是响应式表格指南的强制项，region 非交互属 a11y 规则误报 -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
          class="table-wrapper"
          role="region"
          tabindex="0"
          aria-label={m["common.table_scroll_region"]()}
        >
          <table class="w-full table-fixed border-collapse">
            <caption class="sr-only">{m["table.caption.levelref"]()}</caption>
            <colgroup>
              {#each ["40%", "60%"] as w (w)}
                <col style={`width: ${w}`} />
              {/each}
            </colgroup>
            <thead>
              <tr>
                {#each [m["levelref.col_level"](), m["levelref.col_ref"]()] as label (label)}
                  <th class="{thRoomy} text-center" scope="col">
                    {label}
                  </th>
                {/each}
              </tr>
            </thead>
            <tbody>
              {#each half.items as item (item.level)}
                <tr class="hover:bg-white-5 last:[&>td]:border-b-0">
                  <th scope="row" class="table-th-row-sticky {tdRoomy} text-center font-normal">
                    {item.level}
                  </th>
                  <td class="{tdRoomy} text-center">
                    {item.ref}
                  </td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>
    {/each}
  </div>
{:else}
  <InlineEmpty text={m["levelref.empty"]()} />
{/if}
