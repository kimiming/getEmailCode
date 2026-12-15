import type { MailProvider } from "./types";

/**
 * 输入解析：同一个输入框兼容两种邮箱。
 *
 * - yich8：密码固定，只填完整邮箱或前缀即可（自动补 @yich8.com）。
 *   也兼容粘贴整行 `邮箱----密码`，密码部分忽略，仍用服务端固定密码。
 * - yich6：每个邮箱有独立 key，必须粘贴整行 `邮箱----api链接`，
 *   例如 `abc@yich6.com----https://yich6.com/api/mail?domain=yich6.com&mail=abc%40yich6.com&top=1&full=1&key=xxxx`。
 *   也兼容 `邮箱----key`（服务端自动拼 api 链接）和只粘贴 api 链接本身。
 *
 * 安全：yich6 的 api 链接不原样请求。只提取 mail / key 两个参数，
 * 校验域名和路径后由服务端重拼链接，避免把任意网址当作服务端请求目标（SSRF）。
 */

export type ParsedInput =
  | {
      ok: true;
      provider: MailProvider;
      /** 实际读取的邮箱 */
      account: string;
      /** yich6 时为服务端重拼好的上游链接；yich8 时为 null（由接口层按环境变量拼） */
      upstreamUrl: URL | null;
      warning?: string;
    }
  | { ok: false; error: string };

const EMAIL_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const PREFIX_RE = /^[A-Za-z0-9._%+-]+$/;
/** yich6 的 key 形如 UUID，也容忍其它足够长的字母数字串 */
const YICH6_KEY_RE = /^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/;
/** 分隔符：4 个或更多连字符（标准格式是恰好 4 个） */
const SEPARATOR_RE = /-{4,}/;

export const YICH6_FORMAT_HINT =
  "yich6 邮箱只填邮箱取不到码，请粘贴整行：邮箱----https://yich6.com/api/mail?...&key=...（或邮箱----key）";

function isEmail(value: string): boolean {
  return EMAIL_RE.test(value);
}

function domainOf(email: string): string {
  return email.slice(email.lastIndexOf("@") + 1).toLowerCase();
}

/** 由邮箱和 key 拼 yich6 上游链接；top 取 10，避免最新一封不是验证码邮件时漏掉下面的码 */
export function buildYich6Url(mail: string, key: string): URL {
  const url = new URL("https://yich6.com/api/mail");
  url.searchParams.set("domain", "yich6.com");
  url.searchParams.set("mail", mail);
  url.searchParams.set("top", "10");
  url.searchParams.set("full", "1");
  url.searchParams.set("key", key);
  return url;
}

function parseYich6Url(rawUrl: string, expectedEmail: string | null): ParsedInput {
  let url: URL;
  try {
    url = new URL(rawUrl.replace(/\s+/g, ""));
  } catch {
    return { ok: false, error: "api 链接格式不正确，请粘贴完整的 yich6 邮箱----api 整行" };
  }

  const host = url.hostname.toLowerCase();
  if (
    (url.protocol !== "https:" && url.protocol !== "http:") ||
    (host !== "yich6.com" && host !== "www.yich6.com") ||
    !/^\/api\/mail\/?$/.test(url.pathname) ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443" && url.port !== "80")
  ) {
    return { ok: false, error: "只支持 yich6 的 api 链接（https://yich6.com/api/mail?...），请检查粘贴内容" };
  }

  const mail = (url.searchParams.get("mail") ?? "").trim();
  const key = (url.searchParams.get("key") ?? "").trim();
  const domain = (url.searchParams.get("domain") ?? "").trim().toLowerCase();

  if (!isEmail(mail) || domainOf(mail) !== "yich6.com") {
    return { ok: false, error: "api 链接里缺少有效的 yich6 邮箱（mail 参数），请粘贴完整的邮箱----api 整行" };
  }
  if (domain && domain !== "yich6.com") {
    return { ok: false, error: "api 链接的 domain 不是 yich6.com，请检查粘贴内容" };
  }
  if (!YICH6_KEY_RE.test(key)) {
    return { ok: false, error: "api 链接里缺少有效的 key，请粘贴完整的邮箱----api 整行，不要截断链接" };
  }

  const warning =
    expectedEmail && expectedEmail.toLowerCase() !== mail.toLowerCase()
      ? `输入邮箱 ${expectedEmail} 与 api 链接中的邮箱不一致，已按 api 链接读取 ${mail}，请确认没有粘错行`
      : undefined;

  return {
    ok: true,
    provider: "yich6",
    account: mail,
    upstreamUrl: buildYich6Url(mail, key),
    warning,
  };
}

function parseYich8Email(value: string, defaultDomain: string): ParsedInput {
  let email = value;
  if (!email.includes("@")) {
    if (!PREFIX_RE.test(email)) {
      return { ok: false, error: "邮箱前缀格式不正确" };
    }
    email = `${email}@${defaultDomain}`;
  }

  if (!isEmail(email)) {
    return { ok: false, error: "请输入有效的邮箱地址" };
  }
  if (domainOf(email) === "yich6.com") {
    return { ok: false, error: YICH6_FORMAT_HINT };
  }

  return { ok: true, provider: "yich8", account: email, upstreamUrl: null };
}

export function parseCodeInput(rawInput: string, defaultDomain = "yich8.com"): ParsedInput {
  // 粘贴多行时只取第一行非空内容
  const value = (rawInput ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean);

  if (!value) {
    return { ok: false, error: "请先输入邮箱地址" };
  }
  if (value.length > 2048) {
    return { ok: false, error: "输入内容过长，请只粘贴一行邮箱或邮箱----api" };
  }

  // 只粘贴 api 链接本身
  if (/^https?:\/\//i.test(value)) {
    return parseYich6Url(value, null);
  }

  const separator = SEPARATOR_RE.exec(value);
  if (separator && separator.index > 0) {
    const left = value.slice(0, separator.index).trim();
    const right = value.slice(separator.index + separator[0].length).trim();

    if (/^https?:\/\//i.test(right)) {
      return parseYich6Url(right, isEmail(left) ? left : null);
    }

    if (isEmail(left) && domainOf(left) === "yich6.com") {
      // 邮箱----key
      if (!YICH6_KEY_RE.test(right)) {
        return { ok: false, error: YICH6_FORMAT_HINT };
      }
      return {
        ok: true,
        provider: "yich6",
        account: left,
        upstreamUrl: buildYich6Url(left, right),
      };
    }

    if (isEmail(left)) {
      // yich8 等固定密码邮箱粘贴整行 邮箱----密码：只取邮箱
      return parseYich8Email(left, defaultDomain);
    }

    return { ok: false, error: "格式不正确：yich8 填邮箱，yich6 粘贴邮箱----api 整行" };
  }

  if (/\s/.test(value)) {
    return { ok: false, error: "输入中不要带空格：yich8 填邮箱，yich6 粘贴邮箱----api 整行" };
  }

  return parseYich8Email(value, defaultDomain);
}
