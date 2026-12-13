# AGENTS.md · 项目工程规范与防混乱硬规则

本项目为 Three.js 多展台三维档案馆（`vc25b-bridge-exhibit`）。所有人类开发者与 AI 编码代理在本仓库新增、修改或重构文件时，**必须严格遵守以下层级结构与边界规则**。

## 1. 标准目录层级树

```text
ThreejsModel/
├── AGENTS.md                   # 本规则文件（仓库唯一高优先级协作约束）
├── exhibits.config.mjs         # 全项目展台与页面单一注册表（唯一数据源）
├── package.json                # 命令入口（dev/build/preview/test/test:browser/lint:structure/check）
├── playwright.config.js        # Playwright 桌面与手机端端到端配置
├── README.md                   # 项目总览与快速使用说明
├── pages/                      # 所有 HTML 页面入口源码（gallery.html + 各展台 html）
├── src/
│   ├── shared/                 # 跨展台共享基础模块（通道、四视图、离线壳、审计工具）
│   └── exhibits/<slug>/        # 独立展台源码（一展台一目录，严禁散落到 src/ 根目录）
├── scripts/
│   ├── build.mjs               # 生产构建配置（读取 exhibits.config.mjs）
│   ├── site.mjs                # dev / build / preview 服务入口
│   ├── check.mjs               # 全量验收编排（结构体检 -> 单测 -> 构建 -> 浏览器）
│   ├── lint-structure.mjs      # 自动化项目结构与命名体检
│   ├── lib/                    # 脚本公共工具库（如离线打包器 offline-pack.mjs）
│   ├── capture/                # 同机位出图与离线单文件打包脚本（capture-<slug>.mjs）
│   ├── verify/                 # 专项几何/运动/外观/声音核查脚本（check-*, review-*, compare-*, audit-*）
│   └── export/                 # 视频导出与外部资产预处理脚本（export-*, optimize-*）
├── tests/
│   ├── unit/                   # Node Headless 几何与运动学单元测试（<slug>*.test.js）
│   └── e2e/                    # Playwright 浏览器端到端测试（*.spec.js）
├── docs/
│   ├── standards/              # 工程结构与开发规范（project-structure.md, development-rules.md）
│   ├── plans/                  # 专项实施计划与设计方案归档
│   ├── 模块说明/               # 各展台技术与验收说明（<展台名>说明.md）
│   ├── 参考图/<展台名>/        # 建模依据与参考原画
│   ├── 验收截图/<展台或批次>/  # 自动化验收与对照截图（禁止在根目录散放截图）
│   ├── 项目开发经验/           # 跨展台沉淀的建模与渲染排坑经验
│   ├── apps-code-map.md        # 源码与脚本全景导航
│   └── 建模依据与验收记录.md   # VC-25B 建模依据与验收记录
├── 交付/<展台中文名>/          # 面向用户的离线单文件 HTML、成片截图、视频、GLB 与压缩包
├── dist/                       # 生产构建输出（自动生成，gitignored）
└── .codex-tmp/                 # 临时调试与开发缓存（gitignored，禁止长期存放正式资产）
```

## 2. 禁止行为（红线）

1. **禁止污染仓库根目录**：不得在根目录新增 `.html`、`.js`/`.mjs`（`exhibits.config.mjs` 与 `playwright.config.js` 除外）、`.py`、`.png`、`.glb`、`.log` 等文件。
2. **禁止在 `src/` 根目录散建业务目录**：所有展台源码必须放在 `src/exhibits/<slug>/`，公共能力放在 `src/shared/`。
3. **禁止跨展台直接相互 `import`**：`src/exhibits/<a>/` 不得直接引用 `src/exhibits/<b>/`；需要复用必须先提取到 `src/shared/`。
4. **禁止绕过单一注册表**：新增展台或页面时，必须同步写入 `exhibits.config.mjs` 与 `pages/gallery.html`，禁止只在构建脚本或某个文档里硬编码列表。
5. **禁止在 `scripts/` 根目录堆放单展台脚本**：出图脚本入 `scripts/capture/`，核查脚本入 `scripts/verify/`，导出/预处理脚本入 `scripts/export/`，共用逻辑入 `scripts/lib/`。
6. **禁止在 `docs/` 与 `docs/验收截图/` 根目录散放计划或图片**：实施计划必须放入 `docs/plans/`，截图必须放入 `docs/验收截图/<展台名或批次>/`。
7. **禁止把本机个人绝对路径写死为唯一依赖**：如确实需要默认参考目录或原始 FBX 路径，必须支持 CLI 参数或环境变量覆盖，并在缺失时给出清晰提示或优雅跳过。
8. **禁止提交/保留临时调试文件**：调试产生的临时脚本、截图、副本只允许写在 `.codex-tmp/`（或系统临时目录），任务结束后及时清理。
9. **唯一技能权威源**：项目内 Three.js 建模技能以 `.agents/skills/threejs-reference-scene/` 为唯一权威源，禁止在其他目录擅自拷贝分叉版本。

## 3. 改动后必跑校验

- 结构或源码改动后，至少执行：
  ```powershell
  npm run lint:structure
  npm test
  npm run build
  ```
- 若改动涉及浏览器交互、着色器或发布交付，按需运行 `npm run test:browser` 或对应 `node scripts/capture/capture-<slug>.mjs`。

详细规范请参阅 [项目结构规范](docs/standards/project-structure.md) 与 [开发与防混乱规则](docs/standards/development-rules.md)。
