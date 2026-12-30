import { serializeCourse, type CourseModel } from "@brightmeows/bms/course";
import type { ChartData } from "@brightmeows/bms/format";
import {
  emptyHistory,
  jumpToApplied as jumpAppliedState,
  pushSnapshot,
  redoSnapshot,
  rewindAll,
  undoSnapshot,
  type HistoryOp,
  type HistoryState,
} from "@brightmeows/bms/history";
import { untrack } from "svelte";

/**
 * 编辑会话历史子模型：撤销/重做快照栈与基线（行为冻结拆分，与 loader/drafts
 * 同模式）。栈序与合并语义在 @brightmeows/bms/history（纯转移有测试），本文件
 * 只做响应式宿主：栈与基线的 $state、脏标记派生、基线记录 effect 与撤销后的
 * 草稿联动。快照组装（course 破代理）与应用（直写状态绕 setter）由宿主注入。
 */
export interface EditSnapshot {
  name: string;
  symbol: string;
  tag: string;
  headerMode: string;
  levels: string[];
  entries: ChartData[];
  extraHeader: Record<string, unknown>;
  course: CourseModel;
}

/** 基线：进入编辑或最近保存的内容参照；course 预序列化供脏比较。 */
export interface BaselineSnapshot extends EditSnapshot {
  courseSerialized: string;
  extraHeaderSerialized: string;
}

/** 时间线单行视图数据（操作名与时刻）。 */
export interface HistoryEntryView {
  label: string;
  at: number;
}

/** 动作级事务选项：同键连续输入可合并为一条。 */
export interface RunHistoryActionOptions {
  key?: string | undefined;
}

/** 动作级事务入口：进入时抓一次前置快照，函数内的 setter 写入不再单独压栈。 */
export type RunHistoryAction = (
  label: string,
  run: () => void,
  options?: RunHistoryActionOptions
) => void;

export interface HistoryLifecycleDeps {
  /** 读取当前模型现值（course 按引用传，供序列化追踪深层变更；不做代理打破）。 */
  current: () => EditSnapshot;
  /** 应用快照到模型：宿主直写状态绕公共 setter，避免应用动作再压栈产生自环。 */
  apply: (snapshot: EditSnapshot) => void;
  /** 无基线时的脏语义（新表草稿认领态视为有修改）。 */
  baselineAbsentDirty: () => boolean;
  /** 远端（或种子）内容完整套用且未走草稿：此刻记基线。 */
  baselineReady: () => boolean;
  /** 撤销/重做应用后清成功类通知。 */
  clearOkNotice: () => void;
  /** 回基线时的草稿落账（草稿态复位与文件删除由宿主处理）。 */
  onBaseline: () => void;
}

/**
 * 动作事务记录器：动作内 setter 的自动压栈退让给事务入口的一次快照；
 * 嵌套事务并入外层，失败（抛错）不落记录。
 */
function createActionRecorder(
  capture: () => EditSnapshot,
  read: () => HistoryState<EditSnapshot>,
  write: (next: HistoryState<EditSnapshot>) => void
) {
  let inAction = false;

  /** 操作前压当前快照进撤销栈；同键且静默窗口内的连续输入合并为一条。 */
  function captureForUndo(op: HistoryOp): void {
    if (inAction) return;
    write(pushSnapshot(read(), capture(), op, Date.now()));
  }

  function runAction(label: string, run: () => void, options?: RunHistoryActionOptions): void {
    if (inAction) {
      run();
      return;
    }
    const before = capture();
    inAction = true;
    let completed = false;
    try {
      run();
      completed = true;
    } finally {
      inAction = false;
      if (completed) {
        write(pushSnapshot(read(), before, { label, key: options?.key }, Date.now()));
      }
    }
  }

  return { captureForUndo, runAction };
}

/**
 * 脏标记比较（基线比较派生：undo 回基线即恢复“与线上一致”语义）。
 * entries 的比较是引用相等：依赖“条目数组所有写入都整体换引用”的不变量
 * （map/spread/removeIndices/moveItem，无原地元素改写；已核对全部写入口）。
 * 引入原地改写路径时必须同步改这里，否则脏标记与草稿自动落盘会静默失效。
 */
function snapshotDirty(
  current: EditSnapshot,
  base: BaselineSnapshot | null,
  absentDirty: boolean
): boolean {
  if (base === null) return absentDirty;
  // buildEditorHeader 对核心文本字段 trim 后落库；基线可能来自已 trim 的保存
  // 载荷，比较时两侧统一 trim，避免保存后因表单保留空白而永久判脏。
  return (
    current.name.trim() !== base.name.trim() ||
    current.symbol.trim() !== base.symbol.trim() ||
    current.tag.trim() !== base.tag.trim() ||
    current.headerMode.trim() !== base.headerMode.trim() ||
    current.levels.length !== base.levels.length ||
    current.levels.some((level, index) => base.levels[index] !== level) ||
    current.entries !== base.entries ||
    JSON.stringify(serializeCourse(current.course)) !== base.courseSerialized ||
    JSON.stringify(current.extraHeader) !== base.extraHeaderSerialized
  );
}

/** 栈目到时间线视图行的映射。 */
function toEntryView(entry: { label: string; at: number }): HistoryEntryView {
  return { label: entry.label, at: entry.at };
}

/** 基线应用副本：course/extraHeader 克隆防原地编辑写穿，entries 保留引用供脏比较。 */
function cloneBaseline(baseline: BaselineSnapshot): EditSnapshot {
  return {
    ...baseline,
    extraHeader: $state.snapshot(baseline.extraHeader),
    course: $state.snapshot(baseline.course),
  };
}

/** 编辑会话历史子模型工厂（输入经 getter 保持响应式）。 */
export function createHistoryLifecycle(deps: HistoryLifecycleDeps) {
  let history = $state<HistoryState<EditSnapshot>>(emptyHistory());
  let baseline = $state<BaselineSnapshot | null>(null);

  function captureSnapshot(): EditSnapshot {
    const current = deps.current();
    return { ...current, course: $state.snapshot(current.course) };
  }

  function baselineOf(snapshot: EditSnapshot): BaselineSnapshot {
    return {
      ...snapshot,
      courseSerialized: JSON.stringify(serializeCourse(snapshot.course)),
      extraHeaderSerialized: JSON.stringify(snapshot.extraHeader),
    };
  }

  function captureBaseline(): BaselineSnapshot {
    return baselineOf(captureSnapshot());
  }

  const recorder = createActionRecorder(
    captureSnapshot,
    () => history,
    (next) => {
      history = next;
    }
  );

  function applyAndSettle(snapshot: EditSnapshot): void {
    deps.apply(snapshot);
    deps.clearOkNotice();
    if (!isDirty) {
      // 回到基线：无未保存修改，旧草稿一并清掉；dirty 为真时草稿防抖
      // effect 随派生自动重启，无需显式通知
      deps.onBaseline();
    }
  }

  function undo(): void {
    const result = undoSnapshot(history, captureSnapshot());
    if (result === undefined) return;
    history = result.state;
    applyAndSettle(result.restore);
  }

  function redo(): void {
    const result = redoSnapshot(history, captureSnapshot());
    if (result === undefined) return;
    history = result.state;
    applyAndSettle(result.restore);
  }

  /** 跳到完成 applied 个已应用操作的状态（applied ≥ 1）；基线恢复只走 restoreBaseline。 */
  function jumpToApplied(applied: number): void {
    if (applied <= 0) return;
    const result = jumpAppliedState(history, captureSnapshot(), applied);
    if (result === undefined) return;
    history = result.state;
    applyAndSettle(result.restore);
  }

  /** 恢复真实基线：已应用操作全部转入可重做区；草稿恢复等栈空场景也直接回基线（设计决策）。 */
  function restoreBaseline(): void {
    if (baseline === null) return;
    history = rewindAll(history, captureSnapshot());
    deps.apply(cloneBaseline(baseline));
    deps.clearOkNotice();
    if (!isDirty) deps.onBaseline();
  }

  const isDirty = $derived.by(() =>
    snapshotDirty(deps.current(), baseline, deps.baselineAbsentDirty())
  );

  const canUndoNow = $derived(history.undo.length > 0);
  const canRedoNow = $derived(history.redo.length > 0);
  /** 时间线视图：undo 按时间正序，redo 反转为可重做的未来正序。 */
  const historyUndoView = $derived(history.undo.map(toEntryView));
  const historyRedoView = $derived([...history.redo].reverse().map(toEntryView));
  const historyView = $derived({
    undo: historyUndoView,
    redo: historyRedoView,
    dirty: isDirty,
    hasBaseline: baseline !== null,
  });

  // 远端（或种子）内容完整套用且未走草稿：记基线并清会话历史。
  // 草稿恢复不算基线，基线停留远端态，恢复后即为“有修改”。
  $effect(() => {
    if (!deps.baselineReady()) return;
    // 只随 baselineReady 翻转记一次；captureBaseline 会读 entries 等状态，
    // 不 untrack 的话任何编辑都会重记基线并清空撤销栈。
    baseline = untrack(captureBaseline);
    history = emptyHistory();
  });

  /**
   * 保存成功：基线推进到实际提交的快照并清会话历史（undo 不得撤回已落库内容）。
   * 保存规划期间模型可能被其他操作改动，不能拿完成时的当前状态当基线。
   */
  function commitBaseline(snapshot?: EditSnapshot): void {
    baseline = snapshot === undefined ? captureBaseline() : baselineOf(snapshot);
    history = emptyHistory();
  }

  /** 放弃未保存修改：清会话历史（基线由基线 effect 随回载重记）。 */
  function resetHistory(): void {
    history = emptyHistory();
  }

  return {
    get isDirty() {
      return isDirty;
    },
    get baseline() {
      return baseline;
    },
    get canUndo() {
      return canUndoNow;
    },
    get canRedo() {
      return canRedoNow;
    },
    get historyUndo() {
      return historyUndoView;
    },
    get historyRedo() {
      return historyRedoView;
    },
    get hasBaseline() {
      return baseline !== null;
    },
    get historyView() {
      return historyView;
    },
    captureForUndo: recorder.captureForUndo,
    runAction: recorder.runAction,
    undo,
    redo,
    jumpToApplied,
    restoreBaseline,
    commitBaseline,
    resetHistory,
  };
}

export type HistoryLifecycle = ReturnType<typeof createHistoryLifecycle>;
