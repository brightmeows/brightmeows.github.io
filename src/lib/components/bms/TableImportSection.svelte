<script module lang="ts">
  import type { CourseModel } from "@brightmeows/bms/course";
  import type { ChartData } from "@brightmeows/bms/format";

  import type { EditorNotice } from "#lib/controllers/editor.js";

  /** 编辑态导入区：只在进入编辑模式后动态加载，查看态包体不背导入器。 */
  export interface TableImportSectionProps {
    name: string;
    symbol: string;
    tag: string;
    headerMode: string;
    levels: string[];
    extraHeader: Record<string, unknown>;
    courseModel: CourseModel;
    entries: ChartData[];
    levelHints: Record<string, string>;
    disabled: boolean;
    onChange: () => void;
    onNotice: (notice: EditorNotice | null) => void;
    /** 动作事务入口：一次导入用户动作落一条更改记录。 */
    runAction?:
      | ((label: string, run: () => void, options?: { key?: string | undefined }) => void)
      | undefined;
    /** 应用前的确认原语（玻璃弹层）：replace 覆盖与表头套用先问过再写。 */
    confirm: (message: string) => Promise<boolean>;
  }
</script>

<script lang="ts">
  /**
   * 导入面板：合并包与 header/data 的粘贴上传、镜像表 fork、按条目从其他镜像
   * 或共享表选择导入，以及本地 BMS/BMSON 拖拽（目录递归收集、MD5 与 SHA-256、
   * UTF-8/Shift_JIS 编码嗅探、头部字段预填与文件等级建议一键指派）。
   */
  import {
    splitNewEntries,
    type BmsDropResult,
    type EntryImportResult,
    type TableImportResult,
  } from "@brightmeows/bms/editor";
  import { applyHashList, type HashListParseResult } from "@brightmeows/bms/hash-list";
  import { editorHeaderState } from "@brightmeows/bms/header";

  import BmsDropZone from "#lib/components/bms/BmsDropZone.svelte";
  import HashListPanel from "#lib/components/bms/HashListPanel.svelte";
  import TableEntryImportPanel from "#lib/components/bms/TableEntryImportPanel.svelte";
  import TableImportPanel from "#lib/components/bms/TableImportPanel.svelte";
  import { planImportApply, strictWarningsNotice } from "#lib/controllers/editor.js";
  import { m } from "#lib/paraglide/messages.js";

  let {
    name = $bindable(""),
    symbol = $bindable(""),
    tag = $bindable(""),
    headerMode = $bindable(""),
    levels = $bindable([]),
    extraHeader = $bindable({}),
    courseModel = $bindable(),
    entries = $bindable([]),
    levelHints = $bindable({}),
    disabled,
    onChange,
    onNotice,
    confirm,
    runAction = undefined,
  }: TableImportSectionProps = $props();

  function act(label: string, run: () => void): void {
    if (runAction !== undefined) runAction(label, run);
    else run();
  }

  function applyImportedHeader(header: Record<string, unknown>): void {
    const state = editorHeaderState(header);
    name = state.name;
    symbol = state.symbol;
    tag = state.tag;
    headerMode = state.mode;
    levels = state.levels;
    courseModel = state.courseModel;
    extraHeader = state.extra;
  }

  async function handleImport(result: TableImportResult): Promise<void> {
    const gate = planImportApply({
      headerApplied: result.header !== null,
      hasData: result.data !== null,
      dataMode: result.dataMode,
      currentCount: entries.length,
    });
    if (gate.kind === "confirm" && !(await confirm(gate.message))) return;
    const sourceLabel =
      result.source === "paste"
        ? m["editor.import.source_paste"]()
        : result.source === "file"
          ? m["editor.import.source_file"]()
          : m["editor.import.source_fork"]();
    let noticeText: string;
    let nextEntries: ChartData[] | null = null;
    let addedCount = 0;
    if (result.data !== null) {
      const imported = result.data.map((item) => ({ ...item }) as ChartData);
      if (result.dataMode === "append") {
        const { added, skipped } = splitNewEntries(entries, imported);
        nextEntries = [...entries, ...(added as ChartData[])];
        addedCount = added.length;
        noticeText = m["editor.import.dedup_done"]({
          source: sourceLabel,
          added: added.length,
          skipped,
        });
      } else {
        nextEntries = imported;
        noticeText = m["editor.import.done"]({ source: sourceLabel });
      }
    } else {
      noticeText = m["editor.import.done"]({ source: sourceLabel });
    }
    const label =
      result.header !== null && result.data !== null
        ? m["editor.action.import_all"]()
        : result.header !== null
          ? m["editor.action.import_header"]()
          : result.dataMode === "append"
            ? m["editor.action.import_append"]({ count: addedCount })
            : m["editor.action.import_replace"]({ count: nextEntries?.length ?? 0 });
    const changed =
      result.header !== null ||
      (nextEntries !== null && (result.dataMode !== "append" || addedCount > 0));
    if (changed) {
      act(label, () => {
        if (result.header !== null) applyImportedHeader(result.header);
        if (nextEntries !== null) entries = nextEntries;
      });
    }
    onChange();
    const warningsText = strictWarningsNotice(result.warnings);
    if (warningsText !== "") {
      onNotice({ kind: "warn", text: noticeText + " " + warningsText });
    } else {
      onNotice({ kind: "ok", text: noticeText });
    }
  }

  function handleDropAdd(result: BmsDropResult): void {
    if (result.added.length > 0) {
      act(m["editor.action.entries_add"]({ count: result.added.length }), () => {
        entries = [...entries, ...(result.added as ChartData[])];
      });
      levelHints = { ...levelHints, ...result.hints };
      onChange();
    }
    onNotice({
      kind: result.added.length > 0 ? "ok" : "warn",
      text: m["editor.drop.done"]({
        added: result.added.length,
        skipped: result.skipped,
        failed: result.failed,
      }),
    });
  }

  function handleEntryImport(result: EntryImportResult): void {
    if (result.added.length > 0) {
      act(
        m["editor.action.entries_import"]({
          source: result.sourceLabel,
          count: result.added.length,
        }),
        () => {
          entries = [...entries, ...(result.added as ChartData[])];
        }
      );
    }
    onChange();
    onNotice({
      kind: result.added.length > 0 ? "ok" : "warn",
      text: m["editor.entry.import.done"]({
        source: result.sourceLabel,
        added: result.added.length,
        skipped: result.skipped,
      }),
    });
  }

  /** 哈希清单：在条目与段位行上双向补哈希（只补缺失，冲突保留）。 */
  function handleHashList(parsed: HashListParseResult): void {
    const applied = applyHashList(entries, courseModel, parsed.rows);
    if (applied.filled > 0) {
      act(m["editor.action.hash_fill"]({ count: applied.filled }), () => {
        entries = applied.entries as ChartData[];
        courseModel = applied.courseModel;
      });
    }
    let text: string = m["editor.hashlist.done"]({
      filled: applied.filled,
      entries: applied.entryRows,
      courses: applied.courseRows,
      conflicts: applied.conflicts,
      unmatched: applied.unmatched,
    });
    if (parsed.invalidLines > 0) {
      text += " " + m["editor.hashlist.invalid"]({ count: parsed.invalidLines });
    }
    onChange();
    onNotice({ kind: applied.filled > 0 ? "ok" : "warn", text });
  }
</script>

<div class="flex flex-col gap-4">
  <BmsDropZone {entries} {disabled} onadd={handleDropAdd} />
  <TableEntryImportPanel {entries} {disabled} onapply={handleEntryImport} />
  <TableImportPanel {disabled} onapply={handleImport} />
  <HashListPanel {disabled} onapply={handleHashList} />
</div>
