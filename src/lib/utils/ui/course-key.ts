import type { EditableCourse } from "@brightmeows/bms/course";

/**
 * 课程对象到稳定编号的映射（合并键与编辑行 key 共用）：模块级 WeakMap，
 * 跨卡片显隐导致的组件重挂载保持编号，避免不同课程共用合并键。
 */
const courseKeys = new WeakMap<EditableCourse, number>();
let nextCourseKey = 1;

/** 取课程对象的会话内稳定编号；首次见到时递增分配，组件重挂载后不变。 */
export function courseKeyOf(course: EditableCourse): number {
  let key = courseKeys.get(course);
  if (key === undefined) {
    key = nextCourseKey;
    nextCourseKey += 1;
    courseKeys.set(course, key);
  }
  return key;
}
