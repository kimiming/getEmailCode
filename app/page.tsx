"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, App as AntdApp, Button, Modal, Spin, Tag } from "antd";
import {
  CheckCircleFilled,
  CopyOutlined,
  KeyOutlined,
  MailOutlined,
  PlayCircleFilled,
  SafetyCertificateOutlined,
} from "@ant-design/icons";
import type { CodeResponse } from "@/lib/types";

type SuccessData = Extract<CodeResponse, { ok: true }>;
type ViewState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "error"; message: string }
  | { kind: "success"; data: SuccessData };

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

type TutorialKey = "usage" | "password";

const TUTORIALS: Record<
  TutorialKey,
  { title: string; src: string; poster: string; steps: string[] }
> = {
  usage: {
    title: "使用视频教程",
    src: "/tutorial.mp4",
    poster: "/tutorial-poster.jpg",
    steps: [
      "打开 Muse，输入购买的邮箱，点「Continue」发送验证码",
      "回到本页，粘贴卖家给的「邮箱----api」整行，点「获取验证码」",
      "复制 6 位验证码，回到 Muse 输入即可登录",
    ],
  },
  password: {
    title: "换密码换邮箱视频教程",
    src: "/tutorial-password.mp4",
    poster: "/tutorial-password-poster.jpg",
    steps: [
      "先改密码：设置 → Meta 账户 → 登录与安全 → 更改密码 → 忘记密码",
      "输入购买的邮箱，回到本页获取 8 位重置码，设置自己的新密码",
      "再换邮箱：联系信息 → 添加邮箱，输入自己的邮箱，获取 6 位确认码",
      "最后删除旧邮箱，只保留自己的邮箱",
    ],
  },
};

export default function HomePage() {
  const { message } = AntdApp.useApp();
  const inputRef = useRef<HTMLInputElement>(null);
  const tutorialVideoRef = useRef<HTMLVideoElement>(null);
  const [inputValue, setInputValue] = useState("");
  const [view, setView] = useState<ViewState>({ kind: "idle" });
  const [tutorial, setTutorial] = useState<TutorialKey | null>(null);

  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) {
      inputRef.current?.focus();
    }
  }, []);

  useEffect(() => {
    if (tutorial) {
      // 点击入口打开弹窗后直接播放；个别浏览器拦截自动播放时，
      // 用户点视频上的播放按钮即可，封面和控制条都已就绪
      tutorialVideoRef.current?.play().catch(() => undefined);
    }
  }, [tutorial]);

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

    const value =
      inputValue
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find(Boolean) ?? "";
    if (!value) {
      message.warning("请先输入邮箱地址");
      inputRef.current?.focus();
      return;
    }

    // yich6：整行 邮箱----api / 邮箱----key，或只粘贴 api 链接
    const isYich6Line = /-{4,}/.test(value) || /^https?:\/\//i.test(value);
    if (isYich6Line) {
      const looksLikeYich6 =
        /yich6\.com\/api\/mail/i.test(value) ||
        /^[A-Za-z0-9._%+-]+@yich6\.com-{4,}[A-Za-z0-9][A-Za-z0-9_-]{7,127}$/i.test(value) ||
        /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}-{4,}\S+$/.test(value);
      if (!looksLikeYich6) {
        message.warning("yich6 请粘贴完整的邮箱----api 整行，不要截断链接");
        return;
      }
    } else if (/@yich6\.com$/i.test(value)) {
      // yich6 每个邮箱有独立 key，只填邮箱取不到码
      message.warning("yich6 只填邮箱取不到码，请粘贴邮箱----api 整行");
      return;
    } else {
      const isFullEmail = value.includes("@");
      const looksValid = isFullEmail
        ? /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value)
        : /^[A-Za-z0-9._%+-]+$/.test(value);

      if (!looksValid) {
        message.warning(isFullEmail ? "邮箱格式看起来不正确" : "邮箱前缀格式不正确");
        return;
      }
    }

    setView({ kind: "loading" });

    const controller = new AbortController();
    // yich6 接口慢时服务端会自动重试，页面多等一会儿
    const timer = window.setTimeout(() => controller.abort(), 70_000);

    try {
      // 走 POST，yich6 api 链接里的 key 不会出现在网址和浏览器历史里
      const response = await fetch("/api/code", {
        method: "POST",
        cache: "no-store",
        signal: controller.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input: value }),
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
  }, [inputValue, message, view.kind]);

  const loading = view.kind === "loading";

  const renderResult = () => {
    if (view.kind === "loading") {
      return (
        <div className="placeholder loading">
          <Spin size="large" />
          <p>正在连接邮箱…</p>
          <span>yich6 接口较慢时可能需要十几秒，会自动重试</span>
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
      const idLabel = data.provider === "yich6" ? "uid" : "mbox_id";
      const warningAlert = data.warning ? (
        <Alert className="result-alert warning-alert" type="warning" showIcon message={data.warning} />
      ) : null;

      if (data.status === "code" && data.code) {
        return (
          <>
            {warningAlert}
            <div className="code-panel" key={`${data.mail?.mboxId ?? 0}-${data.code}`}>
              <div className="code-head">
                <span className="code-badge">
                  <CheckCircleFilled />{" "}
                  {data.codeType === "password_reset"
                    ? "已获取8位重置码（忘记密码）"
                    : data.codeType === "security"
                      ? "已获取8位安全码（删手机号）"
                      : data.codeType === "confirmation"
                        ? "已获取6位确认码（换绑邮箱）"
                        : "已获取验证码"}
                </span>
                <span className="code-tags">
                  <Tag className="mbox-tag">{data.provider}</Tag>
                  {data.mail && (
                    <Tag className="mbox-tag">
                      {idLabel} {data.mail.mboxId}
                    </Tag>
                  )}
                </span>
              </div>

              <div className={data.code.length > 6 ? "code-value code-value--long" : "code-value"}>{data.code}</div>

              <div className="code-actions">
                <Button icon={<CopyOutlined />} onClick={() => copyCode(data.code as string)}>
                  {data.codeType === "password_reset"
                    ? "复制重置码"
                    : data.codeType === "security"
                      ? "复制安全码"
                      : data.codeType === "confirmation"
                        ? "复制确认码"
                        : "复制验证码"}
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
                  {data.mail.receivedAt && (
                    <div className="meta-item">
                      <span>邮件时间</span>
                      <p>{formatTime(data.mail.receivedAt)}</p>
                    </div>
                  )}
                  <div className="meta-item">
                    <span>获取时间</span>
                    <p>{formatTime(data.fetchedAt)}</p>
                  </div>
                </div>
              )}
            </div>

          </>
        );
      }

      // pending / empty 统一显示「还未来码」，不展示旧邮件，避免误用旧验证码
      return (
        <>
          {warningAlert}
          <div className="pending-panel">
            <div className="pending-title">还未来码</div>
            <p className="pending-desc">
              {data.stale
                ? "5 分钟内没有收到新验证码，旧验证码已隐藏，不要用旧码。请先在 Muse 里重新发送，稍等几秒再点获取。"
                : "5 分钟内还没有收到新验证码。请先在 Muse 里发送或重新发送，稍等几秒再点获取。"}
            </p>
            <p className="pending-account">
              {data.account} · {formatTime(data.fetchedAt)} 查询
            </p>
          </div>
        </>
      );
    }

    return (
      <div className="placeholder">
        <MailOutlined />
        <p>yich8 输入邮箱，yich6 粘贴邮箱----api</p>
        <span>最新验证码会显示在这里</span>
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
          <p className="subtitle">yich8 输入邮箱，yich6 粘贴邮箱----api，一键获取最新验证码</p>

          <div className="tutorial-row">
            <button
              type="button"
              className="tutorial-btn"
              onClick={() => setTutorial("usage")}
              aria-haspopup="dialog"
            >
              <PlayCircleFilled className="tutorial-btn-icon" />
              <span>使用视频教程</span>
              <span className="tutorial-btn-duration">30秒</span>
            </button>
            <button
              type="button"
              className="tutorial-btn"
              onClick={() => setTutorial("password")}
              aria-haspopup="dialog"
            >
              <PlayCircleFilled className="tutorial-btn-icon" />
              <span>换密码换邮箱教程</span>
              <span className="tutorial-btn-duration">1分钟</span>
            </button>
          </div>
        </header>

        <div className="card">
          <div className="search-row">
            <div className="email-input">
              <MailOutlined className="input-icon" aria-hidden />
              <input
                ref={inputRef}
                type="text"
                inputMode="email"
                enterKeyHint="search"
                placeholder="yich8 填邮箱；yich6 粘贴邮箱----api 整行"
                value={inputValue}
                onChange={(event) => setInputValue(event.target.value)}
                onPaste={(event) => {
                  // 粘贴多行时只保留第一行，避免几行拼在一起
                  const text = event.clipboardData.getData("text");
                  if (text.includes("\n")) {
                    event.preventDefault();
                    setInputValue(
                      text
                        .split(/\r?\n/)
                        .map((line) => line.trim())
                        .find(Boolean) ?? ""
                    );
                  }
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") handleFetch();
                }}
                maxLength={800}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label="邮箱地址或 yich6 邮箱 api"
              />
              {inputValue && (
                <button
                  type="button"
                  className="input-clear"
                  aria-label="清空输入"
                  onClick={() => {
                    setInputValue("");
                    inputRef.current?.focus();
                  }}
                >
                  ×
                </button>
              )}
            </div>

            <button
              type="button"
              className="fetch-btn"
              disabled={loading}
              onClick={handleFetch}
            >
              {loading ? (
                <>
                  <span className="fetch-spinner" aria-hidden />
                  获取中
                </>
              ) : (
                <>
                  <SafetyCertificateOutlined aria-hidden />
                  获取验证码
                </>
              )}
            </button>
          </div>

          <p className="hint">
            yich8 填邮箱或前缀；yich6 粘贴「邮箱----api」整行。只显示 5 分钟内的最新验证码，旧码不会显示。
          </p>

          <div className="result-area">{renderResult()}</div>
        </div>

        <p className="footer">验证码在服务端读取，yich6 的 key 不会拼在网址里 · 不会删除邮件</p>
      </main>

      <Modal
        title={tutorial ? TUTORIALS[tutorial].title : ""}
        open={tutorial !== null}
        onCancel={() => setTutorial(null)}
        footer={null}
        centered
        destroyOnClose
        width={400}
        className="tutorial-modal"
        maskClosable
      >
        {tutorial && (
          <>
            <video
              key={tutorial}
              ref={tutorialVideoRef}
              className="tutorial-video"
              src={TUTORIALS[tutorial].src}
              poster={TUTORIALS[tutorial].poster}
              controls
              autoPlay
              playsInline
              preload="metadata"
            />
            <ol className="tutorial-steps">
              {TUTORIALS[tutorial].steps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
          </>
        )}
      </Modal>
    </div>
  );
}
