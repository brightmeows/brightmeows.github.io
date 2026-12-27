<script lang="ts">
  import type { MirrorTableItem } from "@brightmeows/mirror/types";
  import { mirrorTablePath } from "@brightmeows/mirror/urls";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import RefreshCw from "@lucide/svelte/icons/refresh-cw";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";

  import MirrorTableEditRow from "./MirrorTableEditRow.svelte";

  import Button from "#lib/components/ui/Button.svelte";
  import Checkbox from "#lib/components/ui/Checkbox.svelte";
  import { jsonPreview } from "#lib/components/ui/JsonPreview.svelte";
  import ToggleButton from "#lib/components/ui/ToggleButton.svelte";
  import { btnDanger, btnGhostXs, btnIconPlain } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";
  import { getLocale } from "#lib/paraglide/runtime.js";
  import type { MirrorAdminUi } from "#lib/types/bms-view.js";
  import type { JsonPreviewHandle } from "#lib/types/ui.js";
  import { formatDate } from "#lib/utils/infra/date.js";
  import { staleNoticeText, tableLabelOf } from "#lib/utils/mirror-tables.js";
  import { clipboardFieldFeedback } from "#lib/utils/ui/clipboard.svelte.js";

  interface Props {
    item: MirrorTableItem;
    selected: boolean;
    onchange: (checked: boolean) => void;
    adminUi: MirrorAdminUi;
    /** 是否渲染行尾操作列（管理员或已登录用户）。 */
    showActions: boolean;
    /** 是否能执行删除（已登录）；管理员删除在编辑卡片内，贡献者在行尾。 */
    canDelete?: boolean;
    /** 管理员可见的健康列。 */
    showHealth: boolean;
    /** 单行重抓回调；管理员健康列用。 */
    onrecheck?: ((item: MirrorTableItem) => void) | undefined;
    /** 当前正在派发重抓的行。 */
    rechecking?: boolean;
    mirrorPreview?: JsonPreviewHandle | undefined;
    /** 删除进行中：按钮禁用。 */
    deleting?: boolean;
    ondelete?: ((item: MirrorTableItem) => void) | undefined;
  }

  let {
    item,
    selected,
    onchange,
    adminUi,
    showActions,
    canDelete = false,
    showHealth,
    onrecheck,
    rechecking = false,
    mirrorPreview,
    deleting = false,
    ondelete,
  }: Props = $props();

  let cb = clipboardFieldFeedback();

  const isExpanded = $derived(adminUi.expandedUrl === item.url);
  const columnCount = $derived(6 + (showHealth ? 1 : 0) + (showActions ? 1 : 0));
  const authTitle = $derived(
    item.protected === true ? m["mirror.protected_title"]() : m["mirror.unprotected_title"]()
  );
  const authActionTitle = $derived(m["mirror.auth_icon_action"]({ status: authTitle }));
  const deleteLabel = $derived(
    deleting ? m["mirror.deleting"]() : m["mirror.delete_aria"]({ name: tableLabelOf(item) })
  );
  const staleTitle = $derived(item.status === "stale" ? staleNoticeText(item) : undefined);
  const healthLabel = $derived(
    item.status === "stale"
      ? m["mirror.health_stale"]()
      : item.status === "ok"
        ? m["mirror.health_ok"]()
        : m["mirror.health_unknown"]()
  );
  const healthClass = $derived(
    item.status === "stale"
      ? "border-warning/60 bg-warning/20 text-warning-light"
      : item.status === "ok"
        ? "border-success/60 bg-success/20 text-success"
        : "border-white-20 bg-white-5 text-white-50"
  );
  const healthTitle = $derived(
    item.status === "stale"
      ? staleNoticeText(item)
      : item.last_success === undefined
        ? m["mirror.health_unknown_title"]()
        : m["mirror.health_last_success"]({
            date: formatDate(item.last_success, getLocale()),
          })
  );
</script>

<tr
  class="hover:bg-white-5 max-sm:mb-2 max-sm:grid max-sm:grid-cols-[auto_1fr_auto] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-2 max-sm:rounded-glass-md max-sm:bg-white-5 max-sm:p-3 last:[&>td]:border-b-0"
>
  <td
    class="table-td-compact wrap-break-word max-sm:col-start-1 max-sm:row-start-1 max-sm:border-0 max-sm:p-0"
  >
    <Checkbox
      ariaLabel={m["mirror.select_row_aria"]({ name: tableLabelOf(item) })}
      checked={selected}
      onchange={(v: boolean) => onchange(v)}
    />
  </td>
  <th
    scope="row"
    class="table-th-row-sticky table-td-compact text-left font-normal wrap-break-word max-sm:static max-sm:col-start-2 max-sm:row-start-1 max-sm:border-0 max-sm:bg-transparent max-sm:p-0"
  >
    {item.symbol ?? ""}
  </th>
  <td
    class="table-td-compact min-w-50 wrap-break-word max-sm:col-start-1 max-sm:col-end-4 max-sm:row-start-2 max-sm:min-w-0 max-sm:border-0 max-sm:p-0"
  >
    <div class="flex flex-wrap items-center gap-2">
      <strong
        {@attach jsonPreview({
          preview: mirrorPreview,
          trigger: "contextmenu",
          options: {
            value: item,
            label: `${item.name ?? m["mirror.default_name"]()} JSON`,
            maxHeightRem: 14,
          },
        })}
      >
        {item.name}
      </strong>
      {#if item.status === "stale"}
        <span
          class="inline-flex items-center rounded-glass-sm border border-warning/60 bg-warning/20 px-2 py-[0.15rem] text-[0.75rem] text-warning-light"
          title={staleTitle}
        >
          {m["mirror.stale_badge"]()}
        </span>
      {/if}
    </div>
  </td>
  <td
    class="table-td-compact px-2 max-sm:col-start-3 max-sm:row-start-1 max-sm:border-0 max-sm:p-0"
  >
    {#if adminUi.isAdmin}
      <button
        class={btnIconPlain}
        type="button"
        title={authActionTitle}
        aria-label={authActionTitle}
        onclick={() => adminUi.openEdit(item)}
      >
        {#if item.protected === true}
          <Check class="size-4 text-success" aria-hidden="true" strokeWidth={2.5} />
        {:else}
          <TriangleAlert class="size-4 text-amber-300" aria-hidden="true" />
        {/if}
      </button>
    {:else}
      <span
        class="flex size-7 items-center justify-center"
        title={authTitle}
        role="img"
        aria-label={authTitle}
      >
        {#if item.protected === true}
          <Check class="size-4 text-success" aria-hidden="true" strokeWidth={2.5} />
        {:else}
          <TriangleAlert class="size-4 text-amber-300" aria-hidden="true" />
        {/if}
      </span>
    {/if}
  </td>
  {#if showHealth}
    <td
      class="table-td-compact px-2 max-sm:col-start-1 max-sm:col-end-4 max-sm:row-start-5 max-sm:border-0 max-sm:p-0"
    >
      <div class="flex items-center justify-center gap-1">
        <span
          class="inline-flex items-center rounded-glass-sm border px-2 py-[0.15rem] text-[0.75rem] {healthClass}"
          title={healthTitle}
        >
          {healthLabel}
        </span>
        <button
          class={btnIconPlain}
          type="button"
          title={m["mirror.health_recheck"]()}
          aria-label={m["mirror.health_recheck_aria"]({ name: tableLabelOf(item) })}
          disabled={rechecking}
          onclick={() => onrecheck?.(item)}
        >
          <RefreshCw class="size-4 {rechecking ? 'animate-spin' : ''}" aria-hidden="true" />
        </button>
      </div>
    </td>
  {/if}
  <td
    class="table-td-compact min-w-32.5 wrap-break-word max-sm:col-start-1 max-sm:col-end-4 max-sm:row-start-3 max-sm:min-w-0 max-sm:border-0 max-sm:p-0"
  >
    <div class="flex items-center gap-1">
      <Button
        variant="gradient-blue"
        href={item.dir_name ? mirrorTablePath(item.dir_name) : item.url}
        size="xs"
        class="flex min-w-0 flex-1"
        external
      >
        {m["mirror.mirror_link"]()}
      </Button>
      {#if cb.copiedField === "mirror"}
        <span class="badge-copied">{m["common.copied_bang"]()}</span>
      {:else if cb.failedField === "mirror"}
        <span class="text-error">{m["common.copy_failed"]()}</span>
      {:else}
        <button
          class="flex-none {btnGhostXs}"
          type="button"
          onclick={() => cb.copy("mirror", new URL(item.url, window.location.origin).toString())}
          aria-label={m["mirror.copy_mirror_aria"]()}
        >
          <Copy class="size-4 shrink-0" aria-hidden="true" />
          {m["common.copy"]()}
        </button>
      {/if}
    </div>
  </td>
  <td
    class="table-td-compact min-w-32.5 wrap-break-word max-sm:col-start-1 max-sm:col-end-4 max-sm:row-start-4 max-sm:min-w-0 max-sm:border-0 max-sm:p-0"
  >
    {#if item.url_from}
      <div class="flex items-center gap-1">
        <Button
          variant="gradient-orange"
          href={item.url_from}
          size="xs"
          class="flex min-w-0 flex-1"
          external
        >
          {m["mirror.original_link"]()}
        </Button>
        {#if cb.copiedField === "original"}
          <span class="badge-copied">{m["common.copied_bang"]()}</span>
        {:else if cb.failedField === "original"}
          <span class="text-error">{m["common.copy_failed"]()}</span>
        {:else}
          <button
            class="flex-none {btnGhostXs}"
            type="button"
            onclick={() => cb.copy("original", item.url_from!)}
            aria-label={m["mirror.copy_original_aria"]()}
          >
            <Copy class="size-4 shrink-0" aria-hidden="true" />
            {m["common.copy"]()}
          </button>
        {/if}
      </div>
    {:else}
      <span class="text-white-50">{m["common.none"]()}</span>
    {/if}
  </td>
  {#if showActions}
    <td
      class="table-td-compact px-2 max-sm:col-start-1 max-sm:col-end-4 {showHealth
        ? 'max-sm:row-start-6'
        : 'max-sm:row-start-5'} max-sm:border-0 max-sm:p-0"
    >
      <div class="flex items-center gap-1">
        {#if adminUi.isAdmin}
          <ToggleButton
            size="xs"
            expanded={isExpanded}
            label={isExpanded ? m["mirror.collapse_edit"]() : m["mirror.manage"]()}
            onToggle={() => adminUi.toggleEdit(item)}
          />
        {:else if canDelete && item.protected !== true && ondelete}
          <button
            class={btnDanger}
            type="button"
            title={deleteLabel}
            aria-label={deleteLabel}
            disabled={deleting}
            onclick={() => ondelete(item)}
          >
            <Trash2 class="size-4 shrink-0" aria-hidden="true" />
            {deleting ? m["mirror.deleting"]() : m["common.delete"]()}
          </button>
        {/if}
      </div>
    </td>
  {/if}
</tr>

{#if adminUi.isAdmin && isExpanded}
  {#if adminUi.overviewState === "idle" || adminUi.overviewState === "loading"}
    <tr class="bg-black-30 max-sm:block last:[&>td]:border-b-0">
      <td colspan={columnCount} class="table-td-compact text-[0.9rem] text-white-60 max-sm:block">
        {m["mirror.loading_override"]()}
      </td>
    </tr>
  {:else}
    <MirrorTableEditRow
      {item}
      colCount={columnCount}
      override={adminUi.overrideOf(item)}
      busy={adminUi.busy}
      {canDelete}
      {deleting}
      tag1Options={adminUi.tag1Options}
      tag2Options={adminUi.tag2Options}
      nextTagOrder={adminUi.nextTagOrder}
      onauthorize={(item2: MirrorTableItem) => adminUi.authorize(item2)}
      ondisable={(note: string) => adminUi.disable(item, note)}
      onmetasave={(fields) => adminUi.saveMeta(item, fields)}
      onmetaclear={() => adminUi.clearMeta(item)}
      {ondelete}
    />
  {/if}
{/if}
