<script lang="ts">
  import type { MirrorTableItem } from "@brightmeows/mirror/types";
  import type { DisabledEntry } from "@brightmeows/mirror/user-layer";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import Plus from "@lucide/svelte/icons/plus";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { onMount, tick } from "svelte";

  import GroupedTablesSection from "#lib/components/bms/GroupedTablesSection.svelte";
  import MirrorAdminPanel from "#lib/components/bms/MirrorAdminPanel.svelte";
  import MirrorUserActions from "#lib/components/bms/MirrorUserActions.svelte";
  import SelectedTablesPanel from "#lib/components/bms/SelectedTablesPanel.svelte";
  import PageHero from "#lib/components/layout/PageHero.svelte";
  import PageShell from "#lib/components/layout/PageShell.svelte";
  import Checkbox from "#lib/components/ui/Checkbox.svelte";
  import { createConfirmDialog } from "#lib/components/ui/confirm-dialog.svelte.js";
  import ConfirmDialog from "#lib/components/ui/ConfirmDialog.svelte";
  import DetailsPanel from "#lib/components/ui/DetailsPanel.svelte";
  import JsonPreview from "#lib/components/ui/JsonPreview.svelte";
  import LoadingProgress from "#lib/components/ui/LoadingProgress.svelte";
  import {
    btnChip,
    btnChipOnAccent,
    btnChipOnWarning,
    btnGhostMd,
    btnInputClear,
    inputPanel,
  } from "#lib/constants/ui-classes.js";
  import { mirrorAdminDeps } from "#lib/controllers/mirror-admin.deps.js";
  import {
    authorizeTable,
    deleteMirrorTable,
    disableTable,
    initialMirrorAdminState,
    loadMirrorList,
    loadOverviewIfNeeded,
    openAdminEdit,
    recheckMirrorTable,
    runAdminMutation,
    saveTableMeta,
    toggleAdminEdit,
    type AdminContext,
    type AdminMutationResult,
    type MirrorAdminState,
  } from "#lib/controllers/mirror-admin.js";
  import type { TrashEntry } from "#lib/data/api/mirror-admin-api.js";
  import { auth } from "#lib/data/store/auth-store.svelte.js";
  import { searchConverters } from "#lib/data/store/search-converters.svelte.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { MirrorAdminUi, MirrorMetaFields } from "#lib/types/bms-view.js";
  import type { AsyncState } from "#lib/types/common.js";
  import type { JsonPreviewHandle, TocItem } from "#lib/types/ui.js";
  import { progressDetail, progressView } from "#lib/utils/infra/progress.js";
  /**
   * 镜像列表页规格：登录入口在顶栏（全局共享登录态 store），配额剩余在列表页
   * 操作区（与“我删除的表”同行，写后实时刷新）。hero 动作行承载复制清单、
   * 教程与添加表入口：添加表是页面级动作，点击后表单在列表区顶部展开并滚动
   * 到位，未登录点击给登录提示；hero meta 槽放收录声明（默认未经原作者同意、
   * 移除联系站长；三语一份 key，单表页经 BmsTablePage 的 disclaimer prop
   * 共用）。列表卡顶部是默认展开的用法说明（可折叠），其下搜索框独占一行，
   * 匹配计数贴其下，筛选行（已授权、操作模式、管理区）排再下一行。
   * 登录后每行出现行尾操作列（管理员铅笔、贡献者
   * 删除图标，受保护行不显删除）；表状态由授权图标列承担，管理员点图标开编辑
   * 卡片、非管理员只读。无卡片行，全部难度表始终显示，标签浏览是 plain 子折叠，
   * API 故障呈错误态。页面内写操作经带 `?t=` 的拉取穿透 60 秒边缘缓存
   * （MANIFEST_MAX_AGE）即时刷新，其他访客可能读到缓存期内的旧清单。
   * 管理员编辑卡在查看行下方 colspan 展开，与表详情页的条目详情表单同构
   * （查看行保持、下方展开编辑区），两页行级两态口径一致，非“整行替换”。
   */
  import {
    buildSearchNeedles,
    collectTagValues,
    filterTables,
    findMetaOverride,
    groupByTags,
    nextTagOrder,
    sourceUrlOf,
    tableLabelOf,
  } from "#lib/utils/mirror-tables.js";
  import { clipboardFieldFeedback } from "#lib/utils/ui/clipboard.svelte.js";
  import { buildGroupTocItems } from "#lib/utils/ui/toc.js";

  /**
   * 镜像列表页：清单加载与筛选分组、用户操作区与管理区。清单状态走
   * AsyncState；管理区状态转移（总览缓存、写操作串行、编辑卡展开）在
   * controllers/mirror-admin（可单测），本页只持状态、弹确认与拼 i18n 文案。
   * hero 并排复制两份清单：tables.json 指向镜像页、tables_ori.json 仅把 url
   * 换回原链接（供 BeMusicSeeker 按原站地址导入或去重）；列表卡顶部用法说明
   * 写整份清单的导入步骤、两份清单的区别与单表导入方式。
   */
  const tablesJsonPath = "/bms/table/mirror/tables.json";
  const tablesOriJsonPath = "/bms/table/mirror/tables_ori.json";
  const pageTitle = m["mirror.page_title"]();

  // 清单三态与数据（数据另行持有：治理动作会做本地即时变更再重拉）
  let listState = $state<AsyncState<MirrorTableItem[]>>({ phase: "loading" });
  let listProgress = $state({ loaded: 0, total: 0 });
  let tables = $state<MirrorTableItem[]>([]);
  let selectedMap = $state<Record<string, boolean>>({});
  let searchQuery = $state("");
  let showProtectedOnly = $state(false);
  let operationsMode = $state(false);
  let tocItems = $state<TocItem[]>([]);

  const cb = clipboardFieldFeedback();

  // 登录态在共享 store（与顶栏同源）：非空时列表行显示删除按钮
  /** MirrorUserActions 实例：删除后刷新其配额与回收站列表。 */
  let userActions = $state<{ refresh: () => Promise<void> } | undefined>(undefined);
  let deletingDir = $state<string | null>(null);
  let recheckingUrl = $state<string | null>(null);

  let mirrorPreview = $state<JsonPreviewHandle | undefined>(undefined);

  // 添加表入口在 hero 动作行，表单与未登录提示展开在列表区顶部的
  // mirror-add-slot 内；列表始终显示。入口离表单远，状态更新后滚动到位。
  let addTableOpen = $state(false);
  let addTableNotice = $state<string | null>(null);

  async function toggleAddTable(): Promise<void> {
    await auth.ensureLoaded();
    if (auth.user === null) {
      addTableNotice = m["mirror.add_login_required"]();
    } else {
      addTableNotice = null;
      addTableOpen = !addTableOpen;
    }
    await tick();
    document.getElementById("mirror-add-slot")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  // ---- 管理交互（仅 ADMIN_LOGIN 角色可见，服务端权限不变） ----
  let admin = $state<MirrorAdminState>(initialMirrorAdminState());
  let adminProgress = $state({ loaded: 0, total: 0 });
  let adminPanelOpen = $state(false);
  let currentHash = $state("");

  const isAdmin = $derived(auth.status === "ready" && auth.user?.role === "admin");
  const listProgressView = $derived(progressView(listProgress.loaded, listProgress.total));

  // 标签编辑建议：现有值去重排序，新标签序号取现有最大值加一
  const tag1Options = $derived(collectTagValues(tables, "tag1"));
  const tag2Options = $derived(collectTagValues(tables, "tag2"));
  const nextOrder = $derived(nextTagOrder(tables));

  // opencc-js 约 1.1MB：转换器在搜索框首次聚焦时才懒加载（共享 store，见 search-converters.svelte）

  function copyTables(field: "mirror" | "original", path: string): void {
    const url = new URL(path, window.location.origin).toString();
    void cb.copy(field, url);
  }

  let searchNeedles = $derived(buildSearchNeedles(searchQuery, searchConverters.list));
  let filteredTables = $derived(filterTables(tables, searchNeedles));
  // 筛选：启用“已授权”时仅保留受删除保护的表
  let protectedFilteredTables = $derived(
    showProtectedOnly ? filteredTables.filter((t) => t.protected === true) : filteredTables
  );
  let groupedByTags = $derived(
    groupByTags(protectedFilteredTables, {
      untagged: m["mirror.untagged"](),
      other: m["mirror.other"](),
    })
  );
  // 展示顺序 URL 列表（用于浮动面板 JSON 排序，与 GroupedTablesSection 内顺序一致）
  let displayOrderUrls = $derived(
    groupedByTags.flatMap((group) => group.subgroups.flatMap((sg) => sg.items.map((i) => i.url)))
  );

  $effect(() => {
    const tagItems = buildGroupTocItems(groupedByTags);

    tocItems = [
      {
        id: "bms-table-mirror",
        title: pageTitle,
        href: "#bms-table-mirror",
      },
      {
        id: "mirror-list",
        title: m["mirror.all_tables"](),
        href: "#mirror-list",
        children: tagItems,
      },
    ];
  });

  // #mirror-admin 锚点落页（书签与历史链接）：登录态就绪后展开管理区并滚动到位
  $effect(() => {
    if (!isAdmin || currentHash !== "#mirror-admin") return;
    if (!adminPanelOpen) {
      adminPanelOpen = true;
      void loadOverview(false);
    }
    void tick().then(() => {
      document.getElementById("mirror-admin")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  });

  const confirmDialog = createConfirmDialog();

  async function loadTables(cacheBust = false): Promise<void> {
    listProgress = { loaded: 0, total: 0 };
    const result = await loadMirrorList(
      mirrorAdminDeps,
      cacheBust,
      (progress) => {
        listProgress = progress;
      },
      tables
    );
    listState = result.listState;
    tables = result.tables;
  }

  /** 用户操作（添加/删除/恢复）后刷新清单与登录态。 */
  function handleUserChanged(): void {
    void loadTables(true);
  }

  async function loadOverview(force: boolean): Promise<void> {
    adminProgress = { loaded: 0, total: 0 };
    admin = await loadOverviewIfNeeded(admin, mirrorAdminDeps, force, (progress) => {
      adminProgress = progress;
    });
  }

  /**
   * 管理写操作的页面入口：isAdmin 守卫与可选确认弹层，把当前状态、列表与
   * 外泄回调打包成 AdminContext 交给 controller，返回的整份状态与列表写回。
   * 端点调用、乐观更新、清单与总览重拉、提示与错误分流都在 controllers/
   * mirror-admin。返回是否执行成功（守卫与取消按 false），replace 与回收站
   * 动作的返回值供面板收起表单。recheck（异步派发重抓，自带单飞守卫与行内
   * 反馈）反馈形态不同质，刻意不走此入口，勿以统一为由收编。
   */
  async function confirmedRun(
    spec: { confirmText?: string | undefined; destructive?: boolean | undefined },
    run: (ctx: AdminContext) => Promise<AdminMutationResult>
  ): Promise<boolean> {
    if (!isAdmin) return false;
    if (
      spec.confirmText !== undefined &&
      !(await confirmDialog.ask(spec.confirmText, { destructive: spec.destructive ?? false }))
    ) {
      return false;
    }
    const result = await run({
      state: admin,
      deps: mirrorAdminDeps,
      tables,
      onTables: (next) => {
        tables = next;
      },
      onProgress: (progress) => {
        listProgress = progress;
      },
    });
    admin = result.state;
    tables = result.tables;
    return result.ok;
  }

  async function handleDelete(item: MirrorTableItem): Promise<void> {
    const dirName = item.dir_name;
    if (dirName === undefined || dirName === "") return;
    const label = item.name === "" ? dirName : item.name;
    if (
      !(await confirmDialog.ask(m["mirror.delete_confirm"]({ name: label }), { destructive: true }))
    ) {
      return;
    }
    deletingDir = dirName;
    try {
      const result = await deleteMirrorTable(admin, mirrorAdminDeps, dirName, {
        ok: m["mirror.deleted"]({ name: label }),
        fail: m["mirror.delete_failed"](),
      });
      admin = result.state;
      if (result.ok) {
        await loadTables(true);
        await userActions?.refresh();
        if (userActions === undefined) await auth.refresh();
      }
    } finally {
      deletingDir = null;
    }
  }

  // ---- 管理区与行内治理 ----

  function toggleEdit(item: MirrorTableItem): void {
    if (!isAdmin) return;
    void toggleAdminEdit(admin, mirrorAdminDeps, item.url, (progress) => {
      adminProgress = progress;
    }).then((next) => (admin = next));
  }

  /** 打开编辑面板（幂等）：授权图标点击用，已展开时保持展开。 */
  function openEdit(item: MirrorTableItem): void {
    if (!isAdmin) return;
    void openAdminEdit(admin, mirrorAdminDeps, item.url, (progress) => {
      adminProgress = progress;
    }).then((next) => (admin = next));
  }

  function toggleAdminPanel(): void {
    adminPanelOpen = !adminPanelOpen;
    if (adminPanelOpen) void loadOverview(false);
  }

  function handleAuthorize(item: MirrorTableItem): void {
    const action: "add" | "remove" = item.protected === true ? "remove" : "add";
    const label = tableLabelOf(item);
    void confirmedRun(
      {
        confirmText:
          action === "add"
            ? m["mirror.auth_confirm_add"]({ name: label })
            : m["mirror.auth_confirm_remove"]({ name: label }),
        destructive: action === "remove",
      },
      (ctx) =>
        authorizeTable(
          ctx,
          item,
          action,
          action === "add"
            ? m["admin.auth.added"]({ name: label })
            : m["admin.auth.removed"]({ name: label })
        )
    );
  }

  function handleDisable(item: MirrorTableItem, note: string): void {
    const label = tableLabelOf(item);
    void confirmedRun(
      { confirmText: m["mirror.disable_confirm"]({ name: label }), destructive: true },
      (ctx) => disableTable(ctx, item, note, m["admin.disabled.disabled"]({ name: label }))
    );
  }

  function handleMetaSave(item: MirrorTableItem, fields: MirrorMetaFields): void {
    void confirmedRun({}, (ctx) =>
      saveTableMeta(ctx, item, "set", fields, m["admin.meta.saved"]({ name: tableLabelOf(item) }))
    );
  }

  function handleMetaClear(item: MirrorTableItem): void {
    void confirmedRun({}, (ctx) =>
      saveTableMeta(ctx, item, "clear", {}, m["admin.meta.cleared"]({ name: tableLabelOf(item) }))
    );
  }

  async function handleRecheck(item: MirrorTableItem): Promise<void> {
    if (!isAdmin || recheckingUrl !== null) return;
    recheckingUrl = item.url;
    try {
      admin = await recheckMirrorTable(admin, mirrorAdminDeps, sourceUrlOf(item), {
        ok: m["mirror.recheck_dispatched"](),
        fail: m["mirror.recheck_failed"](),
      });
    } finally {
      recheckingUrl = null;
    }
  }

  function handleReplaceAdd(from: string, to: string): Promise<boolean> {
    return confirmedRun({}, (ctx) =>
      runAdminMutation(ctx, {
        call: (d) => d.replace(from, to, "add"),
        okText: m["admin.replace.added"](),
        reloadOverview: true,
      })
    );
  }

  function handleReplaceRemove(from: string): Promise<boolean> {
    return confirmedRun({}, (ctx) =>
      runAdminMutation(ctx, {
        call: (d) => d.replace(from, undefined, "remove"),
        okText: m["admin.replace.removed"](),
        reloadOverview: true,
      })
    );
  }

  /** 启用走 disable 端点的 remove 模式。 */
  function handleEnable(entry: DisabledEntry): Promise<boolean> {
    return confirmedRun({}, (ctx) =>
      runAdminMutation(ctx, {
        call: (d) => d.disable(entry.url, entry.dir_name, "remove"),
        okText: m["admin.disable.enabled"]({ name: entry.dir_name ?? entry.url }),
        reloadOverview: true,
      })
    );
  }

  function handleRestore(entry: TrashEntry): Promise<boolean> {
    return confirmedRun({}, (ctx) =>
      runAdminMutation(ctx, {
        call: (d) => d.restore(entry.dir_name),
        okText: m["admin.trash.restored"]({ dir: entry.dir_name }),
        reloadOverview: true,
      })
    );
  }

  const adminUi = $derived<MirrorAdminUi>({
    isAdmin,
    overviewState: admin.overviewState,
    expandedUrl: admin.expandedUrl,
    busy: admin.busy,
    overrideOf: (item: MirrorTableItem) => findMetaOverride(admin.overview?.meta ?? null, item),
    toggleEdit: (item: MirrorTableItem) => toggleEdit(item),
    openEdit: (item: MirrorTableItem) => openEdit(item),
    authorize: (item: MirrorTableItem) => handleAuthorize(item),
    disable: (item: MirrorTableItem, note: string) => handleDisable(item, note),
    saveMeta: (item: MirrorTableItem, fields: MirrorMetaFields) => handleMetaSave(item, fields),
    clearMeta: (item: MirrorTableItem) => handleMetaClear(item),
    tag1Options,
    tag2Options,
    nextTagOrder: nextOrder,
  });

  onMount(() => {
    void loadTables();
    void auth.ensureLoaded();
    const syncHash = (): void => {
      currentHash = window.location.hash;
    };
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  });
</script>

<PageShell {tocItems} hero={heroPane} panes={[listPane]} />

{#snippet heroPane()}
  <PageHero
    id="bms-table-mirror"
    titleText={pageTitle}
    intro={m["mirror.intro"]()}
    meta={m["mirror.disclaimer"]()}
  >
    {#snippet title()}{pageTitle}{/snippet}
    {#snippet actions()}
      <button type="button" class={btnGhostMd} onclick={() => copyTables("mirror", tablesJsonPath)}>
        {#if cb.copiedField === "mirror"}
          <Check class="size-4 shrink-0 text-success" aria-hidden="true" />
          {m["common.copied"]()}
        {:else if cb.failedField === "mirror"}
          <TriangleAlert class="size-4 shrink-0 text-error" aria-hidden="true" />
          {m["common.copy_failed"]()}
        {:else}
          <Copy class="size-4 shrink-0" aria-hidden="true" />
          {m["mirror.copy_tables"]()}
        {/if}
      </button>
      <button
        type="button"
        class={btnGhostMd}
        onclick={() => copyTables("original", tablesOriJsonPath)}
      >
        {#if cb.copiedField === "original"}
          <Check class="size-4 shrink-0 text-success" aria-hidden="true" />
          {m["common.copied"]()}
        {:else if cb.failedField === "original"}
          <TriangleAlert class="size-4 shrink-0 text-error" aria-hidden="true" />
          {m["common.copy_failed"]()}
        {:else}
          <Copy class="size-4 shrink-0" aria-hidden="true" />
          {m["mirror.copy_tables_ori"]()}
        {/if}
      </button>
      <a
        class={btnGhostMd}
        href="https://darksabun.club/table/tablelist.html"
        target="_blank"
        rel="noopener noreferrer"
      >
        {m["mirror.tutorial"]()}
        <ExternalLink class="size-4 shrink-0" aria-hidden="true" />
      </a>
      <button
        type="button"
        class={btnGhostMd}
        aria-expanded={addTableOpen}
        aria-controls={addTableOpen ? "mirror-add" : undefined}
        title={m["mirror.add_table_hint"]()}
        onclick={() => void toggleAddTable()}
      >
        <Plus class="size-4 shrink-0" aria-hidden="true" />
        {m["mirror.add_table"]()}
      </button>
    {/snippet}
  </PageHero>
{/snippet}

{#snippet listPane()}
  <div id="mirror-list" class="scroll-mt-20">
    <div class="flex flex-col gap-3">
      {#if admin.notice}
        <div
          class="text-center text-[0.9rem] {admin.notice.kind === 'ok'
            ? 'text-success'
            : 'text-error'}"
        >
          {admin.notice.text}
        </div>
      {/if}

      <DetailsPanel summary={m["mirror.usage_heading"]()} variant="plain" defaultOpen={true}>
        <dl
          class="m-0 grid gap-x-6 gap-y-2.5 text-[0.9rem] leading-relaxed sm:grid-cols-[14rem_minmax(0,1fr)]"
        >
          <dt class="font-semibold text-white-85">{m["mirror.usage_full_label"]()}</dt>
          <dd class="m-0 text-white-70">{m["mirror.usage_full_body"]()}</dd>
          <dt class="font-semibold text-white-85">{m["mirror.usage_lists_label"]()}</dt>
          <dd class="m-0 text-white-70">{m["mirror.usage_lists_body"]()}</dd>
          <dt class="font-semibold text-white-85">{m["mirror.usage_single_label"]()}</dt>
          <dd class="m-0 text-white-70">{m["mirror.usage_single_body"]()}</dd>
        </dl>
      </DetailsPanel>

      <div class="relative w-full">
        <input
          class="{inputPanel} pr-12"
          type="text"
          placeholder={m["mirror.search_placeholder"]()}
          aria-label={m["mirror.search_aria"]()}
          bind:value={searchQuery}
          onfocus={searchConverters.ensureLoaded}
        />
        {#if searchQuery.trim().length > 0}
          <button
            class={btnInputClear}
            type="button"
            aria-label={m["common.clear_search"]()}
            onclick={() => (searchQuery = "")}
          >
            ×
          </button>
        {/if}
      </div>
      {#if searchQuery.trim().length > 0 || showProtectedOnly}
        <div class="text-[0.95rem] text-white-60">
          {m["common.matched"]({
            shown: protectedFilteredTables.length,
            total: tables.length,
          })}
        </div>
      {/if}

      <div class="flex flex-wrap items-center gap-2">
        <label class={showProtectedOnly ? btnChipOnWarning : btnChip}>
          <Checkbox
            size="sm"
            ariaLabel={m["mirror.protected_filter"]()}
            checked={showProtectedOnly}
            onchange={(v: boolean) => (showProtectedOnly = v)}
          />
          {m["mirror.protected_filter"]()}
        </label>
        {#if auth.user !== null}
          <label class={operationsMode ? btnChipOnAccent : btnChip}>
            <Checkbox
              size="sm"
              ariaLabel={m["mirror.operations_mode"]()}
              checked={operationsMode}
              onchange={(v: boolean) => (operationsMode = v)}
            />
            {m["mirror.operations_mode"]()}
          </label>
        {/if}
        {#if isAdmin}
          <button
            class={adminPanelOpen ? btnChipOnAccent : btnChip}
            type="button"
            aria-expanded={adminPanelOpen}
            onclick={toggleAdminPanel}
          >
            {m["mirror.admin_panel"]()}
          </button>
        {/if}
      </div>
      <div id="mirror-add-slot" class="scroll-mt-20">
        {#if addTableNotice}
          <p class="text-[0.85rem] text-warning">{addTableNotice}</p>
        {/if}
        {#if addTableOpen && auth.user !== null}
          <div id="mirror-add" class="scroll-mt-20">
            <MirrorUserActions bind:this={userActions} onchanged={handleUserChanged} />
          </div>
        {/if}
      </div>
      {#if operationsMode}
        <p class="text-[0.85rem] text-white-50">
          {m["mirror.operations_mode_hint"]()}
        </p>
      {/if}

      {#if isAdmin}
        <div id="mirror-admin" class="scroll-mt-20">
          {#if adminPanelOpen}
            <MirrorAdminPanel
              overviewState={admin.overviewState}
              error={admin.overviewError}
              overview={admin.overview}
              progress={adminProgress}
              busy={admin.busy}
              onretry={() => void loadOverview(true)}
              onreplaceadd={handleReplaceAdd}
              onreplaceremove={handleReplaceRemove}
              onenable={handleEnable}
              onrestore={handleRestore}
            />
          {/if}
        </div>
      {/if}

      {#if listState.phase === "loading"}
        <LoadingProgress
          variant={listProgressView.determinate ? "determinate" : "indeterminate"}
          progress={listProgressView.percent}
          detail={progressDetail(listProgress.loaded, listProgress.total)}
          message={m["mirror.loading"]()}
          title={pageTitle}
        />
      {:else if listState.phase === "error"}
        <div class="message-error my-4">
          {m["common.load_failed_with_error"]({ error: listState.message })}
        </div>
      {:else if listState.phase === "unavailable"}
        <div class="message-error my-4">
          {m["common.load_failed_with_error"]({ error: m["common.unknown_error"]() })}
        </div>
      {:else if groupedByTags.length === 0}
        <div class="text-white-70">
          {showProtectedOnly ? m["mirror.no_match_protected"]() : m["mirror.no_match"]()}
        </div>
      {:else}
        <GroupedTablesSection
          bind:selectedMap
          groups={groupedByTags}
          {adminUi}
          {mirrorPreview}
          showDelete={auth.user !== null}
          {operationsMode}
          {deletingDir}
          {recheckingUrl}
          onrecheck={(item: MirrorTableItem) => void handleRecheck(item)}
          ondelete={(item: MirrorTableItem) => void handleDelete(item)}
        />
      {/if}
    </div>
  </div>
{/snippet}

<SelectedTablesPanel {tables} bind:selectedMap {mirrorPreview} {displayOrderUrls} />
<JsonPreview bind:this={mirrorPreview} />

<ConfirmDialog dialog={confirmDialog} />
