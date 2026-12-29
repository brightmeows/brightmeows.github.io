<script lang="ts">
  import {
    addChartToCourse,
    addCourseToGroup,
    addGroupToModel,
    moveCourseInModel,
    moveCourseToIndex,
    removeCourseFromModel,
    removeGroupFromModel,
    type CourseModel,
    type EditableCourse,
  } from "@brightmeows/bms/course";
  import type { Course, ResolvedCourseGroup } from "@brightmeows/bms/format";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash2 from "@lucide/svelte/icons/trash-2";

  import CourseRowEdit from "./CourseRowEdit.svelte";
  import CourseRowView from "./CourseRowView.svelte";

  import InlineEmpty from "#lib/components/ui/InlineEmpty.svelte";
  import { btnGhost, btnIconDanger } from "#lib/constants/ui-classes.js";
  import type { EditorNotice } from "#lib/controllers/editor.js";
  import { m } from "#lib/paraglide/messages.js";
  import { createDragList } from "#lib/utils/ui/dnd-list.svelte.js";

  /**
   * 段位内容：查看态与编辑态共用组遍历、组标题与全宽课程行；卡片显隐由页面管理。
   * 查看态严格只读；编辑态在行内展开表单，一次只展开一行。
   * picker 多选与跨表来源（镜像加共享）；段位行可读 BMS 文件，也可接页面遮罩
   * 路由来的文件拖入；拖拽与按钮共用课程文件管线，只写段位行；条目可拖进段位
   * 或经行内“加入段位”动作；段位与谱面两张列表保持独立，不自动互写。
   * 反查只做段位到当前表与外部表（镜像走搜索索引，共享表由用户选表查
   * data.json），只展示元数据，不写入；共享表不建全局索引。
   */
  interface Props {
    editing: boolean;
    groups?: ResolvedCourseGroup[];
    model?: CourseModel;
    entries?: Record<string, unknown>[];
    symbol?: string;
    /** data.json 未就绪时谱面解析状态显示“无法判定”。 */
    dataReady?: boolean;
    /** 查看态缺少模型形状时由页面传入；编辑态自动取 model.shape。 */
    nested?: boolean | undefined;
    disabled?: boolean;
    onChange?: (() => void) | undefined;
    /** 动作事务入口：一次用户动作一条更改记录（同键连续输入可合并）。 */
    runAction?:
      | ((label: string, run: () => void, options?: { key?: string | undefined }) => void)
      | undefined;
    /** 编辑反馈通知的出口（dock notice 区展示）；缺省不通知。 */
    onNotice?: ((notice: EditorNotice) => void) | undefined;
    /** 页面遮罩解析到的活动文件落点 key；编辑态用于行高亮。 */
    dropTargetKey?: string | null | undefined;
  }

  let {
    editing,
    groups = [],
    model = $bindable(undefined),
    entries = [],
    symbol = "",
    dataReady = true,
    nested = undefined,
    disabled = false,
    onChange,
    runAction = undefined,
    onNotice = undefined,
    dropTargetKey = null,
  }: Props = $props();

  function act(label: string, run: () => void, mergeKey?: string): void {
    if (runAction !== undefined) {
      runAction(label, run, mergeKey === undefined ? undefined : { key: mergeKey });
    } else {
      run();
    }
  }

  interface ViewCourseItem {
    kind: "view";
    course: Course;
    key: string;
    courseIndex: number;
  }

  interface EditCourseItem {
    kind: "edit";
    course: EditableCourse;
    key: string;
    courseIndex: number;
  }

  type CourseItem = ViewCourseItem | EditCourseItem;

  interface DisplayGroup {
    key: string;
    groupIndex: number;
    items: CourseItem[];
  }

  const courseKeys = new WeakMap<EditableCourse, number>();
  let nextCourseKey = 1;
  let expandedKey = $state<string | null>(null);
  let pendingExpand = $state<{ groupIndex: number; courseIndex: number } | null>(null);

  function keyFor(course: EditableCourse): number {
    let key = courseKeys.get(course);
    if (key === undefined) {
      key = nextCourseKey;
      nextCourseKey += 1;
      courseKeys.set(course, key);
    }
    return key;
  }

  function editKey(course: EditableCourse): string {
    return `edit:${keyFor(course)}`;
  }

  function viewKey(groupIndex: number, courseIndex: number): string {
    return `view:${groupIndex}:${courseIndex}`;
  }

  const displayGroups = $derived.by<DisplayGroup[]>(() => {
    if (editing) {
      if (model === undefined) return [];
      return model.groups.map((group, groupIndex) => ({
        key: `group:${groupIndex}`,
        groupIndex,
        items: group.courses.map((course, courseIndex) => ({
          kind: "edit" as const,
          course,
          key: editKey(course),
          courseIndex,
        })),
      }));
    }

    return groups.map((group, groupIndex) => ({
      key: `group:${groupIndex}`,
      groupIndex,
      items: group.map((course, courseIndex) => ({
        kind: "view" as const,
        course,
        key: viewKey(groupIndex, courseIndex),
        courseIndex,
      })),
    }));
  });

  const showGroups = $derived(nested ?? (editing ? model?.shape === "nested" : groups.length > 1));

  /** 组前课程数前缀和：行内课程下标换算全局扁平下标（拖拽行标识）。 */
  const groupOffsets = $derived.by(() => {
    const offsets: number[] = [];
    let acc = 0;
    if (editing && model !== undefined) {
      for (const group of model.groups) {
        offsets.push(acc);
        acc += group.courses.length;
      }
    } else {
      for (const group of groups) {
        offsets.push(acc);
        acc += group.length;
      }
    }
    return offsets;
  });

  /** 扁平下标到组与组内位置的映射；拖拽限定同组换位。 */
  const coursePositions = $derived.by(() => {
    const map = new Map<number, { groupIndex: number; courseIndex: number }>();
    let flat = 0;
    if (editing && model !== undefined) {
      model.groups.forEach((group, groupIndex) => {
        group.courses.forEach((_, courseIndex) => {
          map.set(flat, { groupIndex, courseIndex });
          flat += 1;
        });
      });
    }
    return map;
  });

  const dnd = createDragList({
    enabled: () => editing && !disabled,
    canDrop: (from, to) => {
      const source = coursePositions.get(from);
      const target = coursePositions.get(to);
      return (
        source !== undefined && target !== undefined && source.groupIndex === target.groupIndex
      );
    },
    onMove: (from, to) => {
      const source = coursePositions.get(from);
      const target = coursePositions.get(to);
      if (
        model === undefined ||
        source === undefined ||
        target === undefined ||
        source.groupIndex !== target.groupIndex
      ) {
        return;
      }
      const current = model;
      act(m["editor.action.course_move"](), () => {
        model = moveCourseToIndex(
          current,
          source.groupIndex,
          source.courseIndex,
          target.courseIndex
        );
      });
      onChange?.();
    },
  });

  function toggle(key: string): void {
    expandedKey = expandedKey === key ? null : key;
  }

  $effect(() => {
    if (pendingExpand === null || model === undefined) return;
    const course = model.groups[pendingExpand.groupIndex]?.courses[pendingExpand.courseIndex];
    if (course !== undefined) expandedKey = editKey(course);
    pendingExpand = null;
  });

  $effect(() => {
    if (!editing) expandedKey = null;
  });

  function addGroup(): void {
    if (model === undefined) return;
    const next = addGroupToModel(model);
    pendingExpand = { groupIndex: next.groups.length - 1, courseIndex: 0 };
    act(m["editor.action.course_group_add"](), () => {
      model = next;
    });
    onChange?.();
  }

  function addCourse(groupIndex: number): void {
    if (model === undefined) return;
    const next = addCourseToGroup(model, groupIndex);
    const group = next.groups[groupIndex];
    pendingExpand = {
      groupIndex,
      courseIndex: group === undefined ? 0 : group.courses.length - 1,
    };
    act(m["editor.action.course_add"](), () => {
      model = next;
    });
    onChange?.();
  }

  function removeCourse(groupIndex: number, courseIndex: number): void {
    if (model === undefined) return;
    const course = model.groups[groupIndex]?.courses[courseIndex];
    if (course === undefined) return;
    const name = course.name.trim() || m["course.unnamed"]();
    const key = editKey(course);
    const current = model;
    act(m["editor.action.course_remove"]({ name }), () => {
      model = removeCourseFromModel(current, groupIndex, courseIndex);
    });
    if (expandedKey === key) expandedKey = null;
    onChange?.();
    onNotice?.({
      kind: "ok",
      text: m["editor.undo.course_deleted"]({ name }),
    });
  }

  function moveCourse(groupIndex: number, courseIndex: number, delta: number): void {
    if (model === undefined) return;
    const current = model;
    act(m["editor.action.course_move"](), () => {
      model = moveCourseInModel(current, groupIndex, courseIndex, delta);
    });
    onChange?.();
  }

  function removeGroup(groupIndex: number): void {
    if (model === undefined) return;
    const group = model.groups[groupIndex];
    if (group === undefined) return;
    const courseCount = group.courses.length;
    const current = model;
    act(m["editor.action.course_group_remove"]({ index: groupIndex + 1 }), () => {
      model = removeGroupFromModel(current, groupIndex);
    });
    expandedKey = null;
    onChange?.();
    onNotice?.({
      kind: "ok",
      text: m["editor.undo.group_deleted"]({ index: groupIndex + 1, count: courseCount }),
    });
  }
</script>

<div class="flex flex-col gap-3">
  <div class="flex flex-col gap-3">
    <div class="flex flex-wrap items-center gap-2">
      <span class="text-[0.85rem] text-white-50">{m["editor.course.hint"]()}</span>
      {#if editing}
        <div class="ml-auto flex flex-wrap gap-2">
          {#if showGroups}
            <button class={btnGhost} type="button" {disabled} onclick={addGroup}>
              <Plus class="size-4 shrink-0" aria-hidden="true" />
              {m["editor.course.group_add"]()}
            </button>
          {:else}
            <button class={btnGhost} type="button" {disabled} onclick={() => addCourse(0)}>
              <Plus class="size-4 shrink-0" aria-hidden="true" />
              {m["editor.course.add"]()}
            </button>
          {/if}
        </div>
      {/if}
    </div>

    {#if displayGroups.length === 0}
      <InlineEmpty text={m["editor.course.empty"]()} />
    {:else}
      {#each displayGroups as group (group.key)}
        <section class="flex flex-col gap-2">
          {#if showGroups}
            <div class="flex flex-wrap items-center gap-2">
              <h3 class="text-[1rem] font-semibold text-white-90">
                {m["editor.course.group"]({ index: group.groupIndex + 1 })}
              </h3>
              <span class="text-[0.8rem] text-white-50">
                {m["course.course_count"]({ count: group.items.length })}
              </span>
              {#if editing}
                <div class="ml-auto flex flex-wrap gap-2">
                  <button
                    class={btnGhost}
                    type="button"
                    {disabled}
                    onclick={() => addCourse(group.groupIndex)}
                  >
                    <Plus class="size-4 shrink-0" aria-hidden="true" />
                    {m["editor.course.add"]()}
                  </button>
                  <button
                    class={btnIconDanger}
                    type="button"
                    {disabled}
                    title={m["editor.course.group_remove"]()}
                    aria-label={m["editor.course.group_remove"]()}
                    onclick={() => removeGroup(group.groupIndex)}
                  >
                    <Trash2 class="size-4" aria-hidden="true" />
                  </button>
                </div>
              {/if}
            </div>
          {/if}

          <div class="flex flex-col">
            {#each group.items as item (item.key)}
              {#if item.kind === "view"}
                <CourseRowView
                  course={item.course}
                  {symbol}
                  {dataReady}
                  expanded={expandedKey === item.key}
                  onToggle={() => toggle(item.key)}
                />
              {:else}
                {const flatIndex = $derived(
                  (groupOffsets[group.groupIndex] ?? 0) + item.courseIndex
                )}
                {const dropKey = $derived(`${group.groupIndex}:${item.courseIndex}`)}
                <CourseRowEdit
                  course={item.course}
                  {entries}
                  {disabled}
                  {dataReady}
                  expanded={expandedKey === item.key}
                  canMoveUp={item.courseIndex > 0}
                  canMoveDown={item.courseIndex < group.items.length - 1}
                  dragList={dnd}
                  dragIndex={flatIndex}
                  {dropKey}
                  fileDropActive={dropTargetKey === dropKey}
                  onToggle={() => toggle(item.key)}
                  onDelete={() => removeCourse(group.groupIndex, item.courseIndex)}
                  onMoveUp={() => moveCourse(group.groupIndex, item.courseIndex, -1)}
                  onMoveDown={() => moveCourse(group.groupIndex, item.courseIndex, 1)}
                  onDropChart={(chart) => {
                    if (model === undefined) return;
                    if (model.groups[group.groupIndex]?.courses[item.courseIndex] === undefined) {
                      return;
                    }
                    const current = model;
                    act(m["editor.action.course_chart_add"](), () => {
                      addChartToCourse(current, group.groupIndex, item.courseIndex, chart);
                      onChange?.();
                    });
                  }}
                  {onNotice}
                  onedit={(mutate, label, mergeKey) => {
                    const courseName = item.course.name.trim() || m["course.unnamed"]();
                    act(
                      label ?? m["editor.action.course_edit"]({ name: courseName }),
                      () => mutate(item.course),
                      mergeKey === undefined
                        ? undefined
                        : `course:${keyFor(item.course)}:${mergeKey}`
                    );
                    onChange?.();
                  }}
                />
              {/if}
            {/each}
            {#if group.items.length === 0}
              <InlineEmpty
                text={showGroups ? m["editor.course.group_empty"]() : m["editor.course.empty"]()}
              />
            {/if}
          </div>
        </section>
      {/each}
    {/if}
  </div>
</div>
