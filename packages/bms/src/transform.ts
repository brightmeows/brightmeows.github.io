import type {
  ChartData,
  Course,
  CourseChartInfo,
  DifficultyGroup,
  ResolvedCourseGroup,
  Trophy,
} from "./format.ts";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringifyArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items: unknown[] = value;
  return items.filter((item): item is string => typeof item === "string");
}

/**
 * 按难度等级分组
 */
export function groupChartsByLevel(charts: ChartData[]): DifficultyGroup[] {
  // level 来自表内容（第三方数据），动态键容器走 null 原型：
  // 裸对象字面量的 __proto__ 键赋值会触发原型 setter（见 mirror 内核同款纪律）。
  // Object.create(null) 的标准类型签名返回 any，null 原型容器必须经断言收型
  // （普通对象字面量的整数样式键按数值序排列是下游锁定的行为，不能换 Map）。
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- 静态安全，容器为空
  const groupsMap = Object.create(null) as Record<string, DifficultyGroup>;
  for (const chart of charts) {
    const level = chart.level ?? "unknown";
    const group = (groupsMap[level] ??= { level, charts: [] });
    group.charts.push(chart);
  }
  return Object.values(groupsMap);
}

/**
 * 计算统计摘要
 */
export function computeTableStats(groups: DifficultyGroup[]): {
  totalCharts: number;
  difficulties: string[];
} {
  let totalCharts = 0;
  const seen = new Set<string>();
  for (const group of groups) {
    totalCharts += group.charts.length;
    seen.add(group.level);
  }
  return { totalCharts, difficulties: [...seen] };
}

/**
 * 将 header.json 中的 raw course 数据与 tableData 交叉关联，返回解析后的段位列表。
 *
 * - 输入为 null/undefined/[[]]（空值）→ 返回 []
 * - 扁平 Array<Course> → 包裹为单组 [[course1, course2, ...]]
 * - 嵌套 Array<Array<Course>> → 保持分组结构
 *
 * 每个 course 内的 md5/sha256 引用会尝试在 charts 中查找匹配的 title/artist/level。
 * 匹配失败时 resolved=false，保留 hash 前缀用于显示。
 */
export function resolveCourses(courseRaw: unknown, charts: ChartData[]): ResolvedCourseGroup[] {
  if (!courseRaw) return [];

  // 构建 hash→chart 索引
  const chartByHash = new Map<string, ChartData>();
  for (const chart of charts) {
    // 哈希归一小写（与编辑器 normalizeHash、hash-list 应用同一口径）：
    // 段位引用大写十六进制时原样键会解析不到条目
    if (chart.md5) chartByHash.set(chart.md5.trim().toLowerCase(), chart);
    if (chart.sha256) chartByHash.set(chart.sha256.trim().toLowerCase(), chart);
  }

  // 将单个 md5/sha256 解析为 CourseChartInfo
  function resolveHash(hash: string): CourseChartInfo {
    const chart = chartByHash.get(hash.trim().toLowerCase());
    if (chart) {
      return {
        md5: chart.md5,
        sha256: chart.sha256,
        title: chart.title,
        artist: chart.artist,
        level: chart.level,
        resolved: true,
      };
    }
    return {
      md5: hash.length === 32 ? hash : undefined,
      sha256: hash.length === 64 ? hash : undefined,
      resolved: false,
    };
  }

  // 解析单个 course 对象的谱面列表（合并 charts → md5 → sha256）
  function resolveCourse(raw: Record<string, unknown>): CourseChartInfo[] {
    const result: CourseChartInfo[] = [];

    const rawCharts = raw.charts;
    if (Array.isArray(rawCharts)) {
      for (const item of rawCharts) {
        if (isRecord(item)) {
          const obj = item;
          const md5 = typeof obj.md5 === "string" ? obj.md5 : undefined;
          const sha256 = typeof obj.sha256 === "string" ? obj.sha256 : undefined;
          if (md5 || sha256) {
            const chart = chartByHash.get((md5 ?? sha256!).trim().toLowerCase());
            if (chart) {
              result.push({
                md5: chart.md5,
                sha256: chart.sha256,
                title: chart.title,
                artist: chart.artist,
                level: chart.level,
                resolved: true,
              });
            } else {
              result.push({ md5, sha256, resolved: false });
            }
          }
        }
      }
    }

    const rawMd5 = raw.md5;
    if (Array.isArray(rawMd5)) {
      for (const hash of rawMd5) {
        if (typeof hash === "string") {
          result.push(resolveHash(hash));
        }
      }
    }

    const rawSha256 = raw.sha256;
    if (Array.isArray(rawSha256)) {
      for (const hash of rawSha256) {
        if (typeof hash === "string") {
          result.push(resolveHash(hash));
        }
      }
    }

    return result;
  }

  // 归一化: 确保 courseRaw 为 Array<Array<Course>>
  let groups: unknown[];
  if (Array.isArray(courseRaw)) {
    if (courseRaw.length === 1 && Array.isArray(courseRaw[0]) && courseRaw[0].length === 0) {
      return [];
    }
    if (courseRaw.length > 0 && Array.isArray(courseRaw[0])) {
      groups = courseRaw as unknown[];
    } else {
      groups = [courseRaw];
    }
  } else {
    return [];
  }

  const result: ResolvedCourseGroup[] = [];
  for (const rawGroup of groups) {
    if (!Array.isArray(rawGroup)) continue;
    const resolvedGroup: Course[] = [];
    for (const rawCourse of rawGroup) {
      if (!isRecord(rawCourse)) continue;
      const rc = rawCourse;
      const name = typeof rc.name === "string" ? rc.name : "";
      if (!name) continue;
      resolvedGroup.push({
        name,
        constraint: stringifyArray(rc.constraint),
        // trophy 原样透传是冻结语义（元素不校验，段位渲染处回退）
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        trophy: Array.isArray(rc.trophy) ? (rc.trophy as Trophy[]) : undefined,
        charts: resolveCourse(rc),
      });
    }
    if (resolvedGroup.length > 0) {
      result.push(resolvedGroup);
    }
  }

  return result;
}
