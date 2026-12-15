import type { Metadata, Viewport } from "next";
import { AntdRegistry } from "@ant-design/nextjs-registry";
import Providers from "./providers";
import "antd/dist/reset.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "获取muse ai验证码",
  description: "输入邮箱地址，一键读取最新邮件主题中的 muse ai / Meta 登录验证码。",
  applicationName: "获取muse ai验证码",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f6ff",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <head>
        {/*
          首屏关键样式直接内联：外部 CSS 和 antd 的 JS 样式还没到时，
          输入框/按钮/卡片也已经是最终模样，不会先闪一下无样式的原始输入框。
          与 globals.css 中同名规则保持一致，globals 加载后无缝接管。
        */}
        <style
          dangerouslySetInnerHTML={{
            __html: `
              html{background:#f7f6ff;overflow-x:hidden;overflow-x:clip}
              body{margin:0;overflow-x:hidden;overflow-x:clip;max-width:100%;background:#f7f6ff;color:#1c2033;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif}
              .page{min-height:100vh;padding:28px 18px 40px;box-sizing:border-box;overflow-x:clip}
              .shell{max-width:760px;margin:0 auto}
              .hero{text-align:center;padding:8px 0 22px}
              .title{margin:14px 0 0;font-size:32px;line-height:1.2}
              .subtitle{margin:10px 0 0;font-size:14.5px;line-height:1.6;color:#676d82}
              .tutorial-row{display:flex;justify-content:center;gap:10px;margin-top:16px}
              .tutorial-btn{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:9px 16px 9px 13px;border:1px solid rgba(139,92,246,.28);border-radius:999px;background:rgba(255,255,255,.86);color:#4c1d95;font-size:15px;font-weight:700;white-space:nowrap;cursor:pointer}
              .card{border-radius:22px;padding:26px;background:rgba(255,255,255,.84);border:1px solid rgba(255,255,255,.95);box-shadow:0 24px 60px -24px rgba(64,46,142,.35)}
              .search-row{display:flex;gap:12px;align-items:stretch}
              .email-input{display:flex;align-items:center;gap:8px;flex:1 1 auto;min-width:0;height:50px;padding:0 8px 0 14px;box-sizing:border-box;border-radius:13px;background:#f7f7fc;border:1px solid #e6e5f2}
              .email-input input{flex:1 1 auto;min-width:0;height:100%;border:none;outline:none;background:transparent;font:inherit;font-size:15px;color:#1c2033;padding:0;-webkit-appearance:none;appearance:none}
              .fetch-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;flex:0 0 auto;min-width:150px;height:50px;padding:0 22px;border:none;border-radius:13px;color:#fff;font:inherit;font-size:15px;font-weight:600;background:linear-gradient(135deg,#6d5efc,#8b5cf6 52%,#a855f7);cursor:pointer}
              @media (max-width:600px){
                .page{padding:20px 14px 32px}
                .card{padding:18px}
                .search-row{flex-direction:column}
                .fetch-btn{width:100%}
                .tutorial-btn{flex:1 1 0;min-width:0;justify-content:center;min-height:48px;padding:8px 6px;font-size:14px;gap:5px}
                .tutorial-btn-duration{display:none}
                .email-input input{font-size:16px}
              }
            `,
          }}
        />
      </head>
      <body>
        <AntdRegistry>
          <Providers>{children}</Providers>
        </AntdRegistry>
      </body>
    </html>
  );
}
