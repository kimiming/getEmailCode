"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, App as AntdApp, Button, Card, Input, Spin, Tag } from "antd";
import type { InputRef } from "antd";
import {
  CheckCircleFilled,
  ClockCircleOutlined,
  CopyOutlined,
  KeyOutlined,
  MailOutlined,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import type { CodeResponse, MailSummary } from "@/lib/types";

type SuccessData = Extract<CodeResponse, { ok: true }>;
type ViewState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "success"; data: SuccessData };

const EMAIL_STORAGE_KEY = "muse-code-email";

function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function MailList({ mails }: { mails: MailSummary[] }) {
  return (
    <div className="mail-list">
      <div className="mail-list-title">最近邮件</div>
      <ul>
        {mails.slice(0, 6).map((mail) => (
          <li key={`${mail.mboxId}-${mail.subject}`}>
            <Tag bordered={false} className="mail-id">
              #{mail.mboxId}
            </Tag>
            <span className="mail-subject" title={mail.subject}>
              {mail.subject || "（无主题）"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function HomePage() {
  const { message } = AntdApp.useApp();
  const inputRef = useRef<InputRef>(null);
  const [email, setEmail] = useState("");
  const [view, setView] = useState<ViewState>({ kind: "idle" });

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(EMAIL_STORAGE_KEY);
      if (saved) setEmail(saved);
    } catch {
      // 隐私模式下 localStorage 可能不可用，忽略即可
    }

    if (window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
  }, []);

  const copyCode = useCallback(
    async (code: string) => {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(code);
        } else {
          const textarea = document.createElement("textarea");
          textarea.value = code;
          textarea.style.position = "fixed";
          textarea.style.opacity = "0";
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand("copy");
          document.body.removeChild(textarea);
        }
        message.success("验证码已复制");
      } catch {
        message.warning("复制失败，请手动选择验证码");
      }
    },
    [message]
  );

  const handleFetch = useCallback(async () => {
    if (view.kind === "loading") return;

    const value = email.trim();
    if (!value) {
      message.warning("请先输入邮箱地址");
      inputRef.current?.focus();
      return;
    }

    const isFullEmail = value.includes("@");
    const looksValid = isFullEmail
      ? /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value)
      : /^[A-Za-z0-9._%+-]+$/.test(value);

    if (!looksValid) {
      message.warning(isFullEmail ? "邮箱格式看起来不正确" : "邮箱前缀格式不正确");
      return;
    }

    try {
      window.localStorage.setItem(EMAIL_STORAGE_KEY, value);
    } catch {
      // 忽略存储失败
    }

    setView({ kind: "loading" });

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30_000);

    try {
      const response = await fetch(`/api/code?email=${encodeURIComponent(value)}`, {
        cache: "no-store",
        signal: controller.signal,
      });

      let payload: CodeResponse | null = null;
      try {
        payload = (await response.json()) as CodeResponse;
      } catch {
        payload = null;
      }

      if (!payload) {
        setView({ kind: "error", message: "服务返回异常，请稍后重试" });
        return;
      }

      if (!payload.ok) {
        setView({ kind: "error", message: payload.error || "获取失败，请稍后重试" });
        return;
      }

      setView({ kind: "success", data: payload });
    } catch (error) {
      const aborted = error instanceof DOMException && error.name === "AbortError";
      setView({
        kind: "error",
        message: aborted ? "请求超时，请稍后重试" : "网络异常，请检查网络后重试",
      });
    } finally {
      window.clearTimeout(timer);
    }
  }, [email, message, view.kind]);

  const loading = view.kind === "loading";

  const renderResult = () => {
    if (view.kind === "loading") {
      return (
        <div className="placeholder loading">
          <Spin size="large" />
          <p>正在连接邮箱…</p>
          <span>通常只需要几秒钟</span>
        </div>
      );
    }

    if (view.kind === "error") {
      return (
        <Alert
          className="result-alert"
          type="error"
          showIcon
          message="获取失败"
          description={view.message}
        />
      );
    }

    if (view.kind === "success") {
      const { data } = view;

      if (data.status === "code" && data.code) {
        return (
          <>
            <div className="code-panel" key={`${data.mail?.mboxId ?? 0}-${data.code}`}>
              <div className="code-head">
                <span className="code-badge">
                  <CheckCircleFilled /> 已获取验证码
                </span>
                {data.mail && <Tag className="mbox-tag">mbox_id {data.mail.mboxId}</Tag>}
              </div>

              <div className="code-value">{data.code}</div>

              <div className="code-actions">
                <Button icon={<CopyOutlined />} onClick={() => copyCode(data.code as string)}>
                  复制验证码
                </Button>
              </div>

              {data.mail && (
                <div className="meta-grid">
                  <div className="meta-item">
                    <span>邮件主题</span>
                    <p>{data.mail.subject}</p>
                  </div>
                  <div className="meta-item">
                    <span>发件人</span>
                    <p>{data.mail.sender || "—"}</p>
                  </div>
                  <div className="meta-item">
                    <span>收件人</span>
                    <p>{data.mail.recipient || data.account}</p>
                  </div>
                  <div className="meta-item">
                    <span>获取时间</span>
                    <p>{formatTime(data.fetchedAt)}</p>
                  </div>
                </div>
              )}
            </div>

            {data.mails.length > 1 && <MailList mails={data.mails} />}
          </>
        );
      }

      if (data.status === "pending") {
        return (
          <>
            <Alert
              className="result-alert"
              type="warning"
              showIcon
              icon={<ClockCircleOutlined />}
              message="暂未收到登录验证码"
              description="邮箱连接正常，但还没有找到登录验证码邮件，请稍等几秒后再试。"
            />

            {data.mail && (
              <div className="latest-mail">
                <span>最新邮件</span>
                <Tag className="mbox-tag">mbox_id {data.mail.mboxId}</Tag>
                <span className="latest-subject">{data.mail.subject || "（无主题）"}</span>
              </div>
            )}

            {data.mails.length > 1 && <MailList mails={data.mails} />}
          </>
        );
      }

      return (
        <Alert
          className="result-alert"
          type="info"
          showIcon
          message="该邮箱暂无邮件"
          description="请确认邮箱地址是否正确；如果刚刚注册，请先完成注册流程后再获取验证码。"
        />
      );
    }

    return (
      <div className="placeholder">
        <MailOutlined />
        <p>输入邮箱，获取最新验证码</p>
        <span>验证码会显示在这里</span>
      </div>
    );
  };

  return (
    <div className="page">
      <main className="shell">
        <header className="hero">
          <div className="eyebrow">
            <span className="dot" />
            MUSE AI · 验证码助手
          </div>

          <div className="logo" aria-hidden>
            <KeyOutlined />
          </div>

          <h1 className="title">获取muse ai验证码</h1>
          <p className="subtitle">输入邮箱地址，自动识别多语言邮件主题中的登录验证码</p>
        </header>

        <Card className="card" bordered={false}>
          <div className="search-row">
            <Input
              ref={inputRef}
              size="large"
              className="email-input"
              prefix={<MailOutlined className="input-icon" />}
              placeholder="请输入邮箱地址，例如 9287iz6maol@yich8.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              onPressEnter={handleFetch}
              allowClear
              maxLength={120}
              autoComplete="email"
              spellCheck={false}
              aria-label="邮箱地址"
            />

            <Button
              type="primary"
              size="large"
              className="fetch-btn"
              loading={loading}
              onClick={handleFetch}
              icon={!loading ? <SafetyCertificateOutlined /> : undefined}
            >
              {loading ? "获取中" : "获取验证码"}
            </Button>
          </div>

          <p className="hint">支持完整邮箱或前缀（自动补全 @yich8.com），可识别中 / 英 / 越南 / 日 / 韩 / 俄 / 阿等多语言验证码</p>

          <div className="result-area">{renderResult()}</div>
        </Card>

        <p className="footer">验证码在服务端读取，仅提取邮件主题 · 不会删除邮件</p>
      </main>
    </div>
  );
}
