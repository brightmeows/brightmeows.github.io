/**
 * `/api/*` 的路由表：把路径与方法分派到 worker/handlers/ 下的处理函数。
 *
 * 只做分派：写操作的前奏由 handlers/guard.ts 的守门函数承担（tables 的三个
 * 写 handler 与 preview 直接复用，shared 域经 readSharedWrite 间接复用），
 * 配额扣减发生在各 handler 的业务检查之后；`/api/admin/*` 的站长判定在
 * admin.ts 路由层。`/api/internal/*` 不经过这里——worker/index.ts 在那之前
 * 就交给 worker/internal.ts 了。
 */

import { API_ERROR_CODES } from "@brightmeows/mirror/api";

import { handleAdmin } from "./admin.ts";
import { OAUTH_CALLBACK_PATH, type Env } from "./env.ts";
import { handleCallback, handleLogin, handleLogout, handleMe } from "./handlers/account.ts";
import { handlePreview } from "./handlers/preview.ts";
import {
  handleSharedCheckId,
  handleSharedCreate,
  handleSharedDelete,
  handleSharedRemoved,
  handleSharedRename,
  handleSharedRestore,
  handleSharedSave,
} from "./handlers/shared.ts";
import {
  handleAdd,
  handleDelete,
  handleRemoved,
  handleRestore,
  handleStatus,
} from "./handlers/tables.ts";
import { checkSameOrigin, failure } from "./http.ts";

/** 分发 `/api/*` 请求；未匹配的路径返回 404。API 只接受同源请求。 */
export async function handleApi(
  request: Request,
  env: Env,
  url: URL,
  ctx: ExecutionContext
): Promise<Response> {
  return routeApi(request, env, url, ctx);
}

/** 路由表主体：路径与方法分派。 */
async function routeApi(
  request: Request,
  env: Env,
  url: URL,
  ctx: ExecutionContext
): Promise<Response> {
  const now = new Date();
  const path = url.pathname;
  if (path === "/api/admin" || path.startsWith("/api/admin/")) {
    return handleAdmin(request, env, url);
  }
  if (path === "/api/me" && request.method === "GET") {
    return handleMe(request, env, now);
  }
  if (path === "/api/auth/login" && request.method === "GET") {
    return handleLogin(env, url);
  }
  if (path === OAUTH_CALLBACK_PATH && request.method === "GET") {
    return handleCallback(env, request, url, now);
  }
  if (path === "/api/auth/logout" && request.method === "POST") {
    if (!checkSameOrigin(request)) {
      return failure(403, "Origin check failed", { code: API_ERROR_CODES.originCheckFailed });
    }
    return handleLogout(url);
  }
  if (path === "/api/tables/preview" && request.method === "POST") {
    return handlePreview(request, env, now);
  }
  if (path === "/api/tables/add" && request.method === "POST") {
    return handleAdd(request, env, now);
  }
  if (path === "/api/tables/delete" && request.method === "POST") {
    return handleDelete(request, env, now);
  }
  if (path === "/api/tables/restore" && request.method === "POST") {
    return handleRestore(request, env, now);
  }
  if (path === "/api/tables/removed" && request.method === "GET") {
    return handleRemoved(request, env, now);
  }
  const statusMatch = /^\/api\/tables\/status\/([A-Za-z0-9-]+)$/u.exec(path);
  if (statusMatch?.[1] !== undefined && request.method === "GET") {
    return handleStatus(env, statusMatch[1]);
  }
  // 共享表：写操作五件套加 id 查询与回收站列表（见 handlers/shared.ts）
  if (path === "/api/shared/create" && request.method === "POST") {
    return handleSharedCreate(request, env, now);
  }
  if (path === "/api/shared/save" && request.method === "POST") {
    return handleSharedSave(request, env, now);
  }
  if (path === "/api/shared/rename" && request.method === "POST") {
    return handleSharedRename(request, env, now);
  }
  if (path === "/api/shared/delete" && request.method === "POST") {
    return handleSharedDelete(request, env, now);
  }
  if (path === "/api/shared/restore" && request.method === "POST") {
    return handleSharedRestore(request, env, now);
  }
  if (path === "/api/shared/check-id" && request.method === "GET") {
    return handleSharedCheckId(request, env, url, now);
  }
  if (path === "/api/shared/removed" && request.method === "GET") {
    return handleSharedRemoved(request, env, ctx, now);
  }
  return failure(404, "Unknown endpoint", { code: API_ERROR_CODES.unknownEndpoint });
}
