<script module lang="ts">
  // 来源与发布槽定义在页面模型，会话观察输入在 controllers/table-session；
  // re-export 保持“页面组件是三类表共用的路由面”的阅读入口。
  export type { TablePagePublish, TablePageSource } from "#lib/data/table-page-model.svelte.js";
  export type { TableSessionRouteInput } from "#lib/controllers/table-session.js";
</script>

<script lang="ts">
  /**
   * 难度表页面协议：三类表共用一个路由面（地址即导入地址），页面主要面向难度表
   * 使用者（查看、复制导入链接与查看 JSON 数据）；编辑与开发者相关功能统一收进
   * 右下角 dock 菜单。查看态只有有写资格的表渲染模式主按钮（共享表作者“编辑此表”、
   * 自托管表 admin“本地编辑”），镜像表、他人共享表与自托管表非 admin 纯只读，
   * 无编辑主按钮也无副本入口，只读查看页的“复制导入链接”承担强调主按钮；镜像
   * 单表页 hero 另有回到镜像列表与原始来源链接。创建副本只对有编辑权限的表显示，
   * 入口在 dock 表操作段末尾（共享表作者“创建此表的副本”、自托管 admin“另存为
   * 我的共享表”），不进 hero。?edit=1 浅层路由就地切换编辑态。
   * 页面持有唯一一份内存模型与两段式加载（header 先行、data 随后、草稿探查殿后）；
   * data 未就绪时只读（主按钮禁用），data 失败可从菜单恢复本地草稿。
   * 三张分区卡：头部（含等级参考折叠区）、谱面、段位。查看态与编辑态共用
   * TableCardBar 显隐条，按可见集合挂载卡片（顺序固定为头部、谱面、段位），
   * 查看态默认只显示谱面、切换不写 URL 与 sessionStorage；编辑态用 ?show= 逗号
   * 列表记录组合并用 sessionStorage 记住上次组合；两态都至少保留一张。查看态
   * 显隐条是随文档流的裸按钮行，编辑态显隐条包 GlassPanel 并 sticky 在顶栏
   * 下方，大表表头经 --entries-sticky-top 让到条下。panes 经 PageShell 的
   * paneKeys 按卡 id 键控，增删分区不重挂载其余卡。标题区 hero
   * 承载标题、符号 meta 与按模式分叉的一行动作：查看态保留镜像返回列表/原链接、
   * 复制导入链接、header/data JSON 链接与有写资格时的编辑主按钮；编辑态整行换成
   * 保存（仅共享表作者/新表，自托管无保存通道不渲染）、放弃更改、更改记录列表与
   * 撤销/重做图标按钮——复制/JSON/镜像链接只在查看态，预览只留 dock 与 Ctrl/Cmd+E。
   * ghost 走 btnGhostMd，复制按钮以原生 title 携带完整导入地址，导入地址不明文
   * 展示。hero 尾槽（PageHero 的 extra）承载健康警示与收录声明（healthNotice/
   * disclaimer props，路由层拼 i18n 文案传入，镜像表用，空则不渲染；组件不认领
   * 镜像专属文案），随辅助区 gap-5 排布：挂在 hero 外会被 hero 的 pb-10 与外部
   * margin 叠出空档并贴住下方切换条。查看态展示未保存修改（dirty）时在 hero 下方
   * 显示常驻全宽横幅，说明线上未更新并给继续编辑/保存/放弃入口；复制导入链接与
   * header/data 链接文案标明为“线上”。编辑态整页文件拖拽按落点路由：
   * 段位行写入该段位，其余位置追加谱面条目。notice 走顶栏下方 toast：成功类短时
   * 自动清除（带动作的跳过清除），warn/error 常驻可关；待恢复草稿走 hero 下方
   * 页内横幅，两态都显示，恢复后自动进入编辑态。编辑态条目勾选即暂存，底部居中浮条承载
   * 落位动作（指派等级、加入段位、删除；见暂存浮条段），浮条渲染在玻璃卡外：
   * 卡片的 backdrop-filter 会劫持 fixed 后代的包含块。保存闸门：save/
   * saveAsSharedNow/Ctrl+S 都以 data 就绪为前置（加载中 entries 为空，误保存会
   * 清空共享表）。shared 模式接入整包保存（发布前必须全部指派，保存前比对线上
   * updated_at 并发提示）与同源草稿认领另存；放弃未保存修改在两态都可用。
   * 编辑会话历史（撤销/重做，模型见 table-model-history）：输入框外 Ctrl+Z 与
   * Ctrl+Shift+Z 及 dock 面板按钮；脏标记由基线比较派生，回基线即视为无未保存
   * 修改（保存按钮隐去、旧草稿清掉）；保存成功清栈，undo 不可撤回已落库内容。
   * 更改记录列表弹层（EditorHistoryDialog）以同一快照栈为时间线：每次用户动作一条
   * 记录与一个撤销步，栈目保留显式操作名与时刻；点击操作行跳到该操作完成后的
   * 状态，基线行恢复起始内容（含草稿恢复等栈空偏离基线场景），打开期间冻结页面
   * 快捷键。
   */
  import {
    addChartToCourse,
    addChartsToCourse,
    courseChartRefsFromEntries,
    courseTargetOptions,
    splitNewCourseCharts,
    type CourseChartRef,
    type EditableCourse,
  } from "@brightmeows/bms/course";
  import {
    assignLevel,
    encodeLevelFilterOption,
    parseLevelFilterOption,
    removeIndices,
    splitNewEntries,
    type BmsDropResult,
  } from "@brightmeows/bms/editor";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import BookOpen from "@lucide/svelte/icons/book-open";
  import Check from "@lucide/svelte/icons/check";
  import Copy from "@lucide/svelte/icons/copy";
  import Download from "@lucide/svelte/icons/download";
  import ExternalLink from "@lucide/svelte/icons/external-link";
  import History from "@lucide/svelte/icons/history";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Plus from "@lucide/svelte/icons/plus";
  import Redo2 from "@lucide/svelte/icons/redo-2";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Save from "@lucide/svelte/icons/save";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import X from "@lucide/svelte/icons/x";
  import type { Component, Snippet } from "svelte";
  import { onMount, tick } from "svelte";
  import { fly } from "svelte/transition";

  import BmsDropOverlay, { type BmsDropTarget } from "#lib/components/bms/BmsDropOverlay.svelte";
  import CourseCard from "#lib/components/bms/CourseCard.svelte";
  import EditorHistoryDialog from "#lib/components/bms/EditorHistoryDialog.svelte";
  import EntriesCard from "#lib/components/bms/EntriesCard.svelte";
  import HeaderCard from "#lib/components/bms/HeaderCard.svelte";
  import TableCardBar, { type TableCardBarItem } from "#lib/components/bms/TableCardBar.svelte";
  import TableDock from "#lib/components/bms/TableDock.svelte";
  import type { TableImportSectionProps } from "#lib/components/bms/TableImportSection.svelte";
  import PageHero from "#lib/components/layout/PageHero.svelte";
  import PageShell from "#lib/components/layout/PageShell.svelte";
  import { createConfirmDialog } from "#lib/components/ui/confirm-dialog.svelte.js";
  import ConfirmDialog from "#lib/components/ui/ConfirmDialog.svelte";
  import GlassPanel from "#lib/components/ui/GlassPanel.svelte";
  import IconButton from "#lib/components/ui/IconButton.svelte";
  import LoadingProgress from "#lib/components/ui/LoadingProgress.svelte";
  import {
    btnDanger,
    btnGhost,
    btnGhostMd,
    btnGhostSm,
    btnPrimary,
    btnPrimaryLarge,
  } from "#lib/constants/ui-classes.js";
  import type { EditorNotice } from "#lib/controllers/editor.js";
  import {
    defaultCardShow,
    defaultViewSections,
    ensureVisibleCards,
    isTableCardId,
    parseCardShow,
    serializeCardShow,
    setCardShow,
    type TableCardId,
  } from "#lib/controllers/table-cards.js";
  import type { DockMode } from "#lib/controllers/table-dock.js";
  import {
    resolveTableSession,
    type TableSessionRouteInput,
  } from "#lib/controllers/table-session.js";
  import { auth } from "#lib/data/store/auth-store.svelte.js";
  import {
    createTableModel,
    type TablePagePublish,
    type TablePageSource,
  } from "#lib/data/table-page-model.svelte.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { TocItem } from "#lib/types/ui.js";
  import { formatTitle } from "#lib/utils/title.js";
  import { clipboardFeedback } from "#lib/utils/ui/clipboard.svelte.js";
  import { panelFly } from "#lib/utils/ui/transitions.js";
  import { goto } from "$app/navigation";
  import { resolve } from "$app/paths";

  /**
   * 难度表页面（查看与编辑合并为同一路由）：
   * - 查看态为默认，地址即导入地址（meta 由服务端/构建期注入，本页只管渲染）；
   * - 点“编辑”以 ?edit=1 就地切换（浅层路由压入历史，返回键回查看态），
   *   导入区动态加载，查看态包体不背导入器；
   * - 两态共享同一份内存模型：查看态直接渲染未保存的编辑结果（带未保存标识），
   *   分组、统计与段位实时重算；模型（加载、草稿、保存发布）在
   *   data/table-page-model.svelte.ts，本组件持模式切换与模板。
   */
  interface Props {
    /** 来源三槽：见 TablePageSource。 */
    source: TablePageSource;
    /** 发布三槽：保存回调、并发检查与另存共享策略。 */
    publish?: TablePagePublish | undefined;
    /** 会话观察输入：路由侧已知事实（来源类型、共享写资格、新表种子）。 */
    route: TableSessionRouteInput;
    /** 标题区操作槽（共享表作者信息、提示文本）。 */
    actions?: Snippet | undefined;
    /** 编辑态概览区的表管理槽（共享表改 id、删除）。 */
    management?: Snippet | undefined;
    /** 菜单里的管理员操作槽（他人共享表的删除）。 */
    adminActions?: Snippet | undefined;
    /** hero 辅助区尾槽的收录声明行；空则不渲染。 */
    disclaimer?: string | undefined;
    /** hero 辅助区尾槽的数据新鲜度提示；镜像表的 stale 状态由路由层拼好传入。 */
    healthNotice?: string | undefined;
    /** 镜像表原始来源链接；有值时 hero 动作行渲染原链接入口。 */
    sourceUrl?: string | undefined;
  }

  let {
    source,
    publish = {},
    route,
    actions,
    management,
    adminActions,
    disclaimer,
    healthNotice,
    sourceUrl = undefined,
  }: Props = $props();

  // 等级参考的状态属主是本组件：LevelRefTable 自取数并经 bind 回写；
  // 目录与分区显隐直接读取这里的状态。
  let levelRefHasData = $state(false);
  let levelRefLoadState = $state<"idle" | "loading" | "done" | "not-found" | "error">("idle");

  /** 玻璃确认弹层：本页唯一实例，模型与编辑面板共用同一确认原语。 */
  const confirmDialog = createConfirmDialog();

  /** 更改记录列表弹层开关：打开期间冻结页面快捷键。 */
  let historyOpen = $state(false);

  /** 编辑意图：?edit=1 浅层路由；深链与刷新保持编辑态。 */
  let editIntent = $state(false);

  const isAdmin = $derived(auth.status === "ready" && auth.user?.role === "admin");
  /** 共享写资格的独立观察：路由传值原样暴露，模板的非作者提示分支使用。 */
  const sharedCanWrite = $derived(route.kind === "shared" ? (route.canWrite ?? false) : false);
  /** 编辑意图的资格前置：shared 是作者或新表，self 是 admin，mirror 恒不可编辑。 */
  const editAllowed = $derived(
    route.kind === "shared" ? sharedCanWrite : route.kind === "self" ? isAdmin : false
  );
  /**
   * 会话装配点：路由观察值加地址意图加写资格在此一次裁决成判别联合，
   * 页面与模型只消费会话（resolveTableSession 注释含资格前置说明）。
   */
  const session = $derived(
    resolveTableSession({
      kind: route.kind,
      editIntent,
      canWrite: editAllowed,
      isNew: route.isNew ?? false,
      seed: route.seed,
    })
  );

  // getter 传递：props 对象经闭包读取，模型内的 $derived 跟踪其响应式变化
  const model = createTableModel({
    source: () => source,
    publish: () => publish,
    session: () => session,
    confirm: () => (message: string) => confirmDialog.ask(message, { destructive: true }),
  });
  const headerUrl = $derived(source.headerUrl);

  /** 成功类 notice 的自动清除时延；带动作的成功类通知跳过自动清除，warn 与 error 常驻可关。 */
  const NOTICE_OK_TTL_MS = 8000;

  $effect(() => {
    const notice = model.notice;
    if (notice === null || notice.kind !== "ok" || notice.action !== undefined) return;
    const timer = window.setTimeout(() => {
      if (model.notice === notice) model.notice = null;
    }, NOTICE_OK_TTL_MS);
    return () => window.clearTimeout(timer);
  });

  // 来源切换（共享表新建后拿到 R2 地址等）时重置等级参考状态，
  // 让 TableOverviewPanel 重新挂载 LevelRefTable 请求新来源。
  $effect(() => {
    void headerUrl;
    levelRefLoadState = "idle";
  });

  const saveAsShared = $derived(publish.saveAsShared ?? "none");
  const sharedMode = $derived(route.kind === "shared");
  const createMode = $derived(session.session === "create");
  const dataReady = $derived(model.dataReady);
  const headerReady = $derived(model.headerReady);
  const historyView = $derived(model.historyView);
  /** 查看态主按钮类别：无写资格的表返回 null，hero 与 dock 都不渲染主按钮。 */
  const primaryKind = $derived.by<"edit" | "local" | null>(() => {
    if (createMode) return "edit";
    if (sharedMode && sharedCanWrite) return "edit";
    if (model.kind === "self" && isAdmin) return "local";
    return null;
  });
  const showPrimary = $derived(primaryKind !== null);
  const primaryLabel = $derived.by(() => {
    if (model.dirty) return m["editor.dock.continue_edit"]();
    if (primaryKind === "local") return m["editor.permission.local_edit"]();
    return m["editor.enter.table"]();
  });
  const editHint = $derived.by(() => {
    if (createMode) return m["editor.enter.table_hint_create"]();
    if (sharedMode && sharedCanWrite) return m["editor.enter.table_hint_save"]();
    return m["editor.enter.table_hint_local"]();
  });

  // ---- 模式（?edit=1 浅层路由；深链与刷新保持编辑态） ----
  // SvelteKit 的 pushState 只更新历史与 page.state、不更新 page.url，模式因此由
  // 本地状态持有；地址栏是可分享与可刷新的真源，挂载与前进后退经 popstate 同步
  // （预渲染页在构建期不能读查询串，SSR 先渲染查看态，挂载后再进入编辑态）。
  const isEdit = $derived.by(() => {
    if (session.session === "edit") return true;
    // 创建态保持与 editIntent 绑定：新表地址剥掉 ?edit=1 时照旧走查看分支
    return session.session === "create" && editIntent;
  });
  $effect(() => {
    if (!isEdit) historyOpen = false;
  });

  function syncModeFromLocation(): void {
    const params = new URLSearchParams(window.location.search);
    editIntent = params.has("edit");
  }

  /** 返回是否实际切换：资格前置与同态守卫可能拒绝，调用方据此跳过滚动。 */
  function setMode(next: "view" | "edit"): boolean {
    if (next === "view" && !isEdit) return false;
    // 编辑意图资格前置：无资格的切换就地 no-op（Ctrl+E 不污染地址）
    if (next === "edit" && !editAllowed) return false;
    const url = new URL(window.location.href);

    if (next === "edit") {
      url.searchParams.set("edit", "1");
      const fallback =
        readStoredCards() ??
        defaultCardShow({
          dataReady: model.dataReady,
          isNew: createMode,
          headerUnfilled: model.headerUnfilled,
        });
      const nextCards = ensureVisibleCards(cards, fallback);
      if (nextCards.length !== cards.length || nextCards.some((id, index) => id !== cards[index])) {
        cards = nextCards;
        try {
          sessionStorage.setItem(cardStorageKey, serializeCardShow(nextCards));
        } catch {
          // 隐私模式下 sessionStorage 可能不可用；URL 仍保留组合
        }
      }
      url.searchParams.set("show", serializeCardShow(cards));
    } else {
      url.searchParams.delete("edit");
    }

    goto(url, { shallow: true });
    editIntent = next === "edit";
    return true;
  }

  /**
   * dock 的模式切换：切换后滚回页首，让标题区与分区变化（导入区动态加载、
   * 卡片显隐或查看态展开变化）进入视口；reduced-motion 时瞬时跳转。
   */
  function handleDockSetMode(next: DockMode): void {
    if (!setMode(next)) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }

  /** 查看态主按钮的回调：编辑此表或本地编辑。 */
  function handlePrimary(): void {
    if (!dataReady || !showPrimary) return;
    handleDockSetMode("edit");
  }

  /** 横幅恢复草稿：查看态恢复后自动进入编辑态继续；编辑态就地恢复。 */
  function restorePendingDraftFromBanner(): void {
    model.restorePendingDraft();
    if (!isEdit) handleDockSetMode("edit");
  }

  // ---- 键盘快捷键：Ctrl/Cmd+S 保存，Ctrl/Cmd+E 切换查看/编辑 ----
  function isEditableTarget(target: EventTarget | null): boolean {
    return (
      target instanceof HTMLElement &&
      (target.isContentEditable ||
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.tagName === "SELECT")
    );
  }

  /** 弹层（确认或更改记录）打开时冻结页面快捷键：避免跨态落地或盖层下改内容。 */
  function shortcutsBlocked(): boolean {
    return confirmDialog.open || historyOpen;
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (shortcutsBlocked()) return;
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (event.key === "s" || event.key === "S") {
      if (event.shiftKey) return;
      if (!model.canSave || model.busy) return;
      event.preventDefault();
      void model.save();
    } else if (event.key === "e" || event.key === "E") {
      if (event.shiftKey) return;
      // 文本输入里 Ctrl/Cmd+E 是编辑器光标习惯，不抢
      if (isEditableTarget(event.target)) return;
      // 创建态没有查看分支（表头尚不存在），不切走
      if (createMode && isEdit) return;
      event.preventDefault();
      handleDockSetMode(isEdit ? "view" : "edit");
    } else if (event.key === "z" || event.key === "Z") {
      // 文本输入框内留原生文本撤销（只还原本字段文本，bind 链路自洽）；
      // 模型栈撤销在输入框外响应，撤的是“操作”
      if (isEditableTarget(event.target)) return;
      if (!isEdit) return;
      event.preventDefault();
      if (event.shiftKey) {
        model.redo();
      } else {
        model.undo();
      }
    }
  }

  function handleDropTargetChange(key: string | null): void {
    dropTargetKey = key;
  }

  function isCourseDropTarget(target: BmsDropTarget): target is CourseDropTarget {
    return "groupIndex" in target && "courseIndex" in target && "course" in target;
  }

  /**
   * 全页拖拽导入：落在段位行走段位追加，其余位置按旧口径追加谱面条目。
   * 判重集合已由遮罩按落点选好，这里只负责写入与通知。
   */
  function handlePageDrop(result: BmsDropResult, target: BmsDropTarget | null): void {
    if (target === null) {
      handleDataDrop(result);
      return;
    }
    if (!isCourseDropTarget(target)) {
      model.notice = { kind: "warn", text: m["editor.drop.target_missing"]() };
      return;
    }
    handleCourseDrop(target, result);
  }

  function handleDataDrop(result: BmsDropResult): void {
    const fresh = splitNewEntries(model.entries, result.added);
    if (fresh.added.length > 0) {
      model.action(m["editor.action.entries_add"]({ count: fresh.added.length }), () => {
        model.entries = [...model.entries, ...fresh.added];
        model.levelHints = { ...model.levelHints, ...result.hints };
      });
      model.markDirty();
    }
    model.notice = {
      kind: fresh.added.length > 0 ? "ok" : "warn",
      text: m["editor.drop.done"]({
        added: fresh.added.length,
        skipped: result.skipped + fresh.skipped,
        failed: result.failed,
      }),
    };
  }

  function handleCourseDrop(target: CourseDropTarget, result: BmsDropResult): void {
    const course = model.courseModel.groups[target.groupIndex]?.courses[target.courseIndex];
    if (course === undefined || course !== target.course) {
      model.notice = { kind: "warn", text: m["editor.drop.target_missing"]() };
      return;
    }
    const refs = courseChartRefsFromEntries(result.added, result.hints, model.entries);
    const fresh = splitNewCourseCharts(course.charts, refs);
    const addedCount = fresh.added.length;
    const skippedCount = result.skipped + fresh.skipped;
    if (addedCount > 0) {
      model.action(m["editor.action.entry_to_course"]({ name: target.label }), () => {
        for (const ref of fresh.added) {
          addChartToCourse(model.courseModel, target.groupIndex, target.courseIndex, ref);
        }
      });
      model.markDirty();
    }
    const missing = splitNewEntries(model.entries, result.added).added;
    const hints = result.hints;
    const notice: EditorNotice = {
      kind: addedCount > 0 ? "ok" : "warn",
      text: m["editor.drop.course_done"]({
        name: target.label,
        added: addedCount,
        skipped: skippedCount,
        failed: result.failed,
      }),
    };
    if (missing.length > 0) {
      notice.action = {
        label: m["editor.drop.course_add_data"]({ count: missing.length }),
        run: () => {
          const { added, skipped } = splitNewEntries(model.entries, missing);
          if (added.length > 0) {
            model.action(m["editor.action.entries_add"]({ count: added.length }), () => {
              model.entries = [...model.entries, ...added];
              model.levelHints = { ...model.levelHints, ...hints };
            });
            model.markDirty();
          }
          model.notice = {
            kind: added.length > 0 ? "ok" : "warn",
            text: m["editor.drop.course_add_data_done"]({
              added: added.length,
              skipped,
            }),
          };
        },
      };
    }
    model.notice = notice;
  }

  // ---- 暂存浮条（勾选即暂存）：渲染在本组件（玻璃卡外，backdrop-filter 会劫持
  // fixed 后代的包含块）；动作经模型门面执行，bind 回写触发撤销快照。 ----
  const BAR_LEVEL_NONE = "__none__";
  let barLevelChoice = $state(BAR_LEVEL_NONE);
  let barCourseChoice = $state("");
  const barStagedCount = $derived(model.staging.staged.size);
  const barCourseTargets = $derived(
    courseTargetOptions(model.courseModel).map((option) => {
      const name = option.name.trim() === "" ? m["course.unnamed"]() : option.name;
      return {
        key: option.key,
        label: `${m["editor.course.group"]({ index: option.groupIndex + 1 })} / ${name}`,
        groupIndex: option.groupIndex,
        courseIndex: option.courseIndex,
      };
    })
  );
  $effect(() => {
    if (!barCourseTargets.some((item) => item.key === barCourseChoice)) {
      barCourseChoice = barCourseTargets[0]?.key ?? "";
    }
  });

  function barAssign(): void {
    if (barLevelChoice === BAR_LEVEL_NONE || barStagedCount === 0) return;
    const parsed = parseLevelFilterOption(barLevelChoice);
    const level = parsed.kind === "level" ? parsed.level : "";
    model.action(m["editor.action.entries_assign"](), () => {
      model.entries = assignLevel(model.entries, [...model.staging.staged], level);
    });
    barLevelChoice = BAR_LEVEL_NONE;
    model.markDirty();
    model.notice = null;
  }

  function barDelete(): void {
    const count = barStagedCount;
    if (count === 0) return;
    model.action(m["editor.action.entries_remove"]({ count }), () => {
      model.entries = removeIndices(model.entries, [...model.staging.staged]);
    });
    model.markDirty();
    model.notice = { kind: "ok", text: m["editor.undo.entries_deleted"]({ count }) };
  }

  function barClear(): void {
    model.staging.staged = new Set();
  }

  function barAddToCourse(): void {
    if (model.courseModel === undefined || barStagedCount === 0) return;
    const target = barCourseTargets.find((item) => item.key === barCourseChoice);
    if (target === undefined) return;
    const refs: CourseChartRef[] = [...model.staging.staged].map((index) => {
      const entry = model.entries[index] ?? {};
      return {
        md5: typeof entry.md5 === "string" ? entry.md5 : "",
        sha256: typeof entry.sha256 === "string" ? entry.sha256 : "",
        levelText: typeof entry.level === "string" ? entry.level : "",
      };
    });
    const result = addChartsToCourse(
      model.courseModel,
      target.groupIndex,
      target.courseIndex,
      refs
    );
    if (result.added > 0) {
      model.action(m["editor.action.entry_to_course"]({ name: target.label }), () => {
        model.courseModel = result.model;
      });
    }
    model.markDirty();
    model.notice =
      result.added === 0
        ? { kind: "warn", text: m["editor.entries.batch_course_none"]() }
        : {
            kind: "ok",
            text:
              result.skipped > 0
                ? m["editor.entries.batch_course_partial"]({
                    name: target.label,
                    added: result.added,
                    skipped: result.skipped,
                  })
                : m["editor.entries.batch_course_done"]({
                    name: target.label,
                    added: result.added,
                  }),
          };
  }

  // ---- 导入区按需加载（查看态不载入导入器包体） ----
  let ImportSection = $state<Component<TableImportSectionProps> | null>(null);
  async function ensureImportSection(): Promise<void> {
    if (ImportSection !== null) return;
    const mod = await import("#lib/components/bms/TableImportSection.svelte");
    ImportSection = mod.default;
  }
  $effect(() => {
    if (isEdit) void ensureImportSection();
  });

  // ---- 导入链接（查看态展示当前地址；新建表尚无导入地址） ----
  let importUrl = $state<string | null>(null);
  const cb = clipboardFeedback();
  function copyImportUrl(): void {
    if (importUrl) cb.copy(importUrl);
  }

  let hashTarget = $state("");

  // 加载只发起一次：共享表在创建前（headerUrl 为 null）与创建后（拿到 R2 地址）
  // 会经历 prop 变化，但创建后的内存内容就是刚保存的内容，重载只会打断编辑。
  onMount(() => {
    // 卡片与模式的资格裁决依赖登录态：等 ensureLoaded 落定（含失败）再同步，
    // 避免资格待定窗口把编辑深链的 ?show= 当查看态清掉（CodeRabbit #428）。
    void auth.ensureLoaded().finally(() => {
      syncModeFromLocation();
      syncCardsFromLocation();
    });
    const syncLocation = (): void => {
      syncModeFromLocation();
      syncCardsFromLocation({ writeUrl: false });
    };
    const syncHash = (): void => {
      hashTarget = window.location.hash;
      if (sectionFromHash(hashTarget) === null) handledHash = "";
    };
    syncHash();
    window.addEventListener("popstate", syncLocation);
    window.addEventListener("hashchange", syncHash);
    window.addEventListener("keydown", handleKeydown);
    importUrl = `${window.location.origin}${window.location.pathname}`;
    void model.loadHeader();
    return () => {
      window.removeEventListener("popstate", syncLocation);
      window.removeEventListener("hashchange", syncHash);
      window.removeEventListener("keydown", handleKeydown);
    };
  });

  type CardAnchor = "overview" | "charts-list" | "course-list";

  const CARD_ANCHORS: Record<TableCardId, CardAnchor> = {
    header: "overview",
    charts: "charts-list",
    course: "course-list",
  };

  const CARD_STORAGE_PREFIX = "bms.table.cards.";
  const cardStorageKey = $derived(`${CARD_STORAGE_PREFIX}${source.draftKey}`);

  let cards = $state<TableCardId[]>([]);
  let addDrawerOpen = $state(false);
  let dropTargetKey = $state<string | null>(null);
  let hiddenLevels = $state<Set<string>>(new Set());
  let hideUnassigned = $state(false);

  const courseCount = $derived(
    model.courseGroups.reduce((total, group) => total + group.length, 0)
  );

  interface CourseDropTarget extends BmsDropTarget {
    groupIndex: number;
    courseIndex: number;
    course: EditableCourse;
  }

  /** 段位行落点：key 与 CoursePanel 的行标识一致，entries 是段位判重基线。 */
  const courseDropTargets = $derived.by<CourseDropTarget[]>(() => {
    const targets: CourseDropTarget[] = [];
    const nested = model.courseModel.shape === "nested";
    model.courseModel.groups.forEach((group, groupIndex) => {
      group.courses.forEach((course, courseIndex) => {
        const courseName = course.name.trim() || m["course.unnamed"]();
        targets.push({
          key: `${groupIndex}:${courseIndex}`,
          label: nested
            ? `${m["editor.course.group"]({ index: groupIndex + 1 })} / ${courseName}`
            : courseName,
          entries: course.charts.map((chart) => ({ md5: chart.md5, sha256: chart.sha256 })),
          groupIndex,
          courseIndex,
          course,
        });
      });
    });
    return targets;
  });

  $effect(() => {
    if (!isEdit || !dataReady || addDrawerOpen) dropTargetKey = null;
  });

  /** 卡的计数；data 未就绪时不显示。 */
  function sectionCount(id: TableCardId): number | undefined {
    if (!dataReady) return undefined;
    if (id === "charts") return model.entries.length;
    if (id === "course") return courseCount;
    return undefined;
  }

  const cardBarItems = $derived<TableCardBarItem[]>([
    {
      id: "header",
      label: m["editor.frame.header"](),
      visible: cards.includes("header"),
      anchor: "overview",
    },
    {
      id: "charts",
      label: m["editor.entries.section"](),
      visible: cards.includes("charts"),
      anchor: "charts-list",
      count: sectionCount("charts"),
    },
    {
      id: "course",
      label: m["editor.course.section"](),
      visible: cards.includes("course"),
      anchor: "course-list",
      count: sectionCount("course"),
    },
  ]);

  function readStoredCards(): TableCardId[] | null {
    try {
      return parseCardShow(sessionStorage.getItem(cardStorageKey));
    } catch {
      return null;
    }
  }

  function writeCardsUrl(next: readonly TableCardId[]): void {
    const url = new URL(window.location.href);
    url.searchParams.set("show", serializeCardShow(next));
    void goto(url, { shallow: true, replace: true });
  }

  /** 查看态只更新可见集合，不写 URL 与 sessionStorage；编辑态持久化显隐。 */
  function applyCards(next: readonly TableCardId[], options?: { persist?: boolean }): void {
    cards = [...next];
    if (options?.persist === false) return;
    try {
      sessionStorage.setItem(cardStorageKey, serializeCardShow(cards));
    } catch {
      // 隐私模式下 sessionStorage 可能不可用；URL 仍保留组合
    }
    writeCardsUrl(cards);
  }

  function syncCardsFromLocation(options?: { writeUrl?: boolean }): void {
    const params = new URLSearchParams(window.location.search);
    const fromUrl = parseCardShow(params.get("show"));

    if (isEdit) {
      const stored = fromUrl === null ? readStoredCards() : null;
      const initial =
        fromUrl ??
        stored ??
        defaultCardShow({
          dataReady: model.dataReady,
          isNew: createMode,
          headerUnfilled: model.headerUnfilled,
        });
      cards = initial;
      try {
        sessionStorage.setItem(cardStorageKey, serializeCardShow(initial));
      } catch {
        // 同上
      }
      if (fromUrl === null && options?.writeUrl !== false) writeCardsUrl(initial);
      return;
    }

    // 查看态把旧 ?show= 当作初始可见集合，随后从地址栏清掉：显示状态不持久化。
    cards = fromUrl ?? defaultViewSections();
    if (fromUrl !== null) {
      const url = new URL(window.location.href);
      url.searchParams.delete("show");
      history.replaceState(history.state, "", url);
    }
  }

  function toggleCard(id: string, visible: boolean): void {
    if (!isTableCardId(id)) return;
    if (!visible && cards.length === 1 && cards[0] === id) {
      model.notice = { kind: "warn", text: m["editor.cards.keep_one"]() };
      return;
    }
    if (isEdit) {
      applyCards(setCardShow(cards, id, visible));
      return;
    }
    applyCards(setCardShow(cards, id, visible), { persist: false });
  }

  /** 深链锚点对应的卡；两态都按可见集合显示。 */
  function sectionFromHash(hash: string): TableCardId | null {
    if (hash === "#overview") return "header";
    if (hash === "#charts-list") return "charts";
    if (hash === "#course-list") return "course";
    return null;
  }

  let handledHash = "";

  $effect(() => {
    if (model.headerLoadState !== "loaded" || hashTarget === "") return;
    if (hashTarget === handledHash) return;
    const id = sectionFromHash(hashTarget);
    if (id === null) return;
    handledHash = hashTarget;
    if (!cards.includes(id)) {
      toggleCard(id, true);
      void tick().then(() => {
        document
          .getElementById(CARD_ANCHORS[id])
          ?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      return;
    }
    document
      .getElementById(CARD_ANCHORS[id])
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  });

  const tocItems = $derived<TocItem[]>(
    model.headerLoadState === "loaded"
      ? isEdit
        ? [
            ...(cards.includes("header")
              ? [
                  { id: "overview", title: m["editor.frame.header"](), href: "#overview" },
                  ...(levelRefHasData
                    ? [{ id: "level-ref", title: m["levelref.heading"](), href: "#level-ref" }]
                    : []),
                ]
              : []),
            ...(cards.includes("charts")
              ? [
                  {
                    id: "charts-list",
                    title: m["editor.entries.section"](),
                    href: "#charts-list",
                  },
                ]
              : []),
            ...(cards.includes("course")
              ? [{ id: "course-list", title: m["editor.course.section"](), href: "#course-list" }]
              : []),
          ]
        : [
            { id: "overview", title: m["editor.frame.header"](), href: "#overview" },
            ...(cards.includes("header") && levelRefHasData
              ? [{ id: "level-ref", title: m["levelref.heading"](), href: "#level-ref" }]
              : []),
            {
              id: "charts-list",
              title: m["editor.entries.section"](),
              href: "#charts-list",
            },
            { id: "course-list", title: m["editor.course.section"](), href: "#course-list" },
          ]
      : []
  );
</script>

<svelte:head>
  <title>{formatTitle(model.pageTitle)}</title>
</svelte:head>

<!-- mainClass 覆盖默认 pb-8 为 dock 留位；编辑态设 --entries-sticky-top 让大表表头让到 sticky 卡片行下方 -->
<PageShell
  mainClass="m-0 mx-auto box-border w-full max-w-350 px-8 pt-24 pb-40 {isEdit
    ? '[--entries-sticky-top:8rem]'
    : ''}"
  {tocItems}
  hero={heroPane}
  sectionSwitcher={switcherPane}
  paneKeys={model.headerLoadState === "loaded" ? cards : undefined}
  panes={model.headerLoadState === "loading"
    ? [headerLoadingPane]
    : model.headerLoadState === "error"
      ? [headerErrorPane]
      : [
          ...(cards.includes("header") ? [headerPane] : []),
          ...(cards.includes("charts") ? [entriesPane] : []),
          ...(cards.includes("course") ? [coursePane] : []),
        ]}
/>

<!-- 底部操作 dock：header 就绪即可打开；data 未就绪时编辑与保存禁用 -->
{#if model.headerReady}
  <TableDock
    {model}
    mode={isEdit ? "edit" : "view"}
    {createMode}
    {editHint}
    {tableActions}
    {adminActions}
    importSection={isEdit ? importSection : undefined}
    onSetMode={handleDockSetMode}
    {primaryLabel}
    {showPrimary}
    primaryDisabled={!dataReady}
    primaryTitle={!dataReady ? m["editor.partial.edit_disabled"]() : undefined}
    onPrimary={handlePrimary}
  />
{/if}

<ConfirmDialog dialog={confirmDialog} />
{#if model.notice !== null}
  {const notice = model.notice}
  <div
    class="pointer-events-none fixed top-20 left-1/2 z-999 flex w-full max-w-xl -translate-x-1/2 flex-col items-center gap-2 px-4"
  >
    <div
      class="glass-shadow-float pointer-events-auto flex w-full items-start gap-3 rounded-glass-md border bg-glass px-4 py-3 text-[0.9rem] backdrop-blur {notice.kind ===
      'ok'
        ? 'border-success/40 text-success'
        : notice.kind === 'warn'
          ? 'border-warning/40 text-warning-light'
          : 'border-error/40 text-error'}"
      role={notice.kind === "error" ? "alert" : "status"}
    >
      <div class="min-w-0 flex-1">
        <p class="m-0">{notice.text}</p>
        {#if notice.action !== undefined && isEdit}
          <button
            class="{btnGhostSm} mt-2"
            type="button"
            disabled={model.busy || model.saving}
            onclick={notice.action.run}
          >
            {notice.action.label}
          </button>
        {/if}
      </div>
      <button
        class="shrink-0 p-1 text-current opacity-70 transition-opacity duration-150 hover:opacity-100"
        type="button"
        aria-label={m["common.close"]()}
        title={m["common.close"]()}
        onclick={() => (model.notice = null)}
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>
  </div>
{/if}
<EditorHistoryDialog
  open={historyOpen}
  undo={historyView.undo}
  redo={historyView.redo}
  dirty={historyView.dirty}
  hasBaseline={historyView.hasBaseline}
  saving={model.saving}
  onClose={() => (historyOpen = false)}
  onJump={(applied) => {
    model.jumpHistory(applied);
    historyOpen = false;
  }}
  onRestoreBaseline={() => {
    model.restoreBaseline();
    historyOpen = false;
  }}
/>

<!-- 编辑态全页拖拽接收：与导入折叠段的拖拽区共用同一管线 -->
{#if isEdit && dataReady}
  <BmsDropOverlay
    entries={model.entries}
    targets={courseDropTargets}
    disabled={model.busy || addDrawerOpen}
    onTargetChange={handleDropTargetChange}
    onadd={handlePageDrop}
  />
{/if}

<!-- 暂存浮条：形态与玻璃卡外渲染的动机见组件头注；底部居中、篮空隐藏 -->
{#if isEdit && model.dataReady && barStagedCount > 0}
  <div
    class="fixed bottom-4 left-1/2 z-999 max-w-[calc(100vw-2rem)] translate-x-[-50%] max-sm:bottom-24"
    in:fly={panelFly().in}
    out:fly={panelFly().out}
  >
    <div
      class="glass-shadow-float flex max-w-full flex-wrap items-center gap-2 rounded-glass-md bg-glass p-3 px-4 backdrop-blur"
    >
      <span class="font-semibold whitespace-nowrap text-white">
        {m["editor.entries.selected"]({ count: barStagedCount })}
      </span>
      <select
        class="rounded-glass-sm border border-white-20 bg-black-30 px-2 py-1 text-[0.85rem] text-white outline-none"
        bind:value={barLevelChoice}
        disabled={model.busy}
        aria-label={m["editor.entries.batch_choose"]()}
      >
        <option value={BAR_LEVEL_NONE} disabled>{m["editor.entries.batch_choose"]()}</option>
        {#each model.levels as level (level)}
          <option value={encodeLevelFilterOption(level)}>{level}</option>
        {/each}
        <option value="">{m["editor.entries.batch_clear"]()}</option>
      </select>
      <button
        class={btnGhost}
        type="button"
        disabled={model.busy || barLevelChoice === BAR_LEVEL_NONE}
        onclick={barAssign}
      >
        <ListChecks class="size-4 shrink-0" aria-hidden="true" />
        {m["editor.entries.batch_apply"]()}
      </button>
      {#if barCourseTargets.length > 0}
        <select
          class="rounded-glass-sm border border-white-20 bg-black-30 px-2 py-1 text-[0.85rem] text-white outline-none"
          bind:value={barCourseChoice}
          disabled={model.busy}
          aria-label={m["editor.entry.course_add_title"]()}
        >
          <option value="" disabled>{m["editor.entry.course_add_title"]()}</option>
          {#each barCourseTargets as target (target.key)}
            <option value={target.key}>{target.label}</option>
          {/each}
        </select>
        <button class={btnGhost} type="button" disabled={model.busy} onclick={barAddToCourse}>
          <Plus class="size-4 shrink-0" aria-hidden="true" />
          {m["editor.entry.course_add"]()}
        </button>
      {/if}
      <button class={btnDanger} type="button" disabled={model.busy} onclick={barDelete}>
        <Trash2 class="size-4 shrink-0" aria-hidden="true" />
        {m["editor.entries.batch_delete"]()}
      </button>
      <button class={btnGhost} type="button" disabled={model.busy} onclick={barClear}>
        <X class="size-4 shrink-0" aria-hidden="true" />
        {m["editor.entries.clear_selection"]()}
      </button>
    </div>
  </div>
{/if}

<!-- 表操作段：导出、格式参考与副本/另存入口（仅可编辑表，排末尾） -->
{#snippet tableActions()}
  <button
    class="{btnGhost} w-full"
    type="button"
    disabled={!headerReady}
    onclick={() => model.exportTable("header")}
  >
    <Download class="size-4 shrink-0" aria-hidden="true" />
    {m["editor.export.header"]()}
  </button>
  <button
    class="{btnGhost} w-full"
    type="button"
    disabled={!dataReady}
    onclick={() => model.exportTable("data")}
  >
    <Download class="size-4 shrink-0" aria-hidden="true" />
    {m["editor.export.data"]()}
  </button>
  <button
    class="{btnGhost} w-full"
    type="button"
    disabled={!dataReady}
    onclick={() => model.exportTable("package")}
  >
    <Download class="size-4 shrink-0" aria-hidden="true" />
    {m["editor.export.package"]()}
  </button>
  <a
    class="{btnGhost} w-full"
    href="https://github.com/brightmeows/bms-skills/blob/main/skills/bms-table/SKILL.md"
    target="_blank"
    rel="noopener noreferrer"
  >
    <BookOpen class="size-4 shrink-0" aria-hidden="true" />
    {m["table.page.reference"]()}
  </a>
  {#if dataReady && saveAsShared === "same-origin" && editAllowed}
    <button
      class="{btnGhost} w-full"
      type="button"
      disabled={model.busy || model.saving}
      onclick={() => void model.saveAsSharedNow()}
    >
      <Copy class="size-4 shrink-0" aria-hidden="true" />
      {!isEdit && sharedMode ? m["shared.detail.fork"]() : m["editor.save.as_shared"]()}
    </button>
  {/if}
{/snippet}

{#snippet heroActions()}
  {#if isEdit}
    {#if sharedMode && sharedCanWrite}
      <button
        class={btnPrimary}
        type="button"
        disabled={!model.canSave || model.busy || model.saving}
        title={!dataReady ? m["editor.partial.edit_disabled"]() : undefined}
        onclick={() => void model.save()}
      >
        <Save class="size-4 shrink-0" aria-hidden="true" />
        {model.saveLabel}
      </button>
    {/if}
    <button
      class={btnGhostMd}
      type="button"
      disabled={(!model.dirty && !model.staging.dirty) || model.busy || model.saving}
      onclick={() => void model.discardEdits()}
    >
      <RotateCcw class="size-4 shrink-0" aria-hidden="true" />
      {m["editor.discard.unsaved"]()}
    </button>
    <button class={btnGhostMd} type="button" onclick={() => (historyOpen = true)}>
      <History class="size-4 shrink-0" aria-hidden="true" />
      {m["editor.history.title"]()}
    </button>
    <IconButton
      skin="outline"
      size="md"
      ariaLabel={m["editor.undo.undo"]()}
      title={m["editor.undo.undo"]()}
      disabled={!model.canUndo || model.saving}
      onclick={() => model.undo()}
    >
      <Undo2 class="size-4" aria-hidden="true" />
    </IconButton>
    <IconButton
      skin="outline"
      size="md"
      ariaLabel={m["editor.undo.redo"]()}
      title={m["editor.undo.redo"]()}
      disabled={!model.canRedo || model.saving}
      onclick={() => model.redo()}
    >
      <Redo2 class="size-4" aria-hidden="true" />
    </IconButton>
  {:else}
    {#if route.kind === "mirror"}
      <a class={btnGhostMd} href={resolve("/bms/table/mirror")}>
        <ArrowLeft class="size-4 shrink-0" aria-hidden="true" />
        {m["mirror.back_to_list"]()}
      </a>
    {/if}
    {#if showPrimary}
      <button
        class={btnPrimary}
        type="button"
        disabled={!dataReady}
        title={!dataReady ? m["editor.partial.edit_disabled"]() : editHint}
        onclick={handlePrimary}
      >
        <Pencil class="size-4 shrink-0" aria-hidden="true" />
        {primaryLabel}
      </button>
    {/if}
    {#if importUrl !== null}
      <button
        class={!showPrimary ? btnPrimary : btnGhostMd}
        type="button"
        title={importUrl}
        onclick={copyImportUrl}
      >
        {#if cb.copied}
          <Check class="size-4 shrink-0 text-success" aria-hidden="true" />
        {:else if cb.failed}
          <TriangleAlert class="size-4 shrink-0 text-error" aria-hidden="true" />
        {:else}
          <Copy class="size-4 shrink-0" aria-hidden="true" />
        {/if}
        {cb.copied
          ? m["common.copied"]()
          : cb.failed
            ? m["common.copy_failed"]()
            : m["table.view.copy_import"]()}
      </button>
    {/if}
    {#if route.kind === "mirror" && sourceUrl !== undefined && sourceUrl !== ""}
      <a class={btnGhostMd} href={sourceUrl} target="_blank" rel="noopener noreferrer">
        {m["mirror.original_link"]()}
        <ExternalLink class="size-4 shrink-0" aria-hidden="true" />
      </a>
    {/if}
    {#if headerUrl !== null}
      <a class={btnGhostMd} href={headerUrl} target="_blank" rel="noopener noreferrer">
        {m["table.view.header"]()}
        <ExternalLink class="size-4 shrink-0" aria-hidden="true" />
      </a>
    {/if}
    {#if dataReady && model.dataFetchUrl !== null}
      <a class={btnGhostMd} href={model.dataFetchUrl} target="_blank" rel="noopener noreferrer">
        {m["table.view.data"]()}
        <ExternalLink class="size-4 shrink-0" aria-hidden="true" />
      </a>
    {/if}
  {/if}
{/snippet}

{#snippet heroPane()}
  <PageHero
    clamp={false}
    titleText={model.pageTitle}
    meta={model.symbol.trim() !== "" ? m["table.page.symbol"]({ symbol: model.symbol }) : undefined}
    actions={headerReady && (isEdit || !createMode) ? heroActions : undefined}
    extra={healthNotice || disclaimer ? heroNotices : undefined}
  >
    {#snippet title()}
      {#if isEdit}
        <input
          class="w-full rounded-glass-sm bg-transparent text-center outline-none [font:inherit] placeholder:text-white-30 focus-visible:ring-2 focus-visible:ring-accent/40"
          type="text"
          bind:value={model.name}
          placeholder={model.pageTitle}
          disabled={model.busy || !dataReady}
          aria-label={m["editor.fields.name"]()}
          oninput={() => model.markDirty()}
        />
      {:else}
        {model.pageTitle}
      {/if}
    {/snippet}
  </PageHero>
{/snippet}

{#snippet heroNotices()}
  {#if healthNotice}
    <p
      class="mx-auto max-w-[1000px] rounded-glass-sm border border-warning/40 bg-warning/10 px-4 py-2 text-center text-[0.9rem] text-warning-light"
    >
      {healthNotice}
    </p>
  {/if}
  {#if disclaimer}
    <p class="mx-auto max-w-[1000px] text-center text-[0.9rem] text-white-60">
      {disclaimer}
    </p>
  {/if}
{/snippet}

{#snippet switcherPane()}
  {#if model.pendingDraft !== null}
    <div
      class="mx-auto mb-4 flex w-full max-w-[1000px] flex-col gap-3 rounded-glass-sm border border-amber-300/40 bg-amber-300/10 px-4 py-3 text-[0.9rem] sm:flex-row sm:items-center sm:justify-between"
    >
      <div class="min-w-0">
        <p class="font-semibold text-amber-200">{m["editor.draft.found_title"]()}</p>
        <p class="mt-1 text-white-70">
          {m["editor.draft.found_desc"]({ time: model.formatClock(model.pendingDraft.savedAt) })}
        </p>
      </div>
      <div class="flex shrink-0 flex-wrap items-center gap-2">
        <button class={btnPrimary} type="button" onclick={restorePendingDraftFromBanner}>
          <History class="size-4 shrink-0" aria-hidden="true" />
          {m["editor.draft.restore"]()}
        </button>
        <button class={btnGhostMd} type="button" onclick={() => void model.discardPendingDraft()}>
          <Trash2 class="size-4 shrink-0" aria-hidden="true" />
          {m["editor.draft.discard"]()}
        </button>
      </div>
    </div>
  {/if}
  {#if headerReady && actions}
    <div
      class="mx-auto mb-4 flex w-full max-w-[1000px] flex-wrap items-center justify-center gap-2"
    >
      {@render actions()}
    </div>
  {/if}
  {#if !isEdit && model.dirty}
    <div
      class="mx-auto mb-4 flex w-full max-w-[1000px] flex-col gap-3 rounded-glass-sm border border-warning/40 bg-warning/10 px-4 py-3 text-[0.9rem] sm:flex-row sm:items-center sm:justify-between"
      role="status"
    >
      <div class="min-w-0">
        <p class="font-semibold text-warning-light">{m["editor.unsaved_view.title"]()}</p>
        <p class="mt-1 text-white-70">{m["editor.unsaved_view.desc"]()}</p>
      </div>
      <div class="flex shrink-0 flex-wrap items-center gap-2">
        {#if showPrimary}
          <button
            class={btnGhostMd}
            type="button"
            disabled={!dataReady}
            onclick={() => handleDockSetMode("edit")}
          >
            <Pencil class="size-4 shrink-0" aria-hidden="true" />
            {m["editor.dock.continue_edit"]()}
          </button>
        {/if}
        {#if model.canSave}
          <button
            class={btnPrimary}
            type="button"
            disabled={model.busy || model.saving}
            onclick={() => void model.save()}
          >
            <Save class="size-4 shrink-0" aria-hidden="true" />
            {model.saveLabel}
          </button>
        {/if}
        <button
          class={btnGhostMd}
          type="button"
          disabled={model.busy || model.saving}
          onclick={() => void model.discardEdits()}
        >
          <RotateCcw class="size-4 shrink-0" aria-hidden="true" />
          {m["editor.discard.unsaved"]()}
        </button>
      </div>
    </div>
  {/if}
  {#if isEdit && sharedMode && !sharedCanWrite}
    <p
      class="mx-auto mb-4 w-full max-w-[1000px] rounded-glass-sm border border-white-15 bg-black-20 px-3 py-2 text-[0.85rem] text-white-65"
    >
      {m["editor.frame.shared_local_hint"]()}
    </p>
  {/if}
  {#if headerReady && isEdit}
    <div class="sticky top-[3.75rem] z-30 mx-auto mb-4 w-full max-w-350">
      <GlassPanel
        padding="sm"
        class="w-full"
        style={{ "background-color": "var(--color-background)" }}
      >
        <TableCardBar
          items={cardBarItems}
          ariaLabel={m["table.page.sections"]()}
          onToggle={toggleCard}
        />
      </GlassPanel>
    </div>
  {:else if headerReady}
    <div class="mx-auto mb-4 w-full max-w-[1000px]">
      <TableCardBar
        items={cardBarItems}
        ariaLabel={m["table.page.sections"]()}
        onToggle={toggleCard}
      />
    </div>
  {/if}
  {#if isEdit && !dataReady}
    <div class="mx-auto mb-4 flex w-full max-w-[1000px] flex-col items-center gap-2">
      <p
        class="rounded-glass-sm border border-white-15 bg-black-20 px-3 py-2 text-[0.85rem] text-white-65"
      >
        {m["editor.partial.edit_disabled"]()}
      </p>
    </div>
  {/if}
{/snippet}

{#snippet headerLoadingPane()}
  <div class="p-8">
    <LoadingProgress
      title={m["table.loading.data_title"]()}
      message={model.loadMessage}
      detail={model.loadDetail}
      progress={0}
      variant="indeterminate"
    />
  </div>
{/snippet}

{#snippet headerErrorPane()}
  {@render errorDisplayPane(
    m["common.load_failed"](),
    model.headerError ?? m["common.unknown_error"](),
    m["common.check_network"](),
    m["common.reload"](),
    model.retryAll
  )}
{/snippet}

{#snippet errorDisplayPane(
  title: string,
  message: string,
  tip: string,
  buttonLabel: string,
  onRetry: () => void | Promise<void>
)}
  <div class="p-12 text-center">
    <TriangleAlert class="mx-auto mb-4 size-16 text-error" strokeWidth={1.5} aria-hidden="true" />
    <h3 class="mb-4 text-error">{title}</h3>
    <p class="message-error my-6">
      {message}
    </p>
    <p class="mb-6 text-white-70">{tip}</p>
    <button class={btnPrimaryLarge} type="button" onclick={() => void onRetry()}>
      {buttonLabel}
    </button>
  </div>
{/snippet}

{#snippet headerPane()}
  <HeaderCard
    editing={isEdit}
    {model}
    headerUrl={headerUrl ?? undefined}
    {management}
    bind:levelRefHasData
    bind:levelRefLoadState
  />
{/snippet}

{#snippet entriesPane()}
  <EntriesCard
    editing={isEdit}
    {model}
    onAddDrawerOpenChange={(o) => (addDrawerOpen = o)}
    bind:hiddenLevels
    bind:hideUnassigned
  />
{/snippet}

{#snippet coursePane()}
  <CourseCard editing={isEdit} {model} {dropTargetKey} />
{/snippet}

{#snippet importSection()}
  {#if ImportSection !== null}
    {const Section = $derived(ImportSection)}
    <Section
      bind:name={model.name}
      bind:symbol={model.symbol}
      bind:tag={model.tag}
      bind:headerMode={model.headerMode}
      bind:levels={model.levels}
      bind:extraHeader={model.extraHeader}
      bind:courseModel={model.courseModel}
      bind:entries={model.entries}
      bind:levelHints={model.levelHints}
      disabled={model.busy || !dataReady}
      onChange={model.markDirty}
      onNotice={(value: EditorNotice | null) => (model.notice = value)}
      confirm={(message) => confirmDialog.ask(message, { destructive: true })}
      runAction={model.action}
    />
  {/if}
{/snippet}
