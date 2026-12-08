/**
 * SvelteKit 客户端导航的数据请求识别。
 *
 * 路由链上带 server load 的页面，客户端导航与悬停预取会请求同路径的
 * `__data.json`（各语言树的预渲染产物）。这是框架内部请求形态，不是镜像
 * 表名也不是共享表 id，必须绕过镜像/共享域判定（含 D1 初始化与
 * canonical-slash 补斜杠）直接交静态树按语言分发：否则补斜杠规则会把
 * 它当漏斜杠的表名 301 到不存在的表页，站内导航进镜像列表页即此因。
 */

/** 路径是否为 SvelteKit 数据请求（形如 `<路由>/__data.json`）。 */
export function isSvelteKitDataPath(path: string): boolean {
  return path.endsWith("/__data.json");
}
