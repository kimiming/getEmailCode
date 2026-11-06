import type { CodeStatus, MailSummary } from "./types";

export type MailItem = MailSummary & { content: string };

export type MailAnalysis = {
  status: CodeStatus;
  code: string | null;
  mail: MailSummary | null;
  mails: MailSummary[];
};

const MBOX_LINE = /^[ \t]*mbox_id[ \t]*[：:]/i;

/** 匹配 "Use code 744487 to log in" / "Use code: 744487 to login" 等常见写法 */
const USE_CODE_RE = /\buse\s+(?:the\s+)?code[ \t]*[：:]?[ \t]*([0-9]{4,8})\s+to\s+log\s*in\b/i;

/** 兼容其他常见的验证码主题，例如 "Your login code is 123456" */
const GENERIC_CODE_RE =
  /(?:log\s*in\s*code|login\s*code|verification\s*code|confirmation\s*code|验证码)[^0-9]{0,16}([0-9]{4,8})/i;

/**
 * 只从邮件主题中提取验证码。
 * - 来码邮件主题：Use code 744487 to log in
 * - 未来码邮件主题：Your confirmation code for Meta Account email change
 */
export function extractCodeFromSubject(subject: string): string | null {
  if (!subject) return null;

  const direct = USE_CODE_RE.exec(subject);
  if (direct) return direct[1];

  // 其他带 "login" 的验证码主题才走兜底，避免把注册确认码误当成登录码。
  if (/\b(?:log\s*in|login)\b/i.test(subject) || /验证码|登录/.test(subject)) {
    const fallback = GENERIC_CODE_RE.exec(subject);
    if (fallback) return fallback[1];
  }

  return null;
}

function readLineField(block: string, label: string): string {
  const match = new RegExp(`^[ \\t]*${label}[ \\t]*[：:][ \\t]*(.*)$`, "m").exec(block);
  return match ? match[1].trim() : "";
}

function readContent(block: string): string {
  const match = /^[ \t]*内容[ \t]*[：:][ \t]*/m.exec(block);
  if (!match) return "";
  return block.slice(match.index + match[0].length).trim();
}

/** 解析形如 "mbox_id：1\n主题：...\n发件人：...\n收件人：...\n内容：..." 的纯文本响应 */
export function parseMailText(raw: string): MailItem[] {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = text
    .split(/^(?=[ \t]*mbox_id[ \t]*[：:])/gim)
    .filter((block) => MBOX_LINE.test(block));

  const items: MailItem[] = [];
  const seen = new Set<string>();

  for (const block of blocks) {
    const idMatch = /^[ \t]*mbox_id[ \t]*[：:][ \t]*([0-9]+)/im.exec(block);
    if (!idMatch) continue;

    const mboxId = Number(idMatch[1]);
    const subject = readLineField(block, "主题");
    const sender = readLineField(block, "发件人");
    const recipient = readLineField(block, "收件人");
    const content = readContent(block);

    if (!subject && !content) continue;

    const key = `${mboxId}|${subject}|${sender}`;
    if (seen.has(key)) continue;
    seen.add(key);

    items.push({ mboxId, subject, sender, recipient, content });
  }

  return items;
}

type JsonRecord = Record<string, unknown>;

function normalizeJsonItem(record: JsonRecord): MailItem {
  const pick = (...keys: string[]): string => {
    for (const key of keys) {
      const value = record[key];
      if (typeof value === "string" && value.trim()) return value.trim();
    }
    return "";
  };

  return {
    mboxId: Number(record.mbox_id ?? record.mboxId ?? record.id ?? 0) || 0,
    subject: pick("subject", "主题", "title"),
    sender: pick("sender", "from", "发件人"),
    recipient: pick("recipient", "to", "收件人"),
    content: pick("content", "body", "html", "内容"),
  };
}

function collectJsonItems(value: unknown, depth = 0): MailItem[] {
  if (depth > 4 || value == null) return [];

  if (Array.isArray(value)) {
    return value.flatMap((entry) =>
      entry && typeof entry === "object" ? [normalizeJsonItem(entry as JsonRecord)] : []
    );
  }

  if (typeof value !== "object") return [];

  const record = value as JsonRecord;
  if (typeof record.mbox_id !== "undefined" || typeof record.subject === "string") {
    return [normalizeJsonItem(record)];
  }

  for (const key of ["data", "list", "mails", "emails", "items", "result", "rows"]) {
    const child = record[key];
    if (child == null) continue;

    if (typeof child === "string" && /mbox_id|主题/.test(child)) {
      const parsed = parseMailText(child);
      if (parsed.length) return parsed;
    }

    if (typeof child === "object") {
      const parsed = collectJsonItems(child, depth + 1);
      if (parsed.length) return parsed;
    }
  }

  return [];
}

/** 兼容纯文本与 JSON 两种响应格式 */
export function parseMailPayload(raw: string): MailItem[] {
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (!text) return [];

  if (text.startsWith("{") || text.startsWith("[")) {
    try {
      const parsed = collectJsonItems(JSON.parse(text));
      if (parsed.length) return parsed;
    } catch {
      // 不是合法 JSON，继续按纯文本解析
    }
  }

  return parseMailText(text);
}

/** 识别邮箱接口返回的错误页（PHP Warning 等），避免把错误当成 "无邮件" */
export function detectMailError(raw: string): string | null {
  if (/Couldn't open stream|imap_open\(\)|imap_num_msg\(\)/i.test(raw)) {
    return "未找到该邮箱或邮箱暂时无法登录，请检查邮箱地址后重试";
  }
  if (/<b>Warning<\/b>|Fatal error|Parse error/i.test(raw)) {
    return "邮箱服务返回异常，请稍后重试";
  }
  return null;
}

/**
 * 按 mbox_id 从大到小排序（越大越新），优先取最新一封带验证码主题的邮件。
 * 只有 "Use code ... to log in" 才算来码；"Your confirmation code ..." 视为未收到登录码。
 */
export function analyzeMail(items: MailItem[]): MailAnalysis {
  const sorted = [...items].sort((a, b) => b.mboxId - a.mboxId);
  const toSummary = (item: MailItem): MailSummary => ({
    mboxId: item.mboxId,
    subject: item.subject,
    sender: item.sender,
    recipient: item.recipient,
  });

  const mails = sorted.slice(0, 20).map(toSummary);
  const codeMail = sorted.find((item) => extractCodeFromSubject(item.subject));

  if (codeMail) {
    return {
      status: "code",
      code: extractCodeFromSubject(codeMail.subject),
      mail: toSummary(codeMail),
      mails,
    };
  }

  if (sorted.length > 0) {
    return {
      status: "pending",
      code: null,
      mail: mails[0],
      mails,
    };
  }

  return { status: "empty", code: null, mail: null, mails: [] };
}
