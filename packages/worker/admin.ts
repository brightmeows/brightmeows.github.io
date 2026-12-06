/**
 * `/api/admin/*` 的路由表：校验站长身份后分派到 worker/handlers/governance.ts。
 *
 * 只做访问控制与分派：登录态、ADMIN_LOGIN 身份、写操作的同源校验都在这里；
 * 治理动作本身在 handlers 里，都写审计并失效清单缓存（不再触发部署：运行时
 * 读 R2/D1，见根 AGENTS.md 的列表变动与部署决策）。
 */

import { API_ERROR_CODES } from "@brightmeows/mirror/api";

import { getSession } from "./auth.ts";
import { ADMIN_LOGIN, type Env } from "./env.ts";
import {
  handleAdminRecheck,
  handleAdminRestore,
  handleAuthorize,
  handleDisable,
  handleMeta,
  handleOverview,
  handleReplace,
} from "./handlers/governance.ts";
import { checkSameOrigin, failure } from "./http.ts";

/** 分发 `/api/admin/*`；未匹配的路径返回 404。 */
export async function handleAdmin(request: Request, env: Env, url: URL): Promise<Response> {
  const now = new Date();
  const session = await getSession(env, request, now);
  if (session === null) {
    return failure(401, "Log in with GitHub first", { code: API_ERROR_CODES.loginRequired });
  }
  if (session.login.toLowerCase() !== ADMIN_LOGIN.toLowerCase()) {
    return failure(403, "Site owner only", { code: API_ERROR_CODES.ownerOnly });
  }
  const path = url.pathname;
  if (path === "/api/admin/overview" && request.method === "GET") {
    return handleOverview(env);
  }
  if (request.method !== "POST") {
    return failure(405, "POST only", { code: API_ERROR_CODES.postOnly });
  }
  if (!checkSameOrigin(request)) {
    return failure(403, "Origin check failed", { code: API_ERROR_CODES.originCheckFailed });
  }
  if (path === "/api/admin/authorize") {
    return handleAuthorize(request, env, session, now);
  }
  if (path === "/api/admin/disable") {
    return handleDisable(request, env, session, now);
  }
  if (path === "/api/admin/replace") {
    return handleReplace(request, env, session, now);
  }
  if (path === "/api/admin/meta") {
    return handleMeta(request, env, session, now);
  }
  if (path === "/api/admin/restore") {
    return handleAdminRestore(request, env, session, now);
  }
  if (path === "/api/admin/recheck") {
    return handleAdminRecheck(request, env, session, now);
  }
  return failure(404, "Unknown admin endpoint", { code: API_ERROR_CODES.unknownAdminEndpoint });
}
