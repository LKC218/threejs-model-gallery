# 项目层级结构规范

本文档定义 `ThreejsModel` 的目录结构、职责边界与命名约定，目标是让展台规模持续增长时仍然保持零歧义、低耦合、可自动化校验。

## 1. 顶层目录职责矩阵

| 顶层目录 / 文件 | 定位 | 权限与边界 |
| --- | --- | --- |
| `exhibits.config.mjs` | 展台注册中心 | 全仓唯一登记所有展台 `slug`、入口 HTML、打包 JS 入口、源码目录、文档与交付目录的模块 |
| `pages/` | 页面入口源码 | 仅放置 `.html` 文件；构建时原样复制到 `dist/` 根目录，URL 保持 `/<slug>.html` |
| `src/shared/` | 运行时共享层 | 仅放置跨展台通用的 Three.js 通道、四视图、审计、离线壳与 UI 工具；严禁依赖 `src/exhibits/*` |
| `src/exhibits/<slug>/` | 展台实现层 | 每个展台独占一个 `<slug>` 目录；内部自洽，禁止跨展台直接 `import` |
| `scripts/` | 工程自动化层 | 顶层仅保留 `build.mjs`、`site.mjs`、`check.mjs`、`lint-structure.mjs`；其余脚本按职能分入 `capture/`、`verify/`、`export/`、`lib/` |
| `tests/unit/` | 几何与逻辑单测 | 运行于 Node（不依赖浏览器），直接 `import` `src/exhibits/<slug>/` 验证尺寸、接地、净距、法线与运动学 |
| `tests/e2e/` | 浏览器回归测试 | 基于 Playwright 对 `dist/` 进行桌面端与手机端交互、截图与零控制台错误验证 |
| `docs/` | 知识与证据沉淀 | 分为 `standards/`（规范）、`plans/`（计划）、`模块说明/`、`参考图/`、`验收截图/`、`项目开发经验/` |
| `交付/` | 面向用户的成品 | 存放最终离线单文件 HTML、对照图、动画视频、GLB 模型与压缩分享包 |
| `dist/` | 构建产物 | `npm run build` 自动生成，不手改 |
| `.codex-tmp/` | 临时工作区 | `npm run dev` 输出目录与临时诊断缓存，可随时清空 |

## 2. 命名规范

| 类别 | 命名格式 | 示例 |
| --- | --- | --- |
| 展台标识 `slug` | 小写 kebab-case 英文 | `carrier`、`tank-codex`、`vc25b` |
| 页面入口 | `pages/<slug>.html`（主站 `index.html`，索引 `gallery.html`） | `pages/strider.html` |
| 展台源码目录 | `src/exhibits/<slug>/` | `src/exhibits/duskhead/` |
| 展台内部常见文件 | `main.js`、`model.js`、`specs.js`、`studio.js`、`channels.js`、`four-view.js`、`exhibit.css` | `src/exhibits/tank/specs.js` |
| 出图与打包脚本 | `scripts/capture/capture-<slug>.mjs` | `scripts/capture/capture-washer.mjs` |
| 专项核查脚本 | `scripts/verify/{check\|review\|compare\|audit}-<topic>.mjs` | `scripts/verify/check-walker-walk.mjs` |
| 导出与资产预处理 | `scripts/export/{export\|optimize}-<topic>.mjs` | `scripts/export/export-flight.mjs` |
| 单元测试文件 | `tests/unit/<slug>.test.js` 或 `tests/unit/<slug>-<topic>.test.js` | `tests/unit/walker-sound.test.js` |
| 端到端测试文件 | `tests/e2e/<slug>.spec.js` 或 `tests/e2e/<slug>-<topic>.spec.js` | `tests/e2e/carrier-motion.spec.js` |
| 验收截图归档 | `docs/验收截图/<展台或批次>/` | `docs/验收截图/VC25B/桌面整机.png` |
| 交付目录 | `交付/<展台中文名>/` | `交付/TRA自律行者/` |

## 3. 展台内部推荐分层（`src/exhibits/<slug>/`）

中大型展台推荐按职责拆分为以下清晰模块，避免单文件膨胀超过 600 行：

1. `specs.js`：唯一尺寸、坐标、配色、机位与物理边界常量源。
2. `geometry.js` / 部件文件（如 `hull.js`、`legs.js`、`vessel.js`）：纯程序化几何与装配逻辑，不直接碰 `window`/`document`。
3. `materials.js` / `surfaces.js`：程序化贴图与 PBR 材质表，支持向建模函数外部注入（便于 Headless 测试）。
4. `model.js`：总成装配与对外 `setPartMode` / 状态接口。
5. `motion.js`：按单一时间参数 `t` 确定性求值的动画与运镜。
6. `studio.js`：灯光、阴影、环境反射与后处理管线。
7. `channels.js` & `four-view.js`：诊断通道、线框叠加与正交四视图（新展台优先复用 `src/shared/` 或模板）。
8. `main.js` & `exhibit.css`：浏览器入口、HUD、键盘/指针交互、`?capture=1` 截取模式与 `data-ready` 标记。

## 4. 目录树守护机制

- 通过 `npm run lint:structure`（对应 [scripts/lint-structure.mjs](../../scripts/lint-structure.mjs)）对目录层级执行静态体检：
  - 禁止根目录出现游离 `.html`、脚本或媒体文件；
  - 检查 `exhibits.config.mjs` 中登记的所有 `pages/*.html` 与 `src/exhibits/<slug>/` 入口文件真实存在；
  - 检查 `pages/` 与 `src/exhibits/` 不存在未在 `exhibits.config.mjs` 登记的“黑户”目录或页面；
  - 检查 `scripts/` 根目录与 `docs/` 根目录不存在未分类的游离文件；
  - 检查 `src/` 内部不存在跨展台直接 `import`。
- 该体检已接入 `npm run check`，任何破坏结构规范的改动都会在全量检查阶段直接失败。
