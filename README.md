# 获取muse ai验证码

基于 **Next.js 14（App Router）+ Ant Design 5** 的验证码获取页面，可直接部署到 **Vercel**。

yich8 输入邮箱、yich6 粘贴 `邮箱----api` 整行 → 点击「获取验证码」→ 服务端读取邮箱 → 从邮件主题（没有码时读正文）中提取最新 6 位验证码、换绑邮箱 6 位确认码、删手机号 8 位安全码或忘记密码 8 位重置码并展示（标明类型），自动适配多语言邮件。

## 功能

- 一个输入框 + 一个获取按钮，界面使用 Ant Design 组件；标题下方并排两个视频教程入口：「使用视频教程」（30 秒，`public/tutorial.mp4`）和「换密码换邮箱教程」（1 分钟，`public/tutorial-password.mp4`），点击弹窗播放，移动端自适应，视频下方附文字步骤。输入框/按钮/卡片为原生元素 + 内联首屏关键样式，页面打开时不会闪无样式的原始输入框
- **yich8 老号**：密码固定，支持完整邮箱，也支持只填前缀（自动补全 `@yich8.com`）
- **yich5 / yich6 / yich7 / yich8 新号（随机密码）**：每个邮箱有独立凭证，粘贴整行 `邮箱----api链接`（也支持只粘贴 api 链接、`邮箱----key/token/密码`）。只填邮箱会提示补上 api，不会误查。服务端只认白名单主机+路径并重拼链接：yich6 `yich6.com/api/mail`、yich7 `code.yich7.com/otp/c`（含 IP 形式，统一取 `format=full`）、yich5 `141.11.92.91:8080/api/mail/<uuid>`（HTML 邮件页）、yich8 `mail.yich8.com/api/controller.php` imap_read
- **只显示最近 5 分钟内的最新验证码**：yich6/yich7 按邮件时间判断，超过 5 分钟的旧码隐藏不显示，页面统一提示「还未来码」（有旧码时会说明旧码已隐藏），避免用户误用旧码；不展示旧邮件列表。yich5/yich8 接口不返回可靠邮件时间，无法判断新旧，显示最新一封
- 输入邮箱与 api 链接中的 `mail` 不一致时，页面会明确提示实际读取的是链接里的邮箱，避免粘错行还以为是自己的码
- 服务端代理请求邮箱接口，避免 Vercel（HTTPS）下的混合内容拦截；yich6 的 key 通过 POST 发送，不会出现在网址和浏览器历史里
- yich6 接口超时或返回 502 时服务端自动重试（只读请求），并明确报错，不会把接口故障误报成「没有邮件」
- 从邮件**主题**中提取验证码，主题没有码时自动读**正文**（yich6 常见形式：主题「为你的新 Meta 账户验证邮箱」、码在 `bodyPreview` 里），自动识别多语言，例如：
  - 英文：`Use code 744487 to log in` → `744487`
  - 越南语：`Dùng mã 691874 để đăng nhập` → `691874`
  - 中文：`登录验证码：888888` → `888888`
  - 未来码：`Your confirmation code for Meta Account email change` → 提示「暂未收到登录验证码」
- 支持英语、越南语、西班牙语、葡萄牙语、法语、德语、意大利语、俄语、阿拉伯语、日语、韩语、中文、泰语、土耳其语、印尼语、印地语等 20+ 种语言的常见写法
- 支持阿拉伯-印度数字、天城文数字、泰文数字、全角数字等，自动转成 0-9
- 展示验证码、邮箱类型（yich8 / yich6）、邮件主题、发件人、收件人、`mbox_id` / `uid`、邮件时间、获取时间，以及最近邮件列表
- 验证码一键复制
- 响应式布局，适配手机端

## 为什么需要服务端接口

yich8 邮箱接口是 `http://mail.yich8.com/...`，而 Vercel 部署后页面是 HTTPS，浏览器会以混合内容（Mixed Content）为由拦截 HTTP 请求；yich6 的 api 链接里带每个邮箱独立的 key，也不适合在浏览器里直接请求。因此本项目通过 `app/api/code` 在**服务端**请求邮箱接口，只把解析后的结果返回给页面。服务端只提取 yich6 链接中的 `mail` / `key` 并重拼链接（固定 `top=10&full=1`，避免最新一封不是验证码邮件时漏码），不会请求用户粘贴的任意网址。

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

## 多语言识别

提取逻辑不依赖固定英文句式：

1. 对邮件主题做统一归一化：非 ASCII 数字转成 0-9、转小写、去掉重音与组合符号，因此 `Dùng mã`、`DUNG MA`、`dùng mã` 都能识别；
2. 提取主题中独立的 4-8 位数字。大多数验证码邮件主题里只有一个数字，此时直接作为验证码，不依赖具体语言（没有验证码 / 登录关键词时，会排除 1900-2099 的年份，避免把日期当成验证码）；
3. 主题里有多个数字时，用多语言关键词（验证码 / 登录）计算距离并打分，优先选择离关键词更近、且为 6 位的数字；
4. 注册 / 换邮箱确认类主题（如 `Your confirmation code for Meta Account email change`，且不含登录字样）不会当作登录验证码；
5. 主题里没有码时，再从正文提取：紧挨着「安全码 / security code」关键词的 8 位数字是删手机号的安全码（如 `Your security code is: 78035364`，yich8 在邮件内容里、yich6 在 `bodyPreview` 里），重置/忘记密码语境下紧挨着「确认码 / confirmation code」关键词的 8 位数字是忘记密码重置码（如主题 `Tu solicitud de restablecimiento de contraseña`、正文 `Código de confirmación 89351258`，yich8 的 HTML 正文会先去标签），邮箱变更语境或紧挨着「确认码 / confirmation code」关键词的 6 位数字是换绑确认码（如主题 `Your confirmation code for Meta Account email change`、正文 `Confirmation code: 226376`；注册新账户的验证邮件仍按验证码），紧挨着「验证码 / 登录」关键词的 6 位数字是验证码。按邮件新旧取最新一封带码的邮件，响应带 `codeType`（`verification` / `confirmation` / `security` / `password_reset`），页面分别显示「已获取验证码」/「已获取6位确认码（换绑邮箱）」/「已获取8位安全码（删手机号）」/「已获取8位重置码（忘记密码）」；
6. 没有匹配到验证码时，页面提示「暂未收到验证码」，并显示最新一封邮件的主题，方便判断状态。

常见语言示例：

| 语言 | 邮件主题示例 | 提取结果 |
| --- | --- | --- |
| 英文 | `Use code 744487 to log in` | `744487` |
| 越南语 | `Dùng mã 691874 để đăng nhập` | `691874` |
| 西班牙语 | `Usa el código 123456 para iniciar sesión` | `123456` |
| 法语 | `Utilisez le code 112233 pour vous connecter` | `112233` |
| 德语 | `Verwende den Code 445566, um dich anzumelden` | `445566` |
| 俄语 | `Используйте код 987654 для входа` | `987654` |
| 阿拉伯语 | `استخدم الرمز ١٢٣٤٥٦ لتسجيل الدخول` | `123456` |
| 日语 | `コード 246810 を使用してログインしてください` | `246810` |
| 韩语 | `로그인하려면 코드 135790을 사용하세요` | `135790` |
| 中文 | `登录验证码：888888` | `888888` |
| 泰语 | `ใช้รหัส 555555 เพื่อเข้าสู่ระบบ` | `555555` |
| 印地语 | `लॉग इन करने के लिए कोड 999999 का उपयोग करें` | `999999` |

接口兼容纯文本和 JSON 两种响应格式，并带有 UTF-8 / GBK 编码兜底。

## API

页面走 POST，yich6 的 key 不进网址：

```http
POST /api/code
Content-Type: application/json

{"input": "9287iz6maol@yich8.com"}
{"input": "abc@yich6.com----https://yich6.com/api/mail?domain=yich6.com&mail=abc%40yich6.com&top=1&full=1&key=xxxx"}
```

旧的 `GET /api/code?email=9287iz6maol@yich8.com` 仍然兼容（yich8）。

成功响应示例：

```json
{
  "ok": true,
  "account": "9287iz6maol@yich8.com",
  "provider": "yich8",
  "status": "code",
  "code": "744487",
  "codeType": "verification",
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
- `pending`：有邮件，但没有验证码（还没来码）
- `empty`：还没有收到发给这个邮箱的邮件

输入邮箱与 yich6 api 链接中的邮箱不一致时，响应会带 `warning` 字段说明实际读取的邮箱。

失败响应：

```json
{ "ok": false, "error": "未找到该邮箱或邮箱暂时无法登录，请检查邮箱地址后重试" }
```

## 安全说明

- yich8 邮箱密码和接口密钥只会在服务端使用，不会发送到浏览器；
- yich6 的 key 由用户粘贴、经 POST 发到服务端读取，不拼在网址里，服务端不记录上游链接；只允许 `https://yich6.com/api/mail`，粘贴其它网址会被拒绝；
- 请不要把 `.env.local` 提交到 Git，也不要把带 key 的 yich6 整行发给不信任的人——拿到整行就能读这个邮箱的邮件；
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
  input.ts            # 输入解析：yich8 邮箱 / yich6 邮箱----api
  mail.ts             # 邮件响应解析与多语言验证码提取（主题 + 正文）
  types.ts            # 前后端共享类型
```
