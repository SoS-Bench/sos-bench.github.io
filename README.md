# SoS-Bench 加密进度站

## 架构与目录

原站是四个纯静态 HTML 页面，使用 CSS 和原生 JavaScript，资料为三个 PDF。内容直接写在 HTML/PDF 中，没有数据库或构建流程。原 Pages 从 main 分支根目录发布。

现在使用 Node.js 22+ 本机构建，所有原页面、脚本、样式、SVG 和 PDF 一起加密。发布端只含登录壳、认证程序、密钥封装清单和密文。

- protected/ 保存原站全部文件，只能放在本机或私有源码仓，已加入 .gitignore。
- auth.users.local.json 为本地账号配置，已忽略，构建时设置权限 0600。
- auth.users.example.json 为配置示例。
- public/ 为公开登录壳和 Web Crypto 程序。
- scripts/build.mjs 为加密构建，scripts/auth.test.mjs 为验证。
- dist/ 为最终发布产物，已忽略。

## 账号配置

首次部署生成初始账号及随机 32 字符密码，保存在本机 auth.users.local.json。请用本地编辑器查看和修改，避免将凭据打印到终端、聊天或 CI 日志。

自行安装时将 auth.users.example.json 复制为 auth.users.local.json，替换示例值。配置格式为

    {"users":[{"username":"your-name","password":"replace-this-with-a-long-random-password"}]}

用户名经 NFKC、去除首尾空格和小写转换后匹配。密码按原文区分大小写，至少 16 字符，建议每个账号使用独立随机强密码。增删 users 记录即可增删账号，修改 password 即可换密。每次变更必须重新构建并发布整个 dist。

构建每次生成新随机 AES-256-GCM DEK。每个账号使用独立随机盐和 600,000 次 PBKDF2-SHA256 派生 KEK，再以 AES-GCM 封装同一个 DEK。清单仅保存加盐用户名标识、KDF 参数和密钥封装。封装与内容用随机 buildId 绑定，新构建会使旧会话失效。

## 构建与本地预览

无需安装 npm 依赖。安装 Node.js 22+ 后运行

    npm run build
    npm test
    npm run preview

本机若只有 Node 可执行文件，也可以依次运行 node scripts/build.mjs、node --test scripts/*.test.mjs，以及 python3 -m http.server 8135 --bind 127.0.0.1 --directory dist。

打开 http://127.0.0.1:8135 。预览服务器必须仅指向 dist，避免通过 HTTP 暴露 protected 和账号文件。生产环境使用 HTTPS。当前组织站按根路径 https://sos-bench.github.io/ 配置。

登录后在同一标签页内恢复原页面、目录、里程碑展开与 PDF 下载。会话密钥仅存 sessionStorage，密码不写入浏览器存储。刷新无需重输，退出后清除会话、移除阅读框架内容并撤销 Blob URL。新开独立标签页需要登录。浏览器的恢复关闭标签页或恢复会话功能可能恢复 sessionStorage。

## GitHub Pages 部署

沿用 Settings → Pages → Deploy from a branch → main → / (root)。

原文和账号仅保存在本机或私有源码仓。公开发布仓只接收 dist 内容及公开构建工具。公开仓可以保留 public/、scripts/、package.json、示例和说明，它们不含解密密钥。

推荐在单独的发布仓 checkout 中更新。构建后删除旧网站 HTML、PDF、documents 等原文资产，再复制 dist 的全部内容到根目录并提交推送。不得仅覆盖首页而保留旧资料 URL。发布根目录不得出现 protected/、原始 PDF 或 auth.users.local.json。.gitignore 对已跟踪文件无效，需要明确从发布树移除。

也可在私有源码仓通过 CI 构建，将账号 JSON 从 GitHub Actions Secret AUTH_USERS_JSON 写到临时本地配置，完成构建后仅上传 dist。避免打印 secret、上传明文源码或将凭据作为 artifact。采用官方 Pages artifact 工作流时，将 Source 改为 GitHub Actions，上传目录固定为 dist。

## 安全边界和历史公开内容

本方案保护当前发布内容的静态密文。访客仍可下载密文并离线猜测密码。前端冷却可被绕过，需要配合强密码。所有允许账号共享内容权限。

本站在加密之前已经公开过原文、PDF 和 Git 历史。新部署无法撤回已有下载、历史提交、fork、缓存和搜索收录。历史清理需要另行审查公开仓、旧部署 artifact 和缓存，必要时迁移到干净发布仓或使用服务端访问控制。当前更新不重写历史。

删除账号或修改密码并重新部署，可以限制对新版本的解密，无法撤销用户已拿到的旧密文、密钥或下载文件。退出会清除本应用对解密内容的引用，JavaScript 内存由浏览器回收，无法保证物理内存立即覆写。

sessionStorage 含解密密钥，同源 XSS 或有权限的浏览器扩展能访问它。登录壳不加载第三方脚本，解密页面在无 allow-same-origin 的 sandbox iframe 中运行，并限制网络请求。仅向受保护源文件加入可信内容。robots.txt 与 noindex/nofollow 是搜索引擎指示，不能作为安全机制。

## 验证

npm test 覆盖两个独立账号、错误密码、未知账号、密文篡改与构建绑定，以及全部受保护文件的解密字节一致性。构建同时扫描账号、密码和代表性项目内容，确保产物无明文泄露。更改认证代码后还应验证浏览器中的登录、导航、文档、PDF、刷新、退出和失败冷却。

评分规则专题页的 HTML、专属 CSS 及共享评分引擎均位于 protected/，构建会自动加密并生成对应登录壳，不需要额外注册路由。原始评分 PDF 不复制到网站目录或发布包。评分规则页仅展示计分规范；真实轨迹和交互演算统一在轨迹 Demo 页展示。测试通过报告原表对照、独立穷举匹配与边界步号验证实际计算逻辑。评分案例和模型参数只保存在受保护页面与脚本中。

真实轨迹与评分 Demo 位于 protected/trajectory-demo.html。更新原始案例时，先在本目录运行 node scripts/import-cases.mjs ../demo/sos，再运行 npm run build 与 npm test。导入脚本将每个样本的 input.json 和五份组件日志原始 UTF-8 文本及 SHA-256 封装到被忽略的 protected/trajectory-data.js，不将数据作为公开 JSON 资源发布。页面复用 scoring.js 的 IoU、集合 F1 与匈牙利匹配；副指标按细粒度根因映射至组件后计算。原始日志缺项按实际数据展示，不自动补造。新 Demo 与旧规则文档的历史示例分别保留各自真值。
