export type MailProvider = "yich5" | "yich6" | "yich7" | "yich8";

export type MailSummary = {
  mboxId: number;
  subject: string;
  sender: string;
  recipient: string;
  /** 邮件到达时间（ISO 字符串），接口不提供时为 null */
  receivedAt?: string | null;
};

export type CodeStatus = "code" | "pending" | "empty";

/**
 * verification = 6 位登录/注册验证码；
 * confirmation = 换绑邮箱的 6 位确认码；
 * security = 删手机号的 8 位安全码；
 * password_reset = 忘记密码的 8 位重置码
 */
export type CodeType = "verification" | "confirmation" | "security" | "password_reset";

export type CodeSuccess = {
  ok: true;
  account: string;
  provider: MailProvider;
  status: CodeStatus;
  code: string | null;
  codeType: CodeType | null;
  /** 邮箱里有验证码邮件，但已超过 5 分钟，被隐藏不显示（避免误用旧码） */
  stale?: boolean;
  mail: MailSummary | null;
  mails: MailSummary[];
  fetchedAt: string;
  /** 例如输入邮箱与 yich6 api 链接中的邮箱不一致时，提示实际读取的是哪个邮箱 */
  warning?: string;
};

export type CodeFailure = {
  ok: false;
  error: string;
};

export type CodeResponse = CodeSuccess | CodeFailure;
