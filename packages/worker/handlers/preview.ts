/**
 * 表源预览：抓取页面、轻量提取 header 地址并回读 header 的 name/symbol。
 *
 * 提取刻意不走管线的完整回退链（含 parse5）：免费计划每请求 10ms CPU 预算下解析
 * 大 HTML 有超限风险；预览失败不影响正式抓取，工作流会用完整逻辑重试。
 *
 * 抓取目标不做管线侧的私网校验（net-guard）：Workers 运行时的 fetch 不路由到
 * 私网/链路本地地址（连接层即失败），叠加登录门槛、超时与体量上限，SSRF 面
 * 已被收窄；管线的 net-guard 防的是 GitHub Actions runner（云元数据可达），
 * 两者环境不同，不搬过来。
 */

import { API_ERROR_CODES } from "@brightmeows/mirror/api";
import type { PreviewResponse } from "@brightmeows/mirror/api";

import { PREVIEW_MAX_BYTES, PREVIEW_TIMEOUT_MS, PREVIEW_USER_AGENT, type Env } from "../env.ts";
import { isRecord } from "../guards.ts";
import { failure, json, readJsonBody } from "../http.ts";

import { authorizeWrite } from "./guard.ts";

async function fetchTextLimited(url: string): Promise<string> {
  const response = await fetch(url, {
    headers: { "user-agent": PREVIEW_USER_AGENT, accept: "*/*" },
    signal: AbortSignal.timeout(PREVIEW_TIMEOUT_MS),
    redirect: "follow",
  });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}（${url}）`);
  }
  // 声明长度先拒：超大响应在下载前就挡掉；分块响应无声明长度，读完后按
  // 实际字节数复查（与 handlers/external-data 的两段式检查同款）
  const declaredLength = Number(response.headers.get("content-length") ?? "0");
  if (declaredLength > PREVIEW_MAX_BYTES) {
    throw new Error("响应体过大，无法预览");
  }
  const buffer = await response.arrayBuffer();
  if (buffer.byteLength > PREVIEW_MAX_BYTES) {
    throw new Error("响应体过大，无法预览");
  }
  return new TextDecoder("utf-8").decode(buffer);
}

function isHeaderObject(value: unknown): boolean {
  return (
    typeof value === "object" && value !== null && !Array.isArray(value) && "data_url" in value
  );
}

function resolveUrl(candidate: string, base: string): string | null {
  try {
    return new URL(candidate, base).href;
  } catch {
    return null;
  }
}

/**
 * 轻量提取 header 地址：JSON 页面 → bmstable meta → header*.json 字样。
 *
 * 刻意不引入 parse5 的完整回退链（管线的 `extractBmstableUrlHint`）：免费计划
 * 每请求 10ms CPU 预算下解析大 HTML 有超限风险。预览失败不影响正式抓取——
 * 工作流会用完整逻辑重试。
 */
export function extractHeaderUrl(text: string, pageUrl: string): string | null {
  const trimmed = text.trimStart();
  if (trimmed.startsWith("{")) {
    try {
      if (isHeaderObject(JSON.parse(trimmed))) {
        return pageUrl;
      }
    } catch {
      // 不是 JSON：继续走 HTML 路径
    }
  }
  const meta =
    /<meta[^>]+(?:name|property)\s*=\s*["']?bmstable["']?[^>]*content\s*=\s*["']([^"']+)["']/iu.exec(
      text
    ) ??
    /<meta[^>]+content\s*=\s*["']([^"']+)["'][^>]*(?:name|property)\s*=\s*["']?bmstable["']?/iu.exec(
      text
    );
  if (meta?.[1] !== undefined) {
    return resolveUrl(meta[1], pageUrl);
  }
  const hint = /["']([^"']*header[^"']*\.json)["']/iu.exec(text);
  if (hint?.[1] !== undefined) {
    return resolveUrl(hint[1], pageUrl);
  }
  return null;
}

/** 表源预览：登录用户提交 URL，轻量三步提取 header 提示供添加表单预填。 */
export async function handlePreview(request: Request, env: Env, now: Date): Promise<Response> {
  const session = await authorizeWrite(request, env, now);
  if (session instanceof Response) return session;
  const body = await readJsonBody(request);
  const rawUrl = typeof body?.url === "string" ? body.url.trim() : "";
  let pageUrl: string;
  try {
    pageUrl = new URL(rawUrl).href;
  } catch {
    return failure(400, "Invalid URL", { code: API_ERROR_CODES.urlInvalid });
  }
  try {
    const page = await fetchTextLimited(pageUrl);
    const headerUrl = extractHeaderUrl(page, pageUrl);
    if (headerUrl === null) {
      return failure(
        422,
        "No bmstable or header JSON found on the page; you can still submit (the backend retries with full logic)",
        {
          code: API_ERROR_CODES.noBmstableHint,
        }
      );
    }
    const headerText = await fetchTextLimited(headerUrl);
    let parsed: unknown;
    try {
      parsed = JSON.parse(headerText);
    } catch {
      return failure(422, "header is not valid JSON", { code: API_ERROR_CODES.headerInvalidJson });
    }
    if (!isRecord(parsed)) {
      return failure(422, "header must be a JSON object", {
        code: API_ERROR_CODES.headerNotObject,
      });
    }
    const record = parsed;
    return json<PreviewResponse>({
      url: pageUrl,
      headerUrl,
      name: typeof record.name === "string" ? record.name : "",
      symbol: typeof record.symbol === "string" ? record.symbol : "",
    });
  } catch (error) {
    return failure(422, error instanceof Error ? error.message : "Fetch failed", {
      code: API_ERROR_CODES.previewFetchFailed,
    });
  }
}
