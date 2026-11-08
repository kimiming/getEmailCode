import type { CodeStatus, MailSummary } from "./types";

export type MailItem = MailSummary & { content: string };

export type MailAnalysis = {
  status: CodeStatus;
  code: string | null;
  mail: MailSummary | null;
  mails: MailSummary[];
};

const MBOX_LINE = /^[ \t]*mbox_id[ \t]*[：:]/i;

/* -------------------------------------------------------------------------- */
/* 多语言验证码提取                                                            */
/* -------------------------------------------------------------------------- */

/**
 * 各语言中“验证码”的常见写法。
 * 这里保持自然拼写即可，运行时会统一 fold（去重音、转小写、统一数字）。
 */
const CODE_WORDS = [
  // 英语
  "code",
  "passcode",
  "verification code",
  "login code",
  "security code",
  "one-time code",
  "otp",
  // 越南语
  "mã",
  "mật mã",
  "mã xác minh",
  "mã đăng nhập",
  // 西班牙语 / 葡萄牙语
  "código",
  "clave",
  // 法语
  "code de vérification",
  "code de connexion",
  // 德语
  "bestätigungscode",
  "sicherheitscode",
  // 意大利语
  "codice",
  "codice di accesso",
  // 俄语 / 乌克兰语
  "код",
  "код подтверждения",
  "код підтвердження",
  // 阿拉伯语
  "رمز",
  "رمز التحقق",
  // 日语
  "コード",
  "認証コード",
  "確認コード",
  // 韩语
  "코드",
  "인증 코드",
  // 中文
  "验证码",
  "驗證碼",
  "代码",
  "代碼",
  "动态密码",
  "動態密碼",
  // 泰语
  "รหัส",
  "รหัสยืนยัน",
  // 土耳其语
  "kod",
  "doğrulama kodu",
  "giriş kodu",
  // 印尼语 / 马来语
  "kode",
  "kode verifikasi",
  // 印地语
  "कोड",
  "सत्यापन कोड",
  // 希腊语
  "κωδικός",
  // 波兰语 / 捷克语 / 匈牙利语 / 芬兰语等
  "kod",
  "kód",
  "koodi",
  // 罗马尼亚语
  "cod",
];

/** 各语言中“登录”的常见写法 */
const LOGIN_WORDS = [
  // 英语
  "log in",
  "login",
  "sign in",
  "signin",
  "log into",
  "sign into",
  // 越南语
  "đăng nhập",
  // 西班牙语
  "iniciar sesión",
  "iniciar sesion",
  "entrar",
  "acceder",
  "conectarse",
  // 葡萄牙语
  "fazer login",
  "acessar",
  // 法语
  "connexion",
  "connecter",
  "se connecter",
  // 德语
  "anmelden",
  "einloggen",
  // 意大利语
  "accedi",
  "accedere",
  "accesso",
  // 俄语 / 乌克兰语
  "войти",
  "вход",
  "входа",
  "увійти",
  // 阿拉伯语
  "تسجيل الدخول",
  "دخول",
  // 日语
  "ログイン",
  "サインイン",
  // 韩语
  "로그인",
  // 中文
  "登录",
  "登入",
  "登陸",
  // 泰语
  "เข้าสู่ระบบ",
  "ล็อกอิน",
  // 土耳其语
  "giriş",
  "giriş yap",
  "oturum aç",
  // 印尼语 / 马来语
  "masuk",
  "log masuk",
  // 印地语
  "लॉग इन",
  "साइन इन",
  // 希腊语
  "σύνδεση",
  // 波兰语
  "zaloguj",
  "logowanie",
  // 荷兰语
  "inloggen",
  // 瑞典语 / 丹麦语 / 挪威语
  "logga in",
  "log ind",
  "logg inn",
  // 芬兰语
  "kirjaudu",
  // 斯洛伐克语
  "prihlásenie",
  // 罗马尼亚语
  "conectare",
  // 匈牙利语
  "bejelentkezés",
];

/**
 * 注册 / 换邮箱确认类主题，不能当作登录验证码。
 * 例如：Your confirmation code for Meta Account email change
 */
const CONFIRMATION_WORDS = [
  "confirmation",
  "confirm your",
  "confirm the",
  "email change",
  "change your email",
  "xác nhận",
  "thay đổi email",
  "confirmación",
  "cambiar el correo",
  "confirmation",
  "changer l'adresse",
  "bestätigung",
  "e-mail ändern",
  "conferma",
  "cambiare l'email",
  "confirmação",
  "alterar o e-mail",
  "подтверждение",
  "изменение почты",
  "تأكيد",
  "تغيير البريد",
  "確認",
  "メールアドレス変更",
  "확인",
  "이메일 변경",
  "确认",
  "变更",
  "變更",
  "ยืนยัน",
  "เปลี่ยนอีเมล",
  "doğrulama",
  "e-posta değiştir",
  "konfirmasi",
  "ubah email",
];

/* -------------------------------------------------------------------------- */
/* 文本归一化                                                                  */
/* -------------------------------------------------------------------------- */

/** 常见非 ASCII 数字范围（阿拉伯-印度数字、天城文、泰文、全角数字等） */
const DIGIT_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x0660, 0x0669], // 阿拉伯-印度数字
  [0x06f0, 0x06f9], // 扩展阿拉伯-印度数字
  [0x0966, 0x096f], // 天城文
  [0x09e6, 0x09ef], // 孟加拉文
  [0x0a66, 0x0a6f], // 古木基文
  [0x0ae6, 0x0aef], // 古吉拉特文
  [0x0b66, 0x0b6f], // 奥里亚文
  [0x0be6, 0x0bef], // 泰米尔文
  [0x0c66, 0x0c6f], // 泰卢固文
  [0x0ce6, 0x0cef], // 卡纳达文
  [0x0d66, 0x0d6f], // 马拉雅拉姆文
  [0x0e50, 0x0e59], // 泰文
  [0x0ed0, 0x0ed9], // 老挝文
  [0x0f20, 0x0f29], // 藏文
  [0x1040, 0x1049], // 缅甸文
  [0x17e0, 0x17e9], // 高棉文
  [0x1810, 0x1819], // 蒙古文
  [0xff10, 0xff19], // 全角数字
];

const DIGIT_MAP = new Map<string, string>();
for (const [start, end] of DIGIT_RANGES) {
  for (let codePoint = start; codePoint <= end; codePoint += 1) {
    DIGIT_MAP.set(String.fromCodePoint(codePoint), String(codePoint - start));
  }
}

function normalizeDigits(text: string): string {
  let result = "";
  for (const char of text) {
    result += DIGIT_MAP.get(char) ?? char;
  }
  return result;
}

/**
 * 统一文本，便于跨语言匹配：
 * - 非 ASCII 数字转成 0-9
 * - 转小写
 * - 去掉重音/组合符号（Dùng -> dung，código -> codigo，giriş -> giris）
 * - 处理 đ / ø / ł / ß 等不会自动分解的字母
 */
function foldText(input: string): string {
  return normalizeDigits(input)
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .replace(/đ/g, "d")
    .replace(/ø/g, "o")
    .replace(/ł/g, "l")
    .replace(/ß/g, "ss")
    .replace(/æ/g, "ae")
    .replace(/œ/g, "oe")
    .replace(/ı/g, "i")
    .normalize("NFC");
}

const ASCII_WORD_RE = /^[a-z0-9]+(?: [a-z0-9]+)*$/;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function uniqueFolded(words: readonly string[]): string[] {
  return Array.from(new Set(words.map((word) => foldText(word)).filter(Boolean)));
}

type WordMatcher = (text: string) => boolean;

function compileMatchers(words: readonly string[]): WordMatcher[] {
  return words.map((word) => {
    if (ASCII_WORD_RE.test(word)) {
      const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(word)}(?:$|[^a-z0-9])`);
      return (text: string) => re.test(text);
    }
    return (text: string) => text.includes(word);
  });
}

const FOLDED_CODE_WORDS = uniqueFolded(CODE_WORDS);
const FOLDED_LOGIN_WORDS = uniqueFolded(LOGIN_WORDS);
const FOLDED_CONFIRMATION_WORDS = uniqueFolded(CONFIRMATION_WORDS);

const CODE_MATCHERS = compileMatchers(FOLDED_CODE_WORDS);
const LOGIN_MATCHERS = compileMatchers(FOLDED_LOGIN_WORDS);
const CONFIRMATION_MATCHERS = compileMatchers(FOLDED_CONFIRMATION_WORDS);

function containsAny(text: string, matchers: readonly WordMatcher[]): boolean {
  return matchers.some((match) => match(text));
}

type CodeCandidate = { value: string; index: number };

/**
 * 提取主题中独立的 4-8 位数字。
 * 允许数字紧挨着中日韩/阿拉伯等非拉丁文字（如「コード691874」），
 * 但会排除 "ABC123456" 这种和拉丁字母/数字连在一起的编号。
 */
function collectCandidates(text: string): CodeCandidate[] {
  const candidates: CodeCandidate[] = [];
  const re = /(?<![A-Za-z0-9_])([0-9]{4,8})(?![A-Za-z0-9_])/g;

  for (const match of text.matchAll(re)) {
    candidates.push({ value: match[1], index: match.index ?? 0 });
  }

  return candidates;
}

function nearestWordDistance(text: string, index: number, words: readonly string[]): number {
  let nearest = Number.POSITIVE_INFINITY;

  for (const word of words) {
    const wordIndex = text.indexOf(word);
    if (wordIndex === -1) continue;
    const distance = Math.abs(wordIndex - index);
    if (distance < nearest) nearest = distance;
  }

  return nearest;
}

function pickBestCandidate(
  text: string,
  candidates: CodeCandidate[],
  hasCodeWord: boolean,
  hasLoginWord: boolean
): string | null {
  if (candidates.length === 1) return candidates[0].value;

  const scored = candidates.map((candidate) => {
    let score = 0;

    // 离“验证码”关键词越近，越可能是验证码
    if (hasCodeWord) {
      const distance = nearestWordDistance(text, candidate.index, FOLDED_CODE_WORDS);
      if (distance <= 32) score += 100 - distance;
    }

    // 离“登录”关键词越近，越可能是登录验证码
    if (hasLoginWord) {
      const distance = nearestWordDistance(text, candidate.index, FOLDED_LOGIN_WORDS);
      if (distance <= 32) score += 50 - distance / 2;
    }

    // Meta 的验证码通常是 6 位，同等条件下优先
    if (candidate.value.length === 6) score += 12;

    return { candidate, score };
  });

  scored.sort((a, b) => b.score - a.score || a.candidate.index - b.candidate.index);
  return scored[0]?.candidate.value ?? null;
}

/** 4 位数字且落在 1900-2099，通常是年份而不是验证码 */
function looksLikeYear(value: string): boolean {
  if (value.length !== 4) return false;
  const year = Number(value);
  return year >= 1900 && year <= 2099;
}

/**
 * 从邮件主题中提取验证码（只读主题，不读正文）。
 *
 * 支持任意语言：主题中唯一的 4-8 位数字会被视为验证码；
 * 主题里出现多个数字时，用多语言关键词（验证码 / 登录）判断哪个更可信。
 *
 * 示例：
 * - Use code 744487 to log in                -> 744487
 * - Dùng mã 691874 để đăng nhập              -> 691874
 * - 登录验证码：888888                        -> 888888
 * - Your confirmation code for Meta Account email change -> null
 */
export function extractCodeFromSubject(subject: string): string | null {
  if (!subject) return null;

  const text = foldText(subject);
  const candidates = collectCandidates(text);
  if (candidates.length === 0) return null;

  const hasLoginWord = containsAny(text, LOGIN_MATCHERS);

  // 注册 / 换邮箱确认邮件不算登录验证码；
  // 如果主题里明确有“登录”字样，则仍然按验证码处理。
  if (!hasLoginWord && containsAny(text, CONFIRMATION_MATCHERS)) {
    return null;
  }

  const hasCodeWord = containsAny(text, CODE_MATCHERS);

  // 没有验证码 / 登录关键词时，排除 1900-2099 的年份，避免把日期当成验证码。
  const usableCandidates =
    hasCodeWord || hasLoginWord
      ? candidates
      : candidates.filter((candidate) => !looksLikeYear(candidate.value));

  if (usableCandidates.length === 0) return null;
  if (usableCandidates.length === 1) return usableCandidates[0].value;

  return pickBestCandidate(text, usableCandidates, hasCodeWord, hasLoginWord);
}

/* -------------------------------------------------------------------------- */
/* 邮件响应解析                                                                */
/* -------------------------------------------------------------------------- */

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
 * 只有能提取出验证码的主题才算来码；确认类邮件视为未收到登录码。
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

  let codeMail: MailItem | null = null;
  let code: string | null = null;

  for (const item of sorted) {
    const extracted = extractCodeFromSubject(item.subject);
    if (extracted) {
      codeMail = item;
      code = extracted;
      break;
    }
  }

  if (codeMail) {
    return {
      status: "code",
      code,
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
