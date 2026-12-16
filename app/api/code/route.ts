import { NextResponse, type NextRequest } from "next/server";
import { parseCodeInput } from "@/lib/input";
import { analyzeMail, detectMailError, parseMailPayload } from "@/lib/mail";
import type { MailProvider } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// yich6 接口偶尔很慢或返回 502，需要留出自动重试的时间
export const maxDuration = 60;

const DEFAULT_BASE_URL = "https://muse.tggoumai.com/code-relay/controller.php";
const DEFAULT_DOMAIN = "yich8.com";
const MAX_BODY_BYTES = 8 * 1024 * 1024;

function buildYich8Url(email: string): URL {
  const url = new URL(process.env.MAIL_API_BASE?.trim() || DEFAULT_BASE_URL);

  url.searchParams.set("imap_key", process.env.MAIL_IMAP_KEY?.trim() || "imap_hehe6688hdhd985");
  url.searchParams.set("fun", "imap_read");
  url.searchParams.set("imap_ip", process.env.MAIL_IMAP_IP?.trim() || "127.0.0.1");
  url.searchParams.set("port", process.env.MAIL_PORT?.trim() || "143");
  url.searchParams.set("delete", process.env.MAIL_DELETE?.trim() || "0");
  url.searchParams.set("username", email);
  url.searchParams.set("password", process.env.MAIL_PASSWORD || "Aa123456");

  return url;
}

/** 接口可能返回 UTF-8，也可能返回 GBK；用替换字符做一次启发式兜底。 */
function decodeBody(buffer: ArrayBuffer, contentType: string | null): string {
  const bytes = new Uint8Array(buffer);
  let offset = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) offset = 3;

  const utf8 = new TextDecoder("utf-8").decode(bytes.subarray(offset));
  if (!utf8.includes("\uFFFD")) return utf8;

  const charset = /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1]?.toLowerCase();
  const candidates: string[] = [];
  if (charset && !/^utf-?8$/i.test(charset)) candidates.push(charset);
  candidates.push("gbk", "gb18030");

  for (const candidate of candidates) {
    try {
      const decoded = new TextDecoder(candidate).decode(bytes.subarray(offset));
      if (!decoded.includes("\uFFFD")) return decoded;
    } catch {
      // 运行环境不支持该编码时继续尝试下一种
    }
  }

  return utf8;
}

type UpstreamResult =
  | { ok: true; text: string; attempts: number }
  | { ok: false; status: number; error: string; attempts: number };

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * 读取上游邮箱接口。yich6 接口经常超时或 502（只读请求，可安全重试），
 * 因此失败时自动重试；yich8 同样重试一次。任何情况下都不记录上游链接，
 * 避免 yich6 的 key 进入日志。
 */
async function fetchUpstream(
  url: URL,
  provider: MailProvider,
  clientIp?: string
): Promise<UpstreamResult> {
  const maxAttempts = provider === "yich6" ? 3 : 2;
  const timeoutMs = provider === "yich6" ? 17_000 : 20_000;
  const label = `${provider} 邮箱接口`;

  let lastStatus = 502;
  let lastError = `${label}连接失败，请稍后重试`;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (attempt > 1) await sleep(attempt === 2 ? 1_000 : 2_000);

    try {
      const upstream = await fetch(url, {
        cache: "no-store",
        redirect: "follow",
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          accept: "application/json, text/plain, text/html;q=0.9, */*;q=0.8",
          "user-agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36",
          // yich8 经 museAuto 中转：转发真实用户 IP 供中转做每日限额，
          // 密钥只从环境变量读取，不写死在代码里
          ...(provider === "yich8" && clientIp ? { "x-client-ip": clientIp } : {}),
          ...(provider === "yich8" && process.env.RELAY_SECRET
            ? { "x-relay-secret": process.env.RELAY_SECRET }
            : {}),
        },
      });

      const buffer = await upstream.arrayBuffer();
      if (buffer.byteLength > MAX_BODY_BYTES) {
        return { ok: false, status: 502, error: "邮件内容过大，暂时无法解析", attempts: attempt };
      }

      const text = decodeBody(buffer, upstream.headers.get("content-type"));

      if (upstream.ok) {
        const upstreamError = detectMailError(text);
        if (!upstreamError) {
          return { ok: true, text, attempts: attempt };
        }
        // key 无效、邮箱不存在这类错误重试也没用，直接返回
        if (/api 链接无效|key 不对/.test(upstreamError)) {
          return { ok: false, status: 400, error: upstreamError, attempts: attempt };
        }
        if (upstreamError.startsWith("未找到该邮箱")) {
          return { ok: false, status: 502, error: upstreamError, attempts: attempt };
        }
        lastStatus = 502;
        lastError = upstreamError;
        continue;
      }

      // yich7 没邮件时返回 404，按「还未来码」处理，不是接口故障
      if (provider === "yich7" && upstream.status === 404) {
        return { ok: true, text: "", attempts: attempt };
      }

      // 中转限额（429）：错误信息直接透传给页面，不重试
      if (upstream.status === 429) {
        let message = "请求太频繁，请稍后再试";
        try {
          const parsed = JSON.parse(text) as { error?: unknown };
          if (typeof parsed.error === "string" && parsed.error) message = parsed.error;
        } catch {
          // 非 JSON 时用默认提示
        }
        return { ok: false, status: 429, error: message, attempts: attempt };
      }

      // 上游非 200：先看它有没有给出可读的错误信息（如 yich6 的 JSON 报错）
      const upstreamError = detectMailError(text);
      if (upstreamError && /api 链接无效|key 不对/.test(upstreamError)) {
        return { ok: false, status: 400, error: upstreamError, attempts: attempt };
      }
      if (upstream.status === 401 || upstream.status === 403) {
        return {
          ok: false,
          status: 400,
          error:
            provider === "yich8"
              ? "邮箱服务拒绝访问，请确认邮箱和 api 链接正确后重试"
              : `${provider} api 链接无效或凭证不对，请确认粘贴的是完整的邮箱----api 整行`,
          attempts: attempt,
        };
      }

      lastStatus = upstream.status >= 500 ? 502 : upstream.status;
      lastError = `${label}返回异常（${upstream.status}）`;
      // 4xx（除上面已处理的）重试无意义
      if (upstream.status < 500) break;
    } catch (error) {
      const timedOut =
        error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      lastStatus = timedOut ? 504 : 502;
      lastError = timedOut ? `读取${label}超时` : `${label}连接失败`;
    }
  }

  return {
    ok: false,
    status: lastStatus,
    error: `${lastError}，已自动重试 ${maxAttempts} 次仍失败，请稍后再试（不是邮箱里没有邮件）`,
    attempts: maxAttempts,
  };
}

function clientIpFrom(request: NextRequest): string | undefined {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || undefined;
}

async function handleCodeRequest(rawInput: string, clientIp?: string): Promise<NextResponse> {
  const parsed = parseCodeInput(
    rawInput,
    process.env.MAIL_DOMAIN?.trim() || DEFAULT_DOMAIN
  );
  if (!parsed.ok) {
    return NextResponse.json({ ok: false, error: parsed.error }, { status: 400 });
  }

  const upstreamUrl = parsed.upstreamUrl ?? buildYich8Url(parsed.account);
  const result = await fetchUpstream(upstreamUrl, parsed.provider, clientIp);

  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error },
      { status: result.status, headers: { "cache-control": "no-store, max-age=0" } }
    );
  }

  const analysis = analyzeMail(parseMailPayload(result.text));

  return NextResponse.json(
    {
      ok: true,
      account: parsed.account,
      provider: parsed.provider,
      ...(parsed.warning ? { warning: parsed.warning } : {}),
      ...analysis,
      fetchedAt: new Date().toISOString(),
    },
    { headers: { "cache-control": "no-store, max-age=0" } }
  );
}

/** 兼容旧的 GET 调用（yich8）；页面本身改走 POST，yich6 的 key 不进网址 */
export async function GET(request: NextRequest) {
  const input =
    request.nextUrl.searchParams.get("input") ??
    request.nextUrl.searchParams.get("email") ??
    "";
  return handleCodeRequest(input, clientIpFrom(request));
}

export async function POST(request: NextRequest) {
  let input = "";

  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.includes("application/json")) {
      const body = (await request.json()) as { input?: unknown; email?: unknown };
      input =
        typeof body.input === "string"
          ? body.input
          : typeof body.email === "string"
            ? body.email
            : "";
    } else {
      input = await request.text();
    }
  } catch {
    input = "";
  }

  return handleCodeRequest(input, clientIpFrom(request));
}
