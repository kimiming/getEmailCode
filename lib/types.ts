export type MailSummary = {
  mboxId: number;
  subject: string;
  sender: string;
  recipient: string;
};

export type CodeStatus = "code" | "pending" | "empty";

export type CodeSuccess = {
  ok: true;
  account: string;
  status: CodeStatus;
  code: string | null;
  mail: MailSummary | null;
  mails: MailSummary[];
  fetchedAt: string;
};

export type CodeFailure = {
  ok: false;
  error: string;
};

export type CodeResponse = CodeSuccess | CodeFailure;
