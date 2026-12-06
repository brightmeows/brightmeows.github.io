import type { ChartData } from "@brightmeows/bms/format";

import { externalDataProxyUrl } from "#lib/constants/external-data.js";
import { m } from "#lib/paraglide/messages.js";
import type { ProgressCallback } from "#lib/types/bms-view.js";
import { errorDetailOf } from "#lib/utils/infra/error.js";
import { fetchStream } from "#lib/utils/infra/fetch-stream.js";
import { formatBytes } from "#lib/utils/infra/format.js";
import { isRecord } from "#lib/utils/infra/object.js";
import { resolveUrl, resolveUrlAs } from "#lib/utils/infra/url.js";

/** 下载超时：header 小文件 30 秒；data 上限 10MB 级，给足 120 秒。 */
const HEADER_DOWNLOAD_TIMEOUT_MS = 30_000;
const DATA_DOWNLOAD_TIMEOUT_MS = 120_000;

/**
 * JSONP 请求
 */
export function fetchJsonp(url: string, timeoutMs = 10000): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const callbackName = "jsonp_callback_" + Math.round(100000 * Math.random());
    const script = document.createElement("script");
    const cleanup = () => {
      Reflect.deleteProperty(window, callbackName);
      if (script.parentNode) document.body.removeChild(script);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error("JSONP request timed out"));
    }, timeoutMs);
    const requestUrl = resolveUrlAs(url);
    requestUrl.searchParams.set("callback", callbackName);
    script.src = requestUrl.toString();
    Reflect.set(window, callbackName, (data: unknown) => {
      window.clearTimeout(timer);
      cleanup();
      resolve(data);
    });
    script.addEventListener("error", () => {
      window.clearTimeout(timer);
      cleanup();
      reject(new Error("JSONP request failed"));
    });
    document.body.appendChild(script);
  });
}

/**
 * 带进度跟踪的 fetch。
 * 委托 fetchStream 处理流式读取，将字节级进度转换为 ProgressCallback 格式。
 */
async function fetchWithProgress(
  url: string,
  onProgress?: ProgressCallback,
  timeoutMs = DATA_DOWNLOAD_TIMEOUT_MS
): Promise<Response> {
  const onStreamProgress = onProgress
    ? ({ loaded, total }: { loaded: number; total: number }) => {
        if (total) {
          const pct = Math.min(Math.round((loaded / total) * 100), 100);
          onProgress({
            percent: pct,
            phase: "downloading",
            message: m["progress.downloading"](),
            detail: `${formatBytes(loaded)} / ${formatBytes(total)}`,
            loaded,
            total,
          });
        } else {
          onProgress({
            percent: 50,
            phase: "downloading",
            message: m["progress.downloading"](),
            detail: m["progress.downloaded"]({ bytes: formatBytes(loaded) }),
            loaded,
            total: 0,
          });
        }
      }
    : undefined;

  const { response } = await fetchStream(url, AbortSignal.timeout(timeoutMs), onStreamProgress);

  // 无 Content-Length 时，fetchStream 完成即表示下载完毕
  if (onProgress && !response.headers.get("Content-Length")) {
    onProgress({
      percent: 100,
      phase: "downloading",
      message: m["progress.download_done"](),
      detail: "",
    });
  }

  return response;
}

/**
 * 获取 header.json
 */
export async function fetchBmsHeader(
  headerUrl: string,
  onProgress?: ProgressCallback
): Promise<Record<string, unknown>> {
  const headerUrlBase = resolveUrl(headerUrl);

  onProgress?.({
    percent: 0,
    phase: "connecting",
    message: m["bmsdata.status.requesting_header"](),
  });

  let headerResponse: Response;
  try {
    headerResponse = await fetchWithProgress(headerUrlBase, onProgress, HEADER_DOWNLOAD_TIMEOUT_MS);
  } catch (err) {
    throw new Error(
      m["bmsdata.header.load_failed"]({
        error: errorDetailOf(err),
      }),
      { cause: err }
    );
  }

  // percent=100 确保经上级 *0.35 映射后不低于下载阶段已达的 35%
  onProgress?.({ percent: 100, phase: "parsing", message: m["bmsdata.parsing.header"]() });
  let data: unknown;
  try {
    data = await headerResponse.json();
  } catch (err) {
    throw new Error(
      m["bmsdata.header.format_invalid"]({
        error: errorDetailOf(err),
      }),
      { cause: err }
    );
  }

  // 运行时校验：确保 header.json 是对象而非数组或其他类型
  if (!isRecord(data)) {
    throw new Error(
      m["bmsdata.header.invalid_type"]({
        actual: Array.isArray(data) ? m["bmsdata.header.actual_array"]() : String(typeof data),
      })
    );
  }

  onProgress?.({ percent: 100, phase: "done", message: m["bmsdata.header.done"]() });
  return data;
}

export interface FetchTableDataResult {
  data: ChartData[];
  fetchUrl: string;
}

/**
 * 获取谱面数据（自动判断 JSONP）
 */
export async function fetchBmsTableData(
  dataUrl: string,
  baseUrl: string,
  onProgress?: ProgressCallback
): Promise<FetchTableDataResult> {
  const resolvedDataUrl = new URL(dataUrl, baseUrl);
  const finalDataUrl = resolvedDataUrl.toString();
  const isJsonp =
    resolvedDataUrl.hostname === "script.google.com" &&
    resolvedDataUrl.pathname.startsWith("/macros/");

  let tableDataRaw: unknown;
  if (isJsonp) {
    onProgress?.({ percent: 0, phase: "connecting", message: m["bmsdata.jsonp.waiting"]() });
    try {
      tableDataRaw = await fetchJsonp(finalDataUrl);
    } catch (err) {
      throw new Error(m["bmsdata.jsonp.failed"]({ error: errorDetailOf(err) }), { cause: err });
    }
    onProgress?.({ percent: 85, phase: "parsing", message: m["bmsdata.jsonp.received"]() });
  } else {
    onProgress?.({ percent: 5, phase: "connecting", message: m["bmsdata.status.connecting"]() });
    // 白名单内的外部源改走同站代理：上游没有 CORS 头时直连会被浏览器拦截。
    // 代理只为缓存与转发服务，展示用的 fetchUrl 仍保留原始地址。
    const proxyUrl = externalDataProxyUrl(finalDataUrl);
    const requestUrl = proxyUrl ?? finalDataUrl;
    try {
      const { response: dataResponse } = await fetchStream(
        requestUrl,
        AbortSignal.timeout(DATA_DOWNLOAD_TIMEOUT_MS),
        onProgress
          ? ({ loaded, total }) => {
              const pct = total ? Math.min(Math.round((loaded / total) * 100), 100) : 50;
              onProgress({
                percent: 5 + Math.round(pct * 0.8),
                phase: "downloading",
                message: m["progress.downloading"](),
                detail:
                  total > 0
                    ? `${formatBytes(loaded)} / ${formatBytes(total)}`
                    : m["progress.downloaded"]({ bytes: formatBytes(loaded) }),
                loaded,
                total,
              });
            }
          : undefined
      );
      onProgress?.({ percent: 88, phase: "parsing", message: m["bmsdata.parsing.charts"]() });
      try {
        tableDataRaw = await dataResponse.json();
      } catch (err) {
        throw new Error(
          m["bmsdata.chart.format_invalid"]({
            error: errorDetailOf(err),
          }),
          { cause: err }
        );
      }
    } catch (err) {
      throw new Error(m["bmsdata.chart.load_failed"]({ error: errorDetailOf(err) }), {
        cause: err,
      });
    }
  }

  if (!Array.isArray(tableDataRaw)) {
    let apiError: string = m["bmsdata.chart.invalid"]();
    if (typeof tableDataRaw === "object" && tableDataRaw !== null && "error" in tableDataRaw) {
      const err = (tableDataRaw as Record<string, unknown>).error;
      if (err !== undefined) {
        apiError = typeof err === "string" ? err : JSON.stringify(err);
      } else {
        apiError = m["common.unknown_error"]();
      }
    }
    throw new Error(m["bmsdata.chart.parse_failed"]({ error: apiError }));
  }

  onProgress?.({ percent: 100, phase: "done", message: m["bmsdata.chart.done"]() });
  // ChartData 全字段可选，元素级 schema 无信息增益；下游模型层按字段兜底
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion
  return { data: tableDataRaw as ChartData[], fetchUrl: finalDataUrl };
}
