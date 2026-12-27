/**
 * 站点 Worker：镜像表的动态路由与写接口入口。
 *
 * 静态资源由 Workers 静态资源托管，本脚本只在 `assets.run_worker_first` 命中的
 * `/bms/table/mirror/*` 与 `/api/*` 上先执行，其余请求原样回落 `env.ASSETS`。
 *
 * 三类动态响应：
 * 1. `/bms/table/mirror/<dir_name>/`：一张表一个 URL。取站点 SPA 外壳（构建产物
 *    404.html）并把该表的 bmstable meta 注入 `<head>`。beatoraja / BeMusicSeeker
 *    不执行 JS，直接读 meta 取 header.json；浏览器则由同一页的 SvelteKit 客户端
 *    路由渲染查看器（src/routes/bms/table/mirror/[name]/）。
 * 2. `/bms/table/mirror/tables.json` 与 `/bms/table/mirror/tables_ori.json`：
 *    由 R2 清单叠加用户层后生成站点清单，url 字段指向请求 origin（新旧域名都
 *    自洽），受保护条目携带 `protected` 标记；原链接清单同形，仅把 url 换回
 *    原始来源链接（`url_from`）。
 * 3. `/api/*`：登录、预览、添加、删除、恢复与状态轮询（见 worker/api.ts）；
 *    `/api/internal/*` 是给 GitHub Actions 的内部端点（见 worker/internal.ts）。
 *
 * 清单读取与合成在 worker/manifest.ts；用户层存在 D1（worker/store/user-layer.ts），
 * 同 isolate 内 60 秒内存缓存（写接口完成后主动失效）；用户层不可用时退化为
 * 纯管线清单。
 *
 * 校验策略：清单不可用返回 503，表不存在回落到站点的 404 页；清单读取失败时
 * 先用独立命名空间（与 fetch 缓存隔离）里的最近快照兜底，没有快照才 503。
 */

import {
  injectBmstableMeta,
  injectMirrorTableMeta,
  mirrorTablePageMetaOf,
  serializeSiteTableList,
  type TransformedTableItem,
  transformOriginalTableList,
  transformTableList,
} from "@brightmeows/mirror/manifest";
import { serializeSharedTableList, transformSharedTableList } from "@brightmeows/mirror/shared";
import type { MirrorTableItem } from "@brightmeows/mirror/types";
import { r2SharedHeaderUrl, r2TableHeaderUrl, sharedTablePath } from "@brightmeows/mirror/urls";

import { handleApi } from "./api.ts";
import { backupUserLayer } from "./backup.ts";
import { canonicalSlashRedirect } from "./canonical-slash.ts";
import type { Env } from "./env.ts";
import { handleExternalData } from "./handlers/external-data.ts";
import {
  cleanInternalPath,
  detectLocale,
  localizedAssetPath,
  pageText,
  shellPath,
  type Locale,
} from "./i18n.ts";
import { handleInternal } from "./internal.ts";
import { legacySelfTableRedirect } from "./legacy-self-tables.ts";
import { MANIFEST_MAX_AGE, loadMergedManifest } from "./manifest.ts";
import { ensureSchemaOnce } from "./schema.ts";
import { getSharedAlias, getSharedRow, listSharedRows, sharedRowToItem } from "./store/shared.ts";
import { isSvelteKitDataPath } from "./sveltekit-data.ts";

const MIRROR_ROOT = "/bms/table/mirror/";
const SHARED_ROOT = "/bms/table/shared/";

function textResponse(body: string, status: number, extra: Record<string, string> = {}): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8", ...extra },
  });
}

/** 解码路径；编码非法时返回 null。 */
function decodePath(pathname: string): string | null {
  try {
    return decodeURIComponent(pathname);
  } catch {
    return null;
  }
}

/**
 * 单表页：校验表存在后，把该表的 bmstable meta 注入站点 SPA 外壳。
 * 查看与编辑是同一条 URL（编辑态是客户端的 ?edit=1），因此只有一种外壳。
 */
async function handleTablePage(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
  url: URL,
  tableId: string,
  locale: Locale
): Promise<Response> {
  const manifest = await loadMergedManifest(env, ctx);
  if (manifest === null) {
    return textResponse(pageText(locale, "manifest_unavailable"), 503, {
      "cache-control": "no-store",
      "retry-after": String(MANIFEST_MAX_AGE),
    });
  }
  const item = manifest.find((entry) => entry.dir_name === tableId);
  if (item === undefined) {
    // 非英语树手动回对应语言的 404 页（not_found_handling 会回落到根树的英文 404）；
    // 英文直接交静态资源处理，客户端路由渲染错误页
    if (locale !== "en") return localizedNotFound(env, url, locale);
    return env.ASSETS.fetch(request);
  }

  const shellRes = await env.ASSETS.fetch(new URL(shellPath(locale), url.origin));
  const shell = await shellRes.text();
  // 与构建期脚本共用同一段注入逻辑，保证两种输出逐字节等价
  let page = injectBmstableMeta(shell, r2TableHeaderUrl(env.R2_BASE, tableId));
  const meta = mirrorTablePageMetaOf(item);
  if (meta.health !== undefined || meta.url_from !== undefined) {
    page = injectMirrorTableMeta(page, meta);
  }

  return new Response(page, {
    status: 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": `public, max-age=${MANIFEST_MAX_AGE}`,
      // 页面语言随 cookie/Accept-Language 变化：标记共享缓存的维度
      vary: "Cookie, Accept-Language",
    },
  });
}

/** 非英语树的 404 页（状态码 404，内容为该语言外壳）。 */
async function localizedNotFound(env: Env, url: URL, locale: Locale): Promise<Response> {
  const res = await env.ASSETS.fetch(new URL(shellPath(locale), url.origin));
  const body = await res.text();
  return new Response(body, {
    status: 404,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "public, max-age=0, must-revalidate",
      vary: "Cookie, Accept-Language",
    },
  });
}

/**
 * 静态树分发：共享资源（/_app、/assets，构建期已合并双语产物）按原样取，
 * 其余路径按语言映射到对应树；重定向 Location 若携带内部前缀则改写回干净路径。
 */
async function serveLocalizedAsset(
  request: Request,
  env: Env,
  url: URL,
  locale: Locale
): Promise<Response> {
  const assetPath = localizedAssetPath(url.pathname, locale);
  if (assetPath === url.pathname) {
    return env.ASSETS.fetch(request);
  }
  const localized = await env.ASSETS.fetch(new URL(assetPath, url.origin));
  const location = localized.headers.get("location");
  if (location !== null) {
    // 静态资源层的尾斜杠等重定向会带上内部前缀，改写回干净路径
    const target = new URL(location, url.origin);
    const cleaned = cleanInternalPath(target.pathname);
    if (cleaned !== null) {
      target.pathname = cleaned;
      const headers = new Headers(localized.headers);
      headers.set("location", target.toString());
      return new Response(localized.body, { status: localized.status, headers });
    }
  }
  if (localized.status === 404) {
    // 树内缺失：回对应语言的 404 页而不是根树的英文 404
    //（本分支只在 assetPath 加了内部前缀时到达，locale 必为 zh-cn / ja）
    return localizedNotFound(env, url, locale);
  }
  return localized;
}

/**
 * 清单路由：从 R2 清单叠加用户层后生成站点清单。两份清单只差最后一步变换
 * （`transform`）：站点清单的 url 指向镜像页，原链接清单换回原始来源。
 */
async function handleTablesJson(
  env: Env,
  ctx: ExecutionContext,
  url: URL,
  locale: Locale,
  transform: (list: MirrorTableItem[], origin: string) => TransformedTableItem[]
): Promise<Response> {
  const manifest = await loadMergedManifest(env, ctx);
  if (manifest === null) {
    return textResponse(pageText(locale, "manifest_unavailable"), 503, {
      "cache-control": "no-store",
      "retry-after": String(MANIFEST_MAX_AGE),
    });
  }
  let body: string;
  try {
    body = serializeSiteTableList(transform(manifest, url.origin));
  } catch (error) {
    return textResponse(
      pageText(locale, "manifest_incomplete", {
        error: error instanceof Error ? error.message : String(error),
      }),
      500,
      { "cache-control": "no-store" }
    );
  }
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": `public, max-age=${MANIFEST_MAX_AGE}`,
    },
  });
}

/** 共享表清单：纯 D1 元数据合成（不读 R2），缓存口径与镜像清单一致。 */
async function handleSharedTablesJson(env: Env, url: URL, locale: Locale): Promise<Response> {
  try {
    const rows = await listSharedRows(env);
    const body = serializeSharedTableList(
      transformSharedTableList(rows.map(sharedRowToItem), url.origin)
    );
    return new Response(body, {
      status: 200,
      headers: {
        "content-type": "application/json; charset=utf-8",
        "cache-control": `public, max-age=${MANIFEST_MAX_AGE}`,
      },
    });
  } catch (error) {
    console.error("共享表清单读取失败", error);
    return textResponse(pageText(locale, "user_layer_unavailable"), 503, {
      "cache-control": "no-store",
      "retry-after": String(MANIFEST_MAX_AGE),
    });
  }
}

/** 取 SPA 外壳（对应语言树的 404.html）。 */
async function loadShell(env: Env, url: URL, locale: Locale): Promise<string> {
  const shellRes = await env.ASSETS.fetch(new URL(shellPath(locale), url.origin));
  return shellRes.text();
}

/**
 * 共享表单表页：现役表注入 bmstable meta（指向 R2 的 header.json）；
 * 已改 id 的旧地址走别名 301（别名指向最新 id，单跳）；两者皆无回落 404。
 * 查看与编辑是同一条 URL（编辑态是客户端的 ?edit=1），因此只有一种外壳。
 */
async function handleSharedPage(
  request: Request,
  env: Env,
  url: URL,
  id: string,
  locale: Locale
): Promise<Response> {
  try {
    const row = await getSharedRow(env, id);
    if (row === null) {
      const alias = await getSharedAlias(env, id);
      if (alias !== null) {
        const target = new URL(`${sharedTablePath(alias)}${url.search}`, url.origin);
        return new Response(null, {
          status: 301,
          headers: { location: target.toString(), "cache-control": `max-age=${MANIFEST_MAX_AGE}` },
        });
      }
      // 非英语树手动回对应语言的 404 页；英文交静态资源，由客户端路由渲染错误页
      if (locale !== "en") return localizedNotFound(env, url, locale);
      return env.ASSETS.fetch(request);
    }
    const shell = await loadShell(env, url, locale);
    const page = injectBmstableMeta(shell, r2SharedHeaderUrl(env.R2_BASE, id));
    return new Response(page, {
      status: 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": `public, max-age=${MANIFEST_MAX_AGE}`,
        // 页面语言随 cookie/Accept-Language 变化：标记共享缓存的维度
        vary: "Cookie, Accept-Language",
      },
    });
  } catch (error) {
    console.error("共享表页面生成失败", error);
    return textResponse(pageText(locale, "user_layer_unavailable"), 503, {
      "cache-control": "no-store",
      "retry-after": String(MANIFEST_MAX_AGE),
    });
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    // 语言判定一次贯穿：页面级文案、SPA 外壳与静态树映射共用（见 worker/i18n.ts）
    const locale = detectLocale(request);

    const path = decodePath(url.pathname);
    if (path === null) {
      return textResponse(pageText(locale, "url_invalid"), 400);
    }

    // 直接访问内部前缀：301 回干净 URL（内部前缀永不进入用户可见地址；
    // 正常构建不产出带前缀的引用，命中即历史链接或误入）
    const cleanPath = cleanInternalPath(path);
    if (cleanPath !== null) {
      return Response.redirect(new URL(`${cleanPath}${url.search}`, url.origin).toString(), 301);
    }

    // SvelteKit 数据请求交静态树按语言分发：框架内部形态，不进镜像/共享
    // 域判定（含 D1 初始化），依据见 sveltekit-data.ts 头注
    if (isSvelteKitDataPath(path)) {
      return serveLocalizedAsset(request, env, url, locale);
    }

    // 外部表数据代理：白名单转发，不经过用户层与静态树
    if (path === "/api/table-data" && request.method === "GET") {
      return handleExternalData(ctx, url);
    }

    // 用户层在 D1（见 worker/store/user-layer.ts）：首个请求初始化 schema（isolate 内只执行一次）。
    // 读取路径容忍失败并按纯管线清单降级；写接口依赖 D1，初始化失败即报错。
    if (
      path.startsWith(MIRROR_ROOT) ||
      path.startsWith(SHARED_ROOT) ||
      path === "/api" ||
      path.startsWith("/api/")
    ) {
      try {
        await ensureSchemaOnce(env.MIRROR_DB);
      } catch (error) {
        console.warn("用户层初始化失败", error);
        if (path === "/api" || path.startsWith("/api/")) {
          return textResponse(pageText(locale, "user_layer_unavailable"), 503, {
            "cache-control": "no-store",
            "retry-after": String(MANIFEST_MAX_AGE),
          });
        }
      }
    }

    // 内部接口：仅 GitHub Actions 的管线与抓取工作流调用，共享 token 鉴权
    if (path === "/api/internal" || path.startsWith("/api/internal/")) {
      return handleInternal(request, env, url);
    }

    // 写接口与登录回调：方法校验与鉴权都在 api.ts 内部完成
    if (path === "/api" || path.startsWith("/api/")) {
      return handleApi(request, env, url, ctx);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return textResponse(pageText(locale, "method_not_allowed"), 405, { allow: "GET, HEAD" });
    }

    if (path === `${MIRROR_ROOT}tables.json`) {
      return handleTablesJson(env, ctx, url, locale, transformTableList);
    }
    if (path === `${MIRROR_ROOT}tables_ori.json`) {
      return handleTablesJson(env, ctx, url, locale, transformOriginalTableList);
    }

    const withSlash = /^\/bms\/table\/mirror\/(.+)\/$/.exec(path);
    if (withSlash?.[1]) {
      // 旧 /edit/ 地址会作为不存在的表名落到 404（清单里不存在该目录）
      return handleTablePage(request, env, ctx, url, withSlash[1], locale);
    }

    // 与站点全局 trailingSlash="always" 对齐：无尾斜杠的表名补成带尾斜杠
    // （必须在带斜杠分支之后调用，见 canonical-slash.ts）
    const mirrorSlash = canonicalSlashRedirect(MIRROR_ROOT, path, url.origin, url.search);
    if (mirrorSlash !== null) return mirrorSlash;

    // 共享表：清单、查看页（含别名 301）与尾斜杠重定向；
    // `new/` 是构建期预渲染页，直接交静态资源（不走外壳注入）
    if (path === `${SHARED_ROOT}tables.json`) {
      return handleSharedTablesJson(env, url, locale);
    }
    const sharedView = /^\/bms\/table\/shared\/([^/]+)\/$/.exec(path);
    if (sharedView?.[1] !== undefined && sharedView[1] !== "new") {
      // `new/` 是预渲染页，不在此分支：让它落入下方的静态树分发（带语言映射）
      return handleSharedPage(request, env, url, sharedView[1], locale);
    }
    // 与 mirror 前缀同构的尾斜杠归一：共享表页不预渲染，静态层的
    // auto-trailing-slash 兜不到，无尾斜杠的外传链接此前直接 404；
    // `new` 补斜杠后落静态层预渲染页，与原先的静态层 308 行为等价
    const sharedSlash = canonicalSlashRedirect(SHARED_ROOT, path, url.origin, url.search);
    if (sharedSlash !== null) return sharedSlash;
    // 自托管个人表迁入共享表的遗留地址 301（见 legacy-self-tables.ts）；
    // 旧 JSON 子路径不命中，落静态层 404
    const legacy = legacySelfTableRedirect(path, url.origin, url.search);
    if (legacy !== null) return legacy;

    return serveLocalizedAsset(request, env, url, locale);
  },

  /** 定时任务：每天导出一次用户层快照（见 worker/backup.ts）。 */
  scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext): void {
    ctx.waitUntil(
      backupUserLayer(env, new Date(controller.scheduledTime)).then(
        ({ key, pruned }) => {
          const prunedNote = pruned.length === 0 ? "" : `，清理 ${pruned.length} 份旧快照`;
          console.log(`用户层备份完成：${key}${prunedNote}`);
        },
        (error: unknown) => {
          console.error("用户层备份失败", error);
        }
      )
    );
  },
} satisfies ExportedHandler<Env>;
