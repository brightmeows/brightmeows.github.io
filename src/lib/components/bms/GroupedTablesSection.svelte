<script lang="ts">
  import type { MirrorTableItem } from "@brightmeows/mirror/types";

  import MirrorTableRow from "./MirrorTableRow.svelte";

  import Checkbox from "#lib/components/ui/Checkbox.svelte";
  import DetailsPanel from "#lib/components/ui/DetailsPanel.svelte";
  import EmptyState from "#lib/components/ui/EmptyState.svelte";
  import ScrollSyncGroup from "#lib/components/ui/ScrollSyncGroup.svelte";
  import { badgeCountMd, btnChip } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { MirrorAdminUi, Tag1Group, Tag2Group } from "#lib/types/bms-view.js";
  import type { JsonPreviewHandle } from "#lib/types/ui.js";
  import { slugifyTag } from "#lib/utils/mirror-tables.js";

  // 值域与类型域同名合并是标准 TS 惯用法；oxlint 误报 no-redeclare（typescript-eslint 不报）
  // oxlint-disable-next-line no-redeclare
  const CheckboxState = {
    Unchecked: 0,
    Indeterminate: 1,
    Checked: 2,
  } as const;

  type CheckboxState = (typeof CheckboxState)[keyof typeof CheckboxState];

  interface Props {
    adminUi: MirrorAdminUi;
    groups?: Tag1Group[];
    selectedMap?: Record<string, boolean>;
    mirrorPreview?: JsonPreviewHandle | undefined;
    /** 是否显示删除按钮（已登录）。 */
    showDelete?: boolean;
    /** 删除进行中的目录名。 */
    deletingDir?: string | null;
    ondelete?: ((item: MirrorTableItem) => void) | undefined;
    /** 操作模式：打开后每行显示管理或删除入口。 */
    operationsMode?: boolean;
    /** 单行重抓回调；管理员健康列用。 */
    onrecheck?: ((item: MirrorTableItem) => void) | undefined;
    /** 当前正在派发重抓的行。 */
    recheckingUrl?: string | null;
  }

  let {
    adminUi,
    groups = [],
    selectedMap = $bindable({}),
    mirrorPreview,
    showDelete = false,
    deletingDir = null,
    ondelete,
    operationsMode = false,
    onrecheck,
    recheckingUrl = null,
  }: Props = $props();

  // 操作列只在操作模式打开时出现，默认列表保持六列
  const showActions = $derived(operationsMode);
  const showHealth = $derived(adminUi.isAdmin);
  const columnCount = $derived(6 + (showHealth ? 1 : 0) + (showActions ? 1 : 0));

  // 粘性表头：合并为单表后滚动时保持列名可见，贴着视口顶部，顶栏下滑时隐藏；
  // 行头列与列头的交叉格双向粘附，z 压过两个单向粘附
  const thSticky = "sticky top-0 z-10 bg-(--color-th-sticky)";
  const thCornerSticky = "sticky top-0 left-0 z-20 bg-(--color-th-sticky)";
  const tagAccentSm =
    "rounded-glass-xl bg-accent/30 px-5 py-1.5 text-[1rem] font-bold text-white shadow-[0_2px_8px_rgba(0,0,0,0.2)]";

  function scrollToTag1(tag1: string): void {
    const id = `tag1-group-${slugifyTag(tag1)}`;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function scrollToTag2(tag1: string, tag2: string): void {
    const id = `tag2-group-${slugifyTag(tag1)}-${slugifyTag(tag2)}`;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  function getTag1Urls(g: Tag1Group): string[] {
    const urls: string[] = [];
    for (const sg of g.subgroups) {
      for (const item of sg.items) {
        urls.push(item.url);
      }
    }
    return urls;
  }

  function getTag2Urls(sg: Tag2Group): string[] {
    return sg.items.map((item) => item.url);
  }

  function aggregateCheckboxState(urls: string[], map: Record<string, boolean>): CheckboxState {
    if (urls.length === 0) return CheckboxState.Unchecked;
    let selected = 0;
    for (const u of urls) if (map[u]) selected++;
    if (selected === 0) return CheckboxState.Unchecked;
    if (selected === urls.length) return CheckboxState.Checked;
    return CheckboxState.Indeterminate;
  }

  function tag1State(g: Tag1Group, map: Record<string, boolean>): CheckboxState {
    return aggregateCheckboxState(getTag1Urls(g), map);
  }

  function tag2State(sg: Tag2Group, map: Record<string, boolean>): CheckboxState {
    return aggregateCheckboxState(getTag2Urls(sg), map);
  }

  function onTag1Change(checked: boolean, g: Tag1Group): void {
    const next = { ...selectedMap };
    for (const url of getTag1Urls(g)) {
      next[url] = checked;
    }
    selectedMap = next;
  }

  function onTag2Change(checked: boolean, sg: Tag2Group): void {
    const next = { ...selectedMap };
    for (const url of getTag2Urls(sg)) {
      next[url] = checked;
    }
    selectedMap = next;
  }

  function onRowChange(checked: boolean, url: string): void {
    selectedMap = { ...selectedMap, [url]: checked };
  }
</script>

{#snippet tagNav()}
  <div class="flex flex-wrap items-start gap-x-5 gap-y-2">
    {#each groups as g (g.tag1)}
      <div class="flex flex-wrap items-center gap-2">
        <button class={btnChip} type="button" onclick={() => scrollToTag1(g.tag1)}>
          {g.tag1}
        </button>
        {#each g.subgroups as sg (sg.tag2)}
          <button class={btnChip} type="button" onclick={() => scrollToTag2(g.tag1, sg.tag2)}>
            {sg.tag2}
            <span class={badgeCountMd}>
              ({sg.items.length})
            </span>
          </button>
        {/each}
      </div>
    {/each}
  </div>
{/snippet}

{#if groups.length === 0}
  <EmptyState title={m["mirror.empty_title"]()} description={m["mirror.empty_desc"]()} />
{:else}
  <div class="flex flex-col gap-3">
    <ScrollSyncGroup watchKeys={groups}>
      {#snippet children({ setRef })}
        <!-- 宽屏常显标签导航；窄屏整块标签墙过高，保留折叠以免把列表推到两屏之后 -->
        <div class="hidden lg:block">
          <DetailsPanel
            summary={m["mirror.tag_nav"]()}
            hint={m["mirror.tag_nav_hint"]({ count: groups.length })}
            variant="plain"
            sub={true}
            collapsible={false}
          >
            {@render tagNav()}
          </DetailsPanel>
        </div>
        <div class="lg:hidden">
          <DetailsPanel
            summary={m["mirror.tag_nav"]()}
            hint={m["mirror.tag_nav_hint"]({ count: groups.length })}
            variant="plain"
            sub={true}
          >
            {@render tagNav()}
          </DetailsPanel>
        </div>

        <!-- 键盘滚动入口是响应式表格指南的强制项，region 非交互属 a11y 规则误报 -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
          class="table-wrapper cv-defer lg:overflow-visible"
          {@attach setRef}
          role="region"
          tabindex="0"
          aria-label={m["common.table_scroll_region"]()}
        >
          <table
            class="w-full min-w-200 table-fixed border-collapse max-sm:block max-sm:min-w-0 max-sm:table-auto"
          >
            <caption class="sr-only">{m["table.caption.mirror"]()}</caption>
            <colgroup class="max-sm:hidden">
              <col class="w-15" />
              <col class="w-30" />
              <col class="w-[320px]" />
              <col class="w-16" />
              {#if showHealth}<col class="w-28" />{/if}
              <col class="w-40" />
              <col class="w-40" />
              {#if showActions}<col class="w-28" />{/if}
            </colgroup>
            <thead class="max-sm:hidden">
              <tr>
                <th class="table-th-compact {thSticky}" scope="col">
                  {m["common.th_select"]()}
                </th>
                <th class="table-th-compact {thCornerSticky}" scope="col">
                  {m["common.th_symbol"]()}
                </th>
                <th class="table-th-compact {thSticky}" scope="col">
                  {m["common.th_name"]()}
                </th>
                <th class="table-th-compact {thSticky} px-2 whitespace-nowrap" scope="col">
                  {m["mirror.th_auth"]()}
                </th>
                {#if showHealth}
                  <th class="table-th-compact {thSticky} px-2 whitespace-nowrap" scope="col">
                    {m["mirror.th_health"]()}
                  </th>
                {/if}
                <th class="table-th-compact {thSticky}" scope="col">
                  {m["common.th_mirror"]()}
                </th>
                <th class="table-th-compact {thSticky}" scope="col">
                  {m["common.th_origin"]()}
                </th>
                {#if showActions}
                  <th class="table-th-compact {thSticky} px-2 whitespace-nowrap" scope="col">
                    {m["mirror.th_actions"]()}
                  </th>
                {/if}
              </tr>
            </thead>
            {#each groups as g (g.tag1)}
              {const tag1 = $derived(tag1State(g, selectedMap))}
              <tbody id={`tag1-group-${slugifyTag(g.tag1)}`} class="scroll-mt-20 max-sm:block">
                <tr class="max-sm:mb-2 max-sm:block">
                  <td
                    colspan={columnCount}
                    class="border-b-2 border-white-10 bg-black-30 px-4 py-2 max-sm:block"
                  >
                    <div class="flex items-center gap-3">
                      <Checkbox
                        ariaLabel={m["mirror.select_group_aria"]({ name: g.tag1 })}
                        checked={tag1 === CheckboxState.Checked}
                        indeterminate={tag1 === CheckboxState.Indeterminate}
                        onchange={(v: boolean) => onTag1Change(v, g)}
                      />
                      <span class={tagAccentSm}>{g.tag1}</span>
                    </div>
                  </td>
                </tr>
                {#each g.subgroups as sg (sg.tag2)}
                  {const tag2 = $derived(tag2State(sg, selectedMap))}
                  <tr
                    id={`tag2-group-${slugifyTag(g.tag1)}-${slugifyTag(sg.tag2)}`}
                    class="scroll-mt-20 max-sm:mb-2 max-sm:block"
                  >
                    <td
                      colspan={columnCount}
                      class="border-b border-white-5 bg-white-5 px-4 py-2 max-sm:block"
                    >
                      <div class="flex items-center gap-2">
                        <Checkbox
                          ariaLabel={m["mirror.select_group_aria"]({ name: sg.tag2 })}
                          checked={tag2 === CheckboxState.Checked}
                          indeterminate={tag2 === CheckboxState.Indeterminate}
                          onchange={(v: boolean) => onTag2Change(v, sg)}
                        />
                        <h3 class={tagAccentSm}>{sg.tag2}</h3>
                        <span class="text-[0.85rem] text-white-50">
                          ({sg.items.length})
                        </span>
                      </div>
                    </td>
                  </tr>
                  {#each sg.items as item (item.url)}
                    <MirrorTableRow
                      {item}
                      selected={!!selectedMap[item.url]}
                      onchange={(checked: boolean) => onRowChange(checked, item.url)}
                      {adminUi}
                      {showActions}
                      {showHealth}
                      canDelete={showDelete}
                      {onrecheck}
                      rechecking={recheckingUrl === item.url}
                      {mirrorPreview}
                      deleting={deletingDir === item.dir_name}
                      {ondelete}
                    />
                  {/each}
                {/each}
              </tbody>
            {/each}
          </table>
        </div>
      {/snippet}
    </ScrollSyncGroup>
  </div>
{/if}
