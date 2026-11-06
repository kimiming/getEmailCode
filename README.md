# 获取muse ai验证码

基于 **Next.js 14（App Router）+ Ant Design 5** 的验证码获取页面，可直接部署到 **Vercel**。

输入邮箱地址 → 点击「获取验证码」→ 服务端读取邮箱 → 从邮件主题中提取最新验证码并展示。

## 功能

- 一个输入框 + 一个获取按钮，界面使用 Ant Design 组件
- 支持完整邮箱，也支持只填前缀（自动补全 `@yich8.com`）
- 服务端代理请求 HTTP 邮箱接口，避免 Vercel（HTTPS）下的混合内容拦截
- 从邮件**主题**中提取验证码，例如：
  - 来码：`Use code 744487 to log in` → `744487`
  - 未来码：`Your confirmation code for Meta Account email change` → 提示「暂未收到登录验证码」
- 展示验证码、邮件主题、发件人、收件人、`mbox_id`、获取时间，以及最近邮件列表
- 验证码一键复制、本机记住上次输入的邮箱
- 响应式布局，适配手机端

## 为什么需要服务端接口

目标邮箱接口是 `http://mail.yich8.com/...`，而 Vercel 部署后页面是 HTTPS。浏览器会以混合内容（Mixed Content）为由拦截 HTTP 请求，因此本项目通过 `app/api/code` 在**服务端**请求邮箱接口，只把解析后的结果返回给页面，密码不会暴露给浏览器。

## 本地运行

```bash
npm install
npm run dev
```

打开 <http://localhost:3000>。

生产构建：

```bash
npm run build
npm run start
```

## 部署到 Vercel

### 方式一：GitHub 导入（推荐）

1. 将项目推送到 GitHub 仓库；
2. 打开 Vercel → **Add New… → Project**，选择该仓库；
3. Framework Preset 会自动识别为 **Next.js**，无需修改构建命令；
4. 点击 **Deploy**；
5. 如需修改邮箱配置，在 **Settings → Environment Variables** 添加下表中的变量，然后重新部署。

### 方式二：Vercel CLI

```bash
npm i -g vercel
vercel
vercel --prod
```

## 环境变量（可选）

默认值已经内置，不配置也能直接运行。正式部署时建议把密码、密钥放到 Vercel 环境变量中，不要留在仓库里。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `MAIL_API_BASE` | `http://mail.yich8.com/api/controller.php` | 邮箱接口地址 |
| `MAIL_IMAP_KEY` | `imap_hehe6688hdhd985` | 接口密钥 |
| `MAIL_IMAP_IP` | `127.0.0.1` | 接口内部使用的 IMAP 地址 |
| `MAIL_PORT` | `143` | 接口内部使用的 IMAP 端口 |
| `MAIL_PASSWORD` | `Aa123456` | 邮箱密码 |
| `MAIL_DOMAIN` | `yich8.com` | 只输入前缀时自动补全的域名 |
| `MAIL_DELETE` | `0` | 读取后是否删除邮件：`0` 不删除，`1` 删除 |

本地开发时可复制 `.env.example` 为 `.env.local` 后修改。

## 解析规则

1. 以 `mbox_id：` 为分隔符拆分邮件，读取每封邮件的 `主题`、`发件人`、`收件人`、`内容`；
2. 按 `mbox_id` 从大到小排序（数值越大越新）；
3. 只有主题匹配 `Use code (\d{4,8}) to log in` 的邮件才算「来码」，取其中最新的一封；
4. 如果最大 `mbox_id` 的邮件是 `Your confirmation code for Meta Account email change`，说明还没来码，页面提示稍后重试；
5. 没有匹配到验证码时，页面会显示最新一封邮件的主题，方便判断当前状态。

接口兼容纯文本和 JSON 两种响应格式，并带有 UTF-8 / GBK 编码兜底。

## API

`GET /api/code?email=9287iz6maol@yich8.com`

成功响应示例：

```json
{
  "ok": true,
  "account": "9287iz6maol@yich8.com",
  "status": "code",
  "code": "744487",
  "mail": {
    "mboxId": 2,
    "subject": "Use code 744487 to log in",
    "sender": "notification@email.meta.com",
    "recipient": "9287iz6maol@yich8.com"
  },
  "mails": [
    {
      "mboxId": 2,
      "subject": "Use code 744487 to log in",
      "sender": "notification@email.meta.com",
      "recipient": "9287iz6maol@yich8.com"
    }
  ],
  "fetchedAt": "2026-11-06T09:30:00.000Z"
}
```

`status` 取值：

- `code`：已获取验证码
- `pending`：有邮件，但没有登录验证码（还没来码）
- `empty`：邮箱里没有邮件

失败响应：

```json
{ "ok": false, "error": "未找到该邮箱或邮箱暂时无法登录，请检查邮箱地址后重试" }
```

## 安全说明

- 邮箱密码和接口密钥只会在服务端使用，不会发送到浏览器；
- 请不要把 `.env.local` 提交到 Git；
- 公网部署后，任何访问者都可以通过该页面查询 `yich8.com` 域名下任意邮箱的邮件主题。若不希望如此，可以在 `app/api/code/route.ts` 中增加访问口令、邮箱白名单或限流；
- 页面已设置 `robots: noindex`，避免被搜索引擎收录。

## 目录结构

```
app/
  api/code/route.ts   # 服务端读取邮箱并解析验证码
  globals.css         # 页面样式
  icon.svg            # 网站图标
  layout.tsx          # 根布局与 metadata
  page.tsx            # 页面 UI（Ant Design）
  providers.tsx       # Ant Design 主题 / 中文语言包
lib/
  mail.ts             # 邮件响应解析与验证码提取
  types.ts            # 前后端共享类型
```
