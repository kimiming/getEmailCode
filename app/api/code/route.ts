import { NextResponse, type NextRequest } from "next/server";
import { analyzeMail, detectMailError, parseMailPayload } from "@/lib/mail";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

const DEFAULT_BASE_URL = "http://mail.yich8.com/api/controller.php";
const DEFAULT_DOMAIN = "yich8.com";

function normalizeEmail(input: string): string | null {
  let value = input.trim();
  if (!value || value.length > 254 || /\s/.test(value)) return null;

  if (!value.includes("@")) {
    value = `${value}@${process.env.MAIL_DOMAIN?.trim() || DEFAULT_DOMAIN}`;
  }

  if (!/^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value)) {
    return null;
  }

  return value;
}

function buildMailUrl(email: string): URL {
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

export async function GET(request: NextRequest) {
  const email = normalizeEmail(request.nextUrl.searchParams.get("email") ?? "");
  if (!email) {
    return NextResponse.json({ ok: false, error: "请输入有效的邮箱地址" }, { status: 400 });
  }

  let upstream: Response;
  try {
    upstream = await fetch(buildMailUrl(email), {
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(20_000),
      headers: {
        accept: "text/plain, application/json, text/html;q=0.9, */*;q=0.8",
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0 Safari/537.36",
      },
    });
  } catch (error) {
    const timedOut =
      error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    return NextResponse.json(
      { ok: false, error: timedOut ? "读取邮箱超时，请稍后重试" : "邮箱服务连接失败，请稍后重试" },
      { status: timedOut ? 504 : 502 }
    );
  }

  if (!upstream.ok) {
    return NextResponse.json(
      { ok: false, error: `邮箱服务返回异常（${upstream.status}），请稍后重试` },
      { status: 502 }
    );
  }

  const buffer = await upstream.arrayBuffer();
  if (buffer.byteLength > 8 * 1024 * 1024) {
    return NextResponse.json({ ok: false, error: "邮件内容过大，暂时无法解析" }, { status: 502 });
  }

  const text = decodeBody(buffer, upstream.headers.get("content-type"));
  const upstreamError = detectMailError(text);
  if (upstreamError) {
    return NextResponse.json({ ok: false, error: upstreamError }, { status: 502 });
  }

  const analysis = analyzeMail(parseMailPayload(text));

  return NextResponse.json(
    {
      ok: true,
      account: email,
      ...analysis,
      fetchedAt: new Date().toISOString(),
    },
    { headers: { "cache-control": "no-store, max-age=0" } }
  );
}
