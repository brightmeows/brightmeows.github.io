import type { SharedNewTableSeed } from "@brightmeows/bms/shared";

/** 表来源类型：自托管、镜像或共享。 */
export type TableKind = "self" | "mirror" | "shared";

/**
 * 路由侧的会话观察输入：路由已知的事实。编辑意图来自地址查询串，由页面组件
 * 读取；共享写资格由共享表路由经 sharedEditCanWrite 算好传入。
 */
export interface TableSessionRouteInput {
  kind: TableKind;
  /** 共享表路由提供：作者或新表的写资格（sharedEditCanWrite）；其余路由不传。 */
  canWrite?: boolean | undefined;
  /** 共享表路由提供：新表（首次保存才创建）。 */
  isNew?: boolean | undefined;
  /** 共享表路由提供：新表种子（无草稿认领时使用；可携带导入的整包内容）。 */
  seed?: SharedNewTableSeed | undefined;
}

/** 页面侧的完整会话输入：路由观察值加地址意图加写资格观察。 */
export interface TableSessionInput {
  kind: TableKind;
  /** 地址带 ?edit=1（浅层路由的编辑意图）。 */
  editIntent: boolean;
  /**
   * 写资格观察值：与显示模式无关的权限观察（shared 为路由传来的
   * sharedEditCanWrite 结果，self/mirror 恒 false）。查看态保留作者资格：
   * 编辑后切回预览时保存按钮与 Ctrl+S 门依赖它，资格不因会话切换清除。
   */
  canWrite: boolean;
  isNew: boolean;
  seed?: SharedNewTableSeed | undefined;
}

/**
 * 难度表页会话：装配点一次裁决的判别联合，替代 kind/mode/canWrite/createMode/
 * 旗子袋（非法组合在装配处即类型错误）。edit 变体以写资格为前置
 * （mirror 恒不可编辑、self 是 admin、shared 是作者或新表）：无资格的编辑
 * 意图归查看态，?edit=1 深链与 Ctrl+E 不再进本地编辑 UI（2026-12-14 授权
 * 修复的原怪行为）。
 */
export type TableSession =
  | { session: "view"; kind: TableKind; canWrite: boolean }
  | { session: "edit"; kind: TableKind; canWrite: boolean }
  | { session: "create"; kind: "shared"; canWrite: boolean; seed?: SharedNewTableSeed | undefined };

/**
 * 会话裁决：共享新表优先，编辑意图再次，其余归查看态。
 */
export function resolveTableSession(input: TableSessionInput): TableSession {
  if (input.kind === "shared" && input.isNew) {
    return { session: "create", kind: "shared", canWrite: input.canWrite, seed: input.seed };
  }
  if (input.editIntent && input.canWrite) {
    return { session: "edit", kind: input.kind, canWrite: input.canWrite };
  }
  return { session: "view", kind: input.kind, canWrite: input.canWrite };
}
