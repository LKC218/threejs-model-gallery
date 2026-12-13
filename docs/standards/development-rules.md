# 展台开发与防混乱规则

本规则配合 [项目结构规范](project-structure.md) 与根目录 [AGENTS.md](../../AGENTS.md) 执行，约束日常开发、AI 辅助编码、测试验证与交付归档的全生命周期。

## 1. 新增展台标准流程（SOP）

每当启动一个新展台（例如 `slug = radar`），必须按顺序完成以下 7 步：

1. **登记注册表**：在 [exhibits.config.mjs](../../exhibits.config.mjs) 的 `exhibits` 数组中追加一条配置（含 `slug`、`name`、`html`、`bundleName`、`entryJs`、`srcDir`、`deliverables`、`docs`）。
2. **创建页面入口**：在 `pages/` 下创建 `pages/<slug>.html`，样式和脚本分别固定引用 `./<slug>.css` 与 `./<slug>.js`（由 `esbuild` 打包至 `dist/` 根目录）。
3. **搭建源码目录**：在 `src/exhibits/<slug>/` 下按分层约定创建 `specs.js`、`model.js`、`main.js`、`exhibit.css` 等模块；可先将通用能力提炼至 `src/shared/` 后再调用。
4. **接入总览索引**：在 [pages/gallery.html](../../pages/gallery.html) 添加对应展台卡片，更新页头展台计数。
5. **编写几何单元测试**：在 `tests/unit/<slug>.test.js` 编写 Headless 几何与运动审计（零 `NaN`、零负缩放、包络尺寸、精确接地、部件净距/干涉、动态复位）。
6. **编写出图与离线打包脚本**：在 `scripts/capture/capture-<slug>.mjs` 实现同机位参考对比、多通道拼版、离线单文件 HTML 打包及 `file://` 断网验证（优先复用 [scripts/lib/offline-pack.mjs](../../scripts/lib/offline-pack.mjs)）。
7. **补全文档与体检**：
   - 在 `docs/模块说明/` 编写模块说明（或更新 [docs/apps-code-map.md](../apps-code-map.md) 与 [README.md](../../README.md)）；
   - 运行 `npm run lint:structure && npm test && npm run build`。

## 2. 依赖与公共代码规则

- **单向依赖**：`pages/<slug>.html` → `src/exhibits/<slug>/main.js` → `src/shared/`。
- **拒绝复制粘贴恶化**：若多个展台需要相同的离线单文件解压壳、诊断通道或四视图逻辑，新代码应优先沉淀到 `scripts/lib/` 或 `src/shared/`，禁止整段复制旧展台或旧脚本后再做微调而不标注差异。
- **禁止循环/跨展台耦合**：`src/exhibits/a/` 永远不得导入 `src/exhibits/b/`。

## 3. 脚本与外部路径规则

- **分类存放**：
  - 仅打包与截取出图脚本放 `scripts/capture/`；
  - 专项几何/动作/声音回归检查脚本放 `scripts/verify/`；
  - 视频录制、FBX/GLB 资产转换放 `scripts/export/`。
- **外部参考资产解耦**：
  - 通用参考图统一保存在 `docs/参考图/<展台名>/`；
  - 脚本如支持外部原始目录（如原始工程 FBX、甲方资料包），必须通过 CLI 参数（`--fbx`、`--ref-dir`）或环境变量传入，并做好缺省容错提示，不得把个人磁盘路径作为硬性前置条件。

## 4. 测试与验收规则

1. **几何先行**：任何造型、装配、动画改动，必须先通过 `npm test` 的 Headless 几何审计。
2. **构建与结构零错误**：任何目录调整或新增文件，必须通过 `npm run lint:structure` 与 `npm run build`。
3. **视觉与断网验收**：对外交付单文件 HTML 时，必须在 Playwright 无头浏览器中开启 `page.route(/^https?:/, route => route.abort())` 断网模式加载 `file://` 路径，断言 `pageerror === 0`、`console.error === 0` 及核心交互状态切换正常。

## 5. 文档、截图与临时文件生命周期

- **设计/实施计划**：写入 `docs/plans/<主题>.md`，不散落在 `docs/` 根目录。
- **经验沉淀**：跨项目通用的排坑结论补充到 [项目开发经验](../项目开发经验/项目开发经验.md)。
- **验收截图**：自动化生成的验收对照图放入 `docs/验收截图/<展台或批次>/`；面向客户或评审的成片放入 `交付/<展台中文名>/`。
- **临时文件**：测试对比副本、临时渲染 HTML/PNG、一次性排查脚本**只能**放在 `.codex-tmp/`；排查结束后应删除无用中间产物，禁止把临时文件留在根目录、`src/`、`docs/` 或 `交付/`。
- **技能维护**：`.agents/skills/threejs-reference-scene/` 为本项目 Three.js 建模技能的唯一目录，禁止在其他目录创建或保留同步副本。
