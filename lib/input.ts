import type { MailProvider } from "./types";

/**
 * 输入解析：同一个输入框兼容 yich5 / yich6 / yich7 / yich8。
 *
 * - yich8 老号：密码固定，只填完整邮箱或前缀即可（自动补 @yich8.com）。
 * - yich8 新号（随机密码加盐）/ yich6 / yich7 / yich5：每个邮箱有独立
 *   凭证，必须粘贴整行 `邮箱----api链接`；也兼容只粘贴 api 链接本身，
 *   以及 `邮箱----key/token/密码`（服务端自动拼 api 链接）。
 *
 * 安全：api 链接不原样请求。只认白名单主机+路径，提取必要参数后
 * 由服务端重拼链接，避免把任意网址当作服务端请求目标（SSRF）。
 */

export type ParsedInput =
  | {
      ok: true;
      provider: MailProvider;
      /** 实际读取的邮箱 */
      account: string;
      /** 服务端重拼好的上游链接；yich8 老号填邮箱时为 null（由接口层按环境变量拼固定密码） */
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YICH7_TOKEN_RE = /^otp_[A-Za-z0-9_-]{8,128}$/;

export const API_FORMAT_HINT =
  "请粘贴整行：邮箱----api（yich5/yich6/yich7 和新版 yich8 都要带 api，只填邮箱取不到码）";

/** yich7：code.yich7.com 或 IP 形式 /otp/c?t=otp_xxx，统一取 format=full（四种码都在正文里） */
function parseYich7Url(url: URL, expectedEmail: string | null): ParsedInput {
  const token = (url.searchParams.get("t") ?? "").trim();
  if (!YICH7_TOKEN_RE.test(token)) {
    return { ok: false, error: "yich7 api 链接里缺少有效的 token，请粘贴完整的邮箱----api 整行" };
  }
  const upstream = new URL(`${url.protocol}//${url.host}/otp/c`);
  upstream.searchParams.set("t", token);
  upstream.searchParams.set("format", "full");
  return {
    ok: true,
    provider: "yich7",
    account: expectedEmail ?? "yich7 邮箱",
    upstreamUrl: upstream,
  };
}

/** yich5：http://141.11.92.91:8080/api/mail/<uuid>，返回 HTML 邮件页 */
function parseYich5Url(url: URL, expectedEmail: string | null): ParsedInput {
  const uuid = url.pathname.split("/").filter(Boolean).pop() ?? "";
  if (!UUID_RE.test(uuid)) {
    return { ok: false, error: "yich5 api 链接格式不正确，请粘贴完整的邮箱----api 整行" };
  }
  const upstream = new URL(`http://${url.host}/api/mail/${uuid}`);
  return {
    ok: true,
    provider: "yich5",
    account: expectedEmail ?? "yich5 邮箱",
    upstreamUrl: upstream,
  };
}

/** 新版 yich8：mail.yich8.com imap_read 链接，带该号随机密码 */
function parseYich8Url(url: URL, expectedEmail: string | null): ParsedInput {
  const username = (url.searchParams.get("username") ?? "").trim();
  const password = url.searchParams.get("password") ?? "";
  if (!isEmail(username) || domainOf(username) !== "yich8.com" || !password) {
    return {
      ok: false,
      error: "yich8 api 链接里缺少有效的 username/password，请粘贴完整的邮箱----api 整行",
    };
  }
  const warning =
    expectedEmail && expectedEmail.toLowerCase() !== username.toLowerCase()
      ? `输入邮箱 ${expectedEmail} 与 api 链接中的邮箱不一致，已按 api 链接读取 ${username}，请确认没有粘错行`
      : undefined;
  return {
    ok: true,
    provider: "yich8",
    account: username,
    upstreamUrl: buildYich8ApiUrl(username, password, url.searchParams.get("imap_key") ?? undefined),
    warning,
  };
}

export function buildYich8ApiUrl(email: string, password: string, imapKey?: string): URL {
  // 邮箱服务器有 IP 白名单，Vercel 直连会被断开；与裸邮箱一样走 museAuto 中转，
  // 保留链接里的 username 和该号随机 password，中转按访客 IP 计每日上限
  const url = new URL("https://muse.tggoumai.com/code-relay/controller.php");
  url.searchParams.set("imap_key", imapKey?.trim() || "imap_hehe6688hdhd985");
  url.searchParams.set("fun", "imap_read");
  url.searchParams.set("imap_ip", "127.0.0.1");
  url.searchParams.set("port", "143");
  url.searchParams.set("delete", "0");
  url.searchParams.set("username", email);
  url.searchParams.set("password", password);
  return url;
}

/** 按主机+路径分发 api 链接，只认白名单 */
function parseApiUrl(rawUrl: string, expectedEmail: string | null): ParsedInput {
  let url: URL;
  try {
    url = new URL(rawUrl.replace(/\s+/g, ""));
  } catch {
    return { ok: false, error: `api 链接格式不正确，${API_FORMAT_HINT}` };
  }
  if (url.username || url.password) {
    return { ok: false, error: `api 链接格式不正确，${API_FORMAT_HINT}` };
  }
  const host = url.hostname.toLowerCase();

  if ((host === "yich6.com" || host === "www.yich6.com") && /^\/api\/mail\/?$/.test(url.pathname)) {
    return parseYich6Url(rawUrl, expectedEmail);
  }
  if (
    (host === "code.yich7.com" || (host === "1.15.51.218" && url.port === "9443")) &&
    /^\/otp\/c\/?$/.test(url.pathname)
  ) {
    return parseYich7Url(url, expectedEmail);
  }
  if (host === "141.11.92.91" && url.port === "8080" && /^\/api\/mail\//.test(url.pathname)) {
    return parseYich5Url(url, expectedEmail);
  }
  if (host === "mail.yich8.com" && /^\/api\/controller\.php$/.test(url.pathname)) {
    return parseYich8Url(url, expectedEmail);
  }
  return {
    ok: false,
    error: "只支持 yich5/yich6/yich7/yich8 的 api 链接，请检查粘贴内容，不要截断链接",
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
  if (domainOf(email) === "yich5.com" || domainOf(email) === "yich7.com") {
    return { ok: false, error: API_FORMAT_HINT };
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
    return parseApiUrl(value, null);
  }

  const separator = SEPARATOR_RE.exec(value);
  if (separator && separator.index > 0) {
    const left = value.slice(0, separator.index).trim();
    const right = value.slice(separator.index + separator[0].length).trim();

    if (/^https?:\/\//i.test(right)) {
      return parseApiUrl(right, isEmail(left) ? left : null);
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

    if (isEmail(left) && domainOf(left) === "yich7.com" && YICH7_TOKEN_RE.test(right)) {
      const upstream = new URL("https://code.yich7.com/otp/c");
      upstream.searchParams.set("t", right);
      upstream.searchParams.set("format", "full");
      return { ok: true, provider: "yich7", account: left, upstreamUrl: upstream };
    }

    if (isEmail(left) && domainOf(left) === "yich5.com" && UUID_RE.test(right)) {
      return {
        ok: true,
        provider: "yich5",
        account: left,
        upstreamUrl: new URL(`http://141.11.92.91:8080/api/mail/${right}`),
      };
    }

    if (isEmail(left) && domainOf(left) === "yich8.com" && right) {
      // 邮箱----密码：新版随机密码直接用这个密码取码，老号固定密码同样适用
      return {
        ok: true,
        provider: "yich8",
        account: left,
        upstreamUrl: buildYich8ApiUrl(left, right),
      };
    }

    if (isEmail(left)) {
      return parseYich8Email(left, defaultDomain);
    }

    return { ok: false, error: `格式不正确：${API_FORMAT_HINT}` };
  }

  if (/\s/.test(value)) {
    return { ok: false, error: `输入中不要带空格：${API_FORMAT_HINT}` };
  }

  return parseYich8Email(value, defaultDomain);
}
