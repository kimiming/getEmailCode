import type { CodeStatus, CodeType, MailSummary } from "./types";

export type MailItem = MailSummary & { content: string };

export type MailAnalysis = {
  status: CodeStatus;
  code: string | null;
  codeType: CodeType | null;
  /** 有验证码邮件但已超过新鲜窗口，被隐藏 */
  stale: boolean;
  mail: MailSummary | null;
  mails: MailSummary[];
};

/** 只显示最近 5 分钟内到达的验证码，旧码隐藏，避免用户误用 */
export const FRESH_WINDOW_MS = 5 * 60 * 1000;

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
  // 阿拉伯语 / 乌尔都语 / 波斯语 / 孟加拉语
  "رمز",
  "رمز التحقق",
  "توثیقی کوڈ",
  "کوڈ",
  "کد تأیید",
  "کد",
  "যাচাইকরণ কোড",
  "কোড",
  // 日语
  "コード",
  "認証コード",
  "確認コード",
  // 韩语
  "코드",
  "인증 코드",
  "확인 코드",
  // 中文
  "验证码",
  "驗證碼",
  "确认码",
  "確認碼",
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
  // 阿拉伯语 / 乌尔都语
  "تسجيل الدخول",
  "دخول",
  "لاگ ان",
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
  "تصدیق",
  "ای میل تبدیل",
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

/**
 * 明确的“换邮箱”类邮件。正文兜底提取时只排除这一类，
 * 普通的 Meta 账户邮箱验证（注册时正文里的 6 位码）仍然可以取，
 * 这正是 yich6 邮箱常见的来码形式：主题不带码，码在 bodyPreview 里。
 */
const EMAIL_CHANGE_WORDS = [
  "email change",
  "change your email",
  "change the email",
  "邮箱变更",
  "变更邮箱",
  "換綁郵箱",
  "换绑邮箱",
  "更改邮箱",
  "更改郵箱",
  "メールアドレス変更",
  "이메일 변경",
  "thay đổi email",
  "cambiar el correo",
  "changer l'adresse",
  "e-mail ändern",
  "cambiare l'email",
  "alterar o e-mail",
  "изменение почты",
  "تغيير البريد",
  "เปลี่ยนอีเมล",
  "e-posta değiştir",
  "ubah email",
  "ای میل تبدیل کریں",
  "ای میل کی تبدیلی",
];

const EMAIL_CHANGE_MATCHERS = compileMatchers(uniqueFolded(EMAIL_CHANGE_WORDS));

/**
 * 删手机号时 Meta 发的 8 位安全码（security code），各语言写法。
 * 正文形如「Your security code is: 78035364」，主题通常不带码。
 */
const SECURITY_WORDS = [
  "security code",
  "安全码",
  "安全碼",
  "セキュリティコード",
  "보안 코드",
  "mã bảo mật",
  "código de seguridad",
  "código de segurança",
  "code de sécurité",
  "sicherheitscode",
  "codice di sicurezza",
  "код безопасности",
  "код безпеки",
  "رمز الأمان",
  "حفاظتی کوڈ",
  "کد امنیتی",
  "নিরাপত্তা কোড",
  "รหัสความปลอดภัย",
  "güvenlik kodu",
  "kode keamanan",
  "सुरक्षा कोड",
  "κωδικός ασφαλείας",
  "kod bezpieczeństwa",
  "bezpečnostní kód",
  "biztonsági kód",
  "turvakoodi",
  "cod de securitate",
  "beveiligingscode",
  "säkerhetskod",
  "sikkerhedskode",
  "sikkerhetskode",
];

const FOLDED_SECURITY_WORDS = uniqueFolded(SECURITY_WORDS);
const SECURITY_MATCHERS = compileMatchers(FOLDED_SECURITY_WORDS);

/**
 * 换绑邮箱的 6 位确认码短语。
 * 形如主题「Your confirmation code for Meta Account email change」、
 * 正文「Confirmation code: 226376」/「你的确认码是 654321」。
 */
const CONFIRMATION_CODE_WORDS = [
  "confirmation code",
  "confirm code",
  "确认码",
  "確認碼",
  "確認コード",
  "확인 코드",
  "mã xác nhận",
  "código de confirmación",
  "código de confirmação",
  "code de confirmation",
  "bestätigungscode",
  "codice di conferma",
  "код подтверждения",
  "код підтвердження",
  "رمز التأكيد",
  "تصدیقی کوڈ",
  "کد تأیید",
  "รหัสยืนยัน",
  "onay kodu",
  "kode konfirmasi",
  "पुष्टि कोड",
];

const FOLDED_CONFIRMATION_CODE_WORDS = uniqueFolded(CONFIRMATION_CODE_WORDS);
const CONFIRMATION_CODE_MATCHERS = compileMatchers(FOLDED_CONFIRMATION_CODE_WORDS);

/**
 * 注册新账户的验证邮件也会出现 confirm 字样，但那是注册验证码，
 * 不是换绑确认码；出现这类词时不按确认码分类（明确的邮箱变更除外）。
 */
const NEW_ACCOUNT_WORDS = [
  "new meta account",
  "new account",
  "新账户",
  "新帳戶",
  "新账号",
  "新帳號",
  "新しいアカウント",
  "새 계정",
  "tài khoản mới",
  "cuenta nueva",
  "nouveau compte",
  "neues konto",
  "nuovo account",
  "nova conta",
  "новый аккаунт",
  "حساب جديد",
  "نیا اکاؤنٹ",
  "บัญชีใหม่",
  "yeni hesap",
  "akun baru",
];

const NEW_ACCOUNT_MATCHERS = compileMatchers(uniqueFolded(NEW_ACCOUNT_WORDS));

/**
 * 忘记密码 / 重置密码邮件语境，码是 8 位（正文里常写作 confirmation code）。
 * 例如主题「Tu solicitud de restablecimiento de contraseña」，
 * 正文「Código de confirmación 89351258」。
 */
const PASSWORD_RESET_WORDS = [
  "password reset",
  "reset your password",
  "reset password",
  "forgot password",
  "forgot your password",
  "restablecimiento de contraseña",
  "restablecer la contraseña",
  "restablecer tu contraseña",
  "重置密码",
  "重设密码",
  "忘记密码",
  "忘記密碼",
  "密碼重設",
  "重設密碼",
  "パスワードリセット",
  "パスワードの再設定",
  "パスワードを忘れた",
  "비밀번호 재설정",
  "비밀번호를 잊",
  "đặt lại mật khẩu",
  "quên mật khẩu",
  "réinitialisation du mot de passe",
  "réinitialiser votre mot de passe",
  "mot de passe oublié",
  "passwort zurücksetzen",
  "passwort vergessen",
  "reimpostazione della password",
  "reimposta la password",
  "password dimenticata",
  "redefinição de senha",
  "redefinir sua senha",
  "esqueci minha senha",
  "сброс пароля",
  "сбросить пароль",
  "забыли пароль",
  "إعادة تعيين كلمة المرور",
  "نسيت كلمة المرور",
  "پاس ورڈ ری سیٹ",
  "پاس ورڈ بھول",
  "รีเซ็ตรหัสผ่าน",
  "ลืมรหัสผ่าน",
  "şifre sıfırlama",
  "şifremi unuttum",
  "reset kata sandi",
  "lupa kata sandi",
  "पासवर्ड रीसेट",
];

const PASSWORD_RESET_MATCHERS = compileMatchers(uniqueFolded(PASSWORD_RESET_WORDS));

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
 * - Your confirmation code 999999 for Meta Account email change -> 默认 null，allowConfirmation 时 999999
 */
export function extractCodeFromSubject(
  subject: string,
  options: { allowConfirmation?: boolean } = {}
): string | null {
  if (!subject) return null;

  const text = foldText(subject);
  const candidates = collectCandidates(text);
  if (candidates.length === 0) return null;

  const hasLoginWord = containsAny(text, LOGIN_MATCHERS);
  const hasSecurityWord = containsAny(text, SECURITY_MATCHERS);

  // 确认类主题默认不算登录验证码（调用方判定为换绑确认码邮件时，
  // 用 allowConfirmation 放行）；主题里明确有“登录”或“安全码”字样时
  // 仍然按码处理（删手机号的 8 位安全码有时会出现在主题里）。
  if (
    !options.allowConfirmation &&
    !hasLoginWord &&
    !hasSecurityWord &&
    containsAny(text, CONFIRMATION_MATCHERS)
  ) {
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

/** 去掉 HTML 标签并还原常见实体，让正文可以按纯文本提取 */
function stripHtml(input: string): string {
  return input
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0?39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, " ");
}

/**
 * 从正文里提取紧挨着关键词的指定位数数字。
 * 正文里数字很多（地址、邮编、年份），所以必须有关键词在旁边；
 * 同一个码重复出现（bodyPreview 常重复一遍）时加分。
 */
function extractBodyCodeNearWords(
  text: string,
  digits: number,
  wordsBefore: readonly string[],
  wordsAfter: readonly string[]
): string | null {
  type Scored = { value: string; score: number; index: number };
  const scored = new Map<string, Scored>();

  const addCandidate = (value: string, index: number, score: number) => {
    const existing = scored.get(value);
    if (!existing || score > existing.score) {
      scored.set(value, { value, score, index });
    }
  };

  // 关键词在前：「验证码 851966」「security code is: 78035364」「認証コードは123456」
  for (const word of wordsBefore) {
    if (word.length < 2) continue;
    const prefix = ASCII_WORD_RE.test(word) ? `(?<![a-z0-9])${escapeRegExp(word)}(?![a-z0-9])` : escapeRegExp(word);
    const re = new RegExp(`${prefix}[^0-9]{0,24}([0-9]{${digits}})(?![0-9])`, "g");
    for (const match of text.matchAll(re)) {
      const gap = match[0].length - word.length - digits;
      addCandidate(match[1], match.index ?? 0, 100 - Math.max(gap, 0));
    }
  }

  // 数字在前：「744487 is your login code」「78035364 is your security code」
  for (const word of wordsAfter) {
    if (word.length < 2) continue;
    const suffix = ASCII_WORD_RE.test(word) ? `(?<![a-z0-9])${escapeRegExp(word)}(?![a-z0-9])` : escapeRegExp(word);
    const re = new RegExp(`(?<![0-9])([0-9]{${digits}})(?![0-9])[^0-9]{0,32}?${suffix}`, "g");
    for (const match of text.matchAll(re)) {
      addCandidate(match[1], match.index ?? 0, 70);
    }
  }

  if (scored.size === 0) return null;

  for (const candidate of scored.values()) {
    const occurrences = text.split(candidate.value).length - 1;
    if (occurrences >= 2) candidate.score += 30;
    if (candidate.index < 200) candidate.score += 10;
  }

  return [...scored.values()].sort((a, b) => b.score - a.score || a.index - b.index)[0].value;
}

/**
 * 从邮件正文（yich8 的内容 / yich6 的 bodyPreview、bodyText）中提取 6 位验证码。
 *
 * 常见来码形式是主题不带码、码在正文里，例如：
 * - 主题「为你的新 Meta 账户验证邮箱」，正文「请输入以下验证码… 验证码 851966 …」
 * - 正文「Use code 744487 to log in」/「認証コードは 123456 です」
 *
 * 换邮箱邮件由 extractConfirmationCodeFromBody 按确认码单独提取，不在这里取。
 * 8 位安全码由 extractSecurityCodeFromBody 单独提取，不会被截成 6 位。
 */
export function extractCodeFromBody(content: string, subject = ""): string | null {
  if (!content) return null;

  const subjectText = foldText(subject);
  if (containsAny(subjectText, EMAIL_CHANGE_MATCHERS)) return null;

  const text = foldText(stripHtml(content));
  if (!text) return null;

  return extractBodyCodeNearWords(
    text,
    6,
    FOLDED_CODE_WORDS,
    [...FOLDED_CODE_WORDS, ...FOLDED_LOGIN_WORDS]
  );
}

/**
 * 从邮件正文提取删手机号的 8 位安全码。
 *
 * 形如「Hi, Your security code is: 78035364 To help us confirm your identity…」，
 * yich8 在邮件内容里，yich6 在 bodyPreview / bodyText 里，主题通常不带码。
 * 只接受紧挨着“安全码 / security code”类关键词的 8 位数字，
 * 避免把订单号、日期等 8 位数字误当安全码；主题已明确是安全码邮件时，
 * 正文里紧挨着普通“code / 验证码”的 8 位数字也接受。
 */
export function extractSecurityCodeFromBody(content: string, subject = ""): string | null {
  if (!content) return null;

  const text = foldText(stripHtml(content));
  if (!text) return null;

  const subjectIsSecurity = containsAny(foldText(subject), SECURITY_MATCHERS);
  const words = subjectIsSecurity
    ? [...FOLDED_SECURITY_WORDS, ...FOLDED_CODE_WORDS]
    : FOLDED_SECURITY_WORDS;

  return extractBodyCodeNearWords(text, 8, words, words);
}

/**
 * 从邮件正文提取换绑邮箱的 6 位确认码。
 *
 * 形如「Your confirmation code is 333333」/「Confirmation code: 226376」/
 * 「你的确认码是 654321」，yich8 在邮件内容里，yich6 在 bodyPreview 里。
 * 主题或正文已明确是邮箱变更时，正文里紧挨着普通“code / 验证码”的
 * 6 位数字也接受。
 */
export function extractConfirmationCodeFromBody(content: string, subject = ""): string | null {
  if (!content) return null;

  const text = foldText(stripHtml(content));
  if (!text) return null;

  const emailChange =
    containsAny(foldText(subject), EMAIL_CHANGE_MATCHERS) ||
    containsAny(text, EMAIL_CHANGE_MATCHERS);
  const words = emailChange
    ? [...FOLDED_CONFIRMATION_CODE_WORDS, ...FOLDED_CODE_WORDS]
    : FOLDED_CONFIRMATION_CODE_WORDS;

  return extractBodyCodeNearWords(text, 6, words, words);
}

/**
 * 从邮件正文提取忘记密码的重置码（8 位，个别流程可能是 6 位）。
 *
 * 形如主题「Tu solicitud de restablecimiento de contraseña」、
 * 正文 HTML 里「Código de confirmación 89351258」，或英文
 * 「Password reset code: 12345678」、中文「重置密码确认码：…」。
 * 只有主题或正文明确是重置/忘记密码语境时才取，避免和换绑确认码混淆；
 * yich8 读 HTML 邮件内容（先去标签），yich6 读 bodyPreview。
 */
export function extractPasswordResetCodeFromBody(content: string, subject = ""): string | null {
  if (!content) return null;

  const text = foldText(stripHtml(content));
  if (!text) return null;

  const isResetMail =
    containsAny(foldText(subject), PASSWORD_RESET_MATCHERS) ||
    containsAny(text, PASSWORD_RESET_MATCHERS);
  if (!isResetMail) return null;

  const words = [...FOLDED_CONFIRMATION_CODE_WORDS, ...FOLDED_CODE_WORDS];
  return (
    extractBodyCodeNearWords(text, 8, words, words) ??
    extractBodyCodeNearWords(text, 6, words, words)
  );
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
      // yich6 的 to / recipients 是数组
      if (Array.isArray(value)) {
        const joined = value
          .filter((entry): entry is string => typeof entry === "string" && Boolean(entry.trim()))
          .map((entry) => entry.trim())
          .join(", ");
        if (joined) return joined;
      }
    }
    return "";
  };

  const from = pick("sender", "from", "发件人");
  const fromName = pick("fromName", "senderName");
  const sender =
    fromName && from && from.includes("@") && !from.includes(fromName)
      ? `${fromName} <${from}>`
      : from || fromName;

  let receivedAt = pick(
    "receivedAt",
    "received_at",
    "date",
    "time",
    "createdAt",
    "created_at",
    "收件时间"
  );
  if (!receivedAt) {
    // 个别接口给秒/毫秒时间戳
    const ts = record.timestamp ?? record.ts;
    if (typeof ts === "number" && ts > 0) {
      receivedAt = new Date(ts < 1e12 ? ts * 1000 : ts).toISOString();
    }
  }

  return {
    // yich8 是 mbox_id，yich6 是 uid / id
    mboxId: Number(record.mbox_id ?? record.mboxId ?? record.uid ?? record.id ?? 0) || 0,
    subject: pick("subject", "主题", "title"),
    sender,
    recipient: pick("recipient", "to", "recipients", "收件人"),
    // yich6 的码在 bodyPreview / bodyText 里，优先取纯文本正文
    content: pick(
      "body_text",
      "bodyText",
      "bodyPreview",
      "text",
      "content",
      "body",
      "preview",
      "snippet",
      "html",
      "body_html",
      "bodyHtml",
      "内容"
    ),
    receivedAt: receivedAt || null,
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
  // yich6 接口报错时 success=false，错误信息由 detectMailError 处理
  if (record.success === false) return [];

  if (
    typeof record.mbox_id !== "undefined" ||
    (typeof record.subject === "string" &&
      !Array.isArray(record.emails) &&
      !Array.isArray(record.messages))
  ) {
    return [normalizeJsonItem(record)];
  }

  for (const key of ["data", "list", "mails", "emails", "messages", "items", "result", "rows"]) {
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

/** 兼容纯文本、JSON 与 HTML 邮件页（yich5）三种响应格式 */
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

  // yich5 接口返回 HTML 邮件页：空邮箱显示「暂无邮件」，
  // 有邮件时最新一封渲染在页面里，整页正文当作一封邮件解析
  if (/^<!doctype html|^<html[\s>]/i.test(text)) {
    if (text.includes("暂无邮件")) return [];
    const title = /<title[^>]*>([^<]*)<\/title>/i.exec(text)?.[1]?.trim() ?? "";
    return [
      {
        mboxId: 0,
        subject: title && !/mail|邮箱|邮件/i.test(title) ? title : "",
        sender: "",
        recipient: "",
        content: text,
        receivedAt: null,
      },
    ];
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

  // yich6 接口以 JSON 报错：{"success":false,"error":"..."}
  const text = raw.replace(/^\uFEFF/, "").trim();
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as JsonRecord;
      if (parsed.success === false) {
        const detail = [parsed.error, parsed.message, parsed.msg]
          .find((value): value is string => typeof value === "string" && Boolean(value.trim()))
          ?.trim()
          // 不把上游回显的 key 等凭证带回页面
          .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "***")
          .slice(0, 120);

        if (detail && /key|unauthor|invalid|forbidden|密钥|无效|过期|权限/i.test(detail)) {
          return "yich6 api 链接无效或 key 不对，请确认粘贴的是完整的邮箱----api 整行";
        }
        return detail ? `yich6 邮箱接口返回错误：${detail}` : "yich6 邮箱接口返回错误，请稍后重试";
      }
    } catch {
      // 不是合法 JSON，忽略
    }
  }

  return null;
}

/**
 * 从单封邮件提取码并分类，优先级：
 * 1. 忘记密码 8 位重置码（重置/忘记密码语境，正文常写作 confirmation code）
 * 2. 删手机号 8 位安全码（主题 8 位，或正文 security code 短语）
 * 3. 换绑邮箱 6 位确认码（邮箱变更语境，或 confirmation code 短语；
 *    注册新账户的验证邮件不算确认码）
 * 4. 6 位登录/注册验证码（主题优先，其次正文）
 */
/**
 * 兜底：关键词都没命中时（小语种邮件），取主题+正文里孤立的数字组。
 * 排除邮箱、日期、邮编后只剩唯一一组才认，避免把订单号等误报成码。
 */
function fallbackLoneCode(item: MailItem, length: number): string | null {
  const text = foldText(`${item.subject} ${stripHtml(item.content)}`)
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, " ")
    .replace(/\d{4}[-/]\d{1,2}[-/]\d{1,2}/g, " ")
    .replace(/\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/g, " ")
    .replace(/\bca\s+\d{5}\b/g, " ");
  const found = new Set<string>();
  const re = new RegExp(`(?<![0-9])([0-9]{${length}})(?![0-9])`, "g");
  for (const match of text.matchAll(re)) found.add(match[1]);
  return found.size === 1 ? [...found][0] : null;
}

function extractCodeFromMail(
  item: MailItem
): { code: string; codeType: CodeType } | null {
  const subjectText = foldText(item.subject);
  const bodyText = foldText(stripHtml(item.content));
  const hasLoginWord = containsAny(subjectText, LOGIN_MATCHERS);
  const emailChange =
    containsAny(subjectText, EMAIL_CHANGE_MATCHERS) ||
    containsAny(bodyText, EMAIL_CHANGE_MATCHERS);
  const newAccount =
    containsAny(subjectText, NEW_ACCOUNT_MATCHERS) ||
    containsAny(bodyText, NEW_ACCOUNT_MATCHERS);
  const confirmationPhrase =
    containsAny(subjectText, CONFIRMATION_CODE_MATCHERS) ||
    containsAny(bodyText, CONFIRMATION_CODE_MATCHERS);

  const subjectCode = extractCodeFromSubject(item.subject, {
    allowConfirmation: true,
  });

  // 1. 忘记密码重置码（正文常写作 confirmation code，必须先于确认码判定）
  const isPasswordResetMail =
    containsAny(subjectText, PASSWORD_RESET_MATCHERS) ||
    containsAny(bodyText, PASSWORD_RESET_MATCHERS);
  if (isPasswordResetMail) {
    const code =
      subjectCode ??
      extractPasswordResetCodeFromBody(item.content, item.subject);
    if (code) {
      return { code, codeType: "password_reset" };
    }
    const fallback = fallbackLoneCode(item, 8) ?? fallbackLoneCode(item, 6);
    return fallback ? { code: fallback, codeType: "password_reset" } : null;
  }

  // 2. 安全码
  if (subjectCode && subjectCode.length === 8) {
    return { code: subjectCode, codeType: "security" };
  }
  const securityCode = extractSecurityCodeFromBody(item.content, item.subject);
  if (securityCode) {
    return { code: securityCode, codeType: "security" };
  }

  // 3. 换绑确认码
  const isConfirmationMail =
    emailChange ||
    (!hasLoginWord &&
      !newAccount &&
      (confirmationPhrase ||
        (subjectCode !== null && containsAny(subjectText, CONFIRMATION_MATCHERS))));
  if (isConfirmationMail) {
    const code =
      subjectCode ??
      extractConfirmationCodeFromBody(item.content, item.subject);
    if (code) {
      return { code, codeType: "confirmation" };
    }
    // 确认码邮件里没提取到码时用孤立数字兜底，仍按确认码分类
    const fallback = fallbackLoneCode(item, 6);
    return fallback ? { code: fallback, codeType: "confirmation" } : null;
  }

  // 4. 登录/注册验证码
  const loginSubjectCode = extractCodeFromSubject(item.subject);
  if (loginSubjectCode) {
    return { code: loginSubjectCode, codeType: "verification" };
  }
  const bodyCode = extractCodeFromBody(item.content, item.subject);
  if (bodyCode) {
    return { code: bodyCode, codeType: "verification" };
  }

  // 5. 小语种兜底：孤立的 6 位按验证码、8 位按安全码
  const fallback6 = fallbackLoneCode(item, 6);
  if (fallback6) {
    return { code: fallback6, codeType: "verification" };
  }
  const fallback8 = fallbackLoneCode(item, 8);
  if (fallback8) {
    return { code: fallback8, codeType: "security" };
  }

  return null;
}

/**
 * 按到达时间（yich6 的 receivedAt）或 mbox_id / uid 从新到旧排序，
 * 取最新一封带码的邮件——验证码、换绑确认码、删手机号安全码和忘记密码重置码都算，
 * 哪封最新就显示哪封的码，并标明类型，避免拿旧的登录码去填删手机、
 * 或拿旧的安全码去填登录。
 *
 * 只认最近 5 分钟内到达的邮件：超过 5 分钟的旧验证码隐藏不显示
 * （stale=true），页面提示还未来码，避免用户把旧码当新码用。
 * yich8 接口不返回邮件时间，无法判断新旧，只能显示最新一封。
 */
export function analyzeMail(items: MailItem[], now: number = Date.now()): MailAnalysis {
  const timeOf = (item: MailItem): number => {
    const parsed = item.receivedAt ? Date.parse(item.receivedAt) : Number.NaN;
    return Number.isNaN(parsed) ? 0 : parsed;
  };

  const isFresh = (item: MailItem): boolean => {
    if (!item.receivedAt) return true;
    const t = Date.parse(item.receivedAt);
    if (Number.isNaN(t)) return true;
    const age = now - t;
    // 允许 1 分钟时钟偏差（邮件时间略在未来）
    return age <= FRESH_WINDOW_MS && age >= -60 * 1000;
  };

  const sorted = [...items].sort(
    (a, b) => timeOf(b) - timeOf(a) || b.mboxId - a.mboxId
  );
  const fresh = sorted.filter(isFresh);
  const toSummary = (item: MailItem): MailSummary => ({
    mboxId: item.mboxId,
    subject: item.subject,
    sender: item.sender,
    recipient: item.recipient,
    receivedAt: item.receivedAt ?? null,
  });

  const mails = fresh.slice(0, 20).map(toSummary);

  for (const item of fresh) {
    const extracted = extractCodeFromMail(item);
    if (extracted) {
      return {
        status: "code",
        code: extracted.code,
        codeType: extracted.codeType,
        stale: false,
        mail: toSummary(item),
        mails,
      };
    }
  }

  // 5 分钟内没码：看看是不是只有旧码（有旧码也要明确提示已隐藏）
  const stale = sorted.some(
    (item) => !isFresh(item) && extractCodeFromMail(item) !== null
  );

  if (sorted.length > 0) {
    return {
      status: "pending",
      code: null,
      codeType: null,
      stale,
      mail: mails[0] ?? null,
      mails,
    };
  }

  return { status: "empty", code: null, codeType: null, stale: false, mail: null, mails: [] };
}
