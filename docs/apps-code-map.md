# 源码导航

> 展台注册总表见 [exhibits.config.mjs](../exhibits.config.mjs)，目录规范与约束见 [项目结构规范](standards/project-structure.md) 与 [开发与防混乱规则](standards/development-rules.md)。

## 工程底座与总览

| 文件 | 职责 | 同步说明 |
| --- | --- | --- |
| [展台注册表](../exhibits.config.mjs) | 11 个展台与页面入口的单一数据源 | [项目结构规范](standards/project-structure.md) |
| [展台总览](../pages/gallery.html) | 十一个独立展台的卡片索引与离线入口 | [启动与复测](../README.md#本地启动) |
| [本地服务](../scripts/site.mjs)、[构建配置](../scripts/build.mjs)、[检查入口](../scripts/check.mjs)、[结构体检](../scripts/lint-structure.mjs) | 开发服务、生产构建、全量验收与目录规范校验 | [项目命令](../package.json) |
| [参考场景技能入口](../.agents/skills/threejs-reference-scene/SKILL.md)、[固定机位截图](../.agents/skills/threejs-reference-scene/scripts/compare_views.py) | 参考依据、组合场景复现及动作对照 | [视觉与几何验收](../.agents/skills/threejs-reference-scene/references/视觉与几何验收.md) |
| [可选展台控件模板](../.agents/skills/threejs-reference-scene/assets/inspection-controls.mjs)、[单体四视图模板](../.agents/skills/threejs-reference-scene/assets/four-view-review.mjs) | 通道、线框、动画播放与统一正交四视图参考模板 | [展台查看与动画](../.agents/skills/threejs-reference-scene/references/展台查看与动画.md) |

## 各独立展台索引

| 展台 (`slug`) | 页面与源码 | 出图 / 核查 / 导出脚本 | 测试与说明 |
| --- | --- | --- | --- |
| `vc25b` (VC-25B Bridge) | [index.html](../pages/index.html)、[vc25b/](../src/exhibits/vc25b/)（`app/` `content/` `scene/` `ui/`） | [飞行录像导出](../scripts/export/export-flight.mjs) | [model.test.js](../tests/unit/model.test.js)、[flight.test.js](../tests/unit/flight.test.js)、[gear-bay.test.js](../tests/unit/gear-bay.test.js)、[exhibit.spec.js](../tests/e2e/exhibit.spec.js) · [展台模块说明](模块说明/展台模块说明.md) |
| `carrier` (D350 运输车) | [carrier.html](../pages/carrier.html)、[carrier/](../src/exhibits/carrier/) | [出图打包](../scripts/capture/capture-carrier.mjs)、[动画出片](../scripts/export/export-carrier-motion.mjs) | [carrier.test.js](../tests/unit/carrier.test.js)、[carrier-motion.test.js](../tests/unit/carrier-motion.test.js)、[carrier.spec.js](../tests/e2e/carrier.spec.js)、[carrier-motion.spec.js](../tests/e2e/carrier-motion.spec.js) · [科幻运输车展台说明](模块说明/科幻运输车展台说明.md) |
| `walker` (D350 四足机甲) | [walker.html](../pages/walker.html)、[walker/](../src/exhibits/walker/) | [出图打包](../scripts/capture/capture-walker.mjs)、[外观复测](../scripts/verify/check-walker-appearance.mjs)、[步态复测](../scripts/verify/check-walker-walk.mjs)、[声音复测](../scripts/verify/check-walker-sound.mjs)、[音色导出](../scripts/export/export-walker-sound-study.mjs) | [walker.test.js](../tests/unit/walker.test.js)、[walker-walk.test.js](../tests/unit/walker-walk.test.js)、[walker-front-shield.test.js](../tests/unit/walker-front-shield.test.js)、[walker-sound.test.js](../tests/unit/walker-sound.test.js) · [四足机甲外甲说明](模块说明/四足机甲外甲说明.md) |
| `planet` (纸艺星球 2) | [planet.html](../pages/planet.html)、[planet/](../src/exhibits/planet/) | [出图打包](../scripts/capture/capture-planet.mjs)、[纸带检查](../scripts/verify/check-planet-paper.mjs)、[抽屉检查](../scripts/verify/check-planet-drawers.mjs)、[造型对照](../scripts/verify/compare-planet.mjs)、[柜体复测](../scripts/verify/review-planet-cabinet.mjs)、[微风复测](../scripts/verify/review-planet-motion.mjs) | [纸艺星球场景说明](模块说明/纸艺星球场景说明.md) |
| `coolant` (冷却液排放工具) | [coolant.html](../pages/coolant.html)、[coolant/](../src/exhibits/coolant/) | [出图打包](../scripts/capture/capture-coolant.mjs) | [coolant.test.js](../tests/unit/coolant.test.js) · [冷却液排放工具说明](模块说明/冷却液排放工具说明.md) |
| `tank` (75,000 L 工业储罐) | [tank.html](../pages/tank.html)、[tank/](../src/exhibits/tank/) | [出图打包](../scripts/capture/capture-tank.mjs) | [tank.test.js](../tests/unit/tank.test.js) · [工业储罐展台说明](模块说明/工业储罐展台说明.md) |
| `tank-codex` (储罐 Codex 版) | [tank-codex.html](../pages/tank-codex.html)、[tank-codex/](../src/exhibits/tank-codex/) | [对比出图](../scripts/capture/capture-tank-codex.mjs) | [tank-codex.test.js](../tests/unit/tank-codex.test.js) · [工业储罐展台说明](模块说明/工业储罐展台说明.md#codex-独立对比版) |
| `strider` (TRA 自律行者) | [strider.html](../pages/strider.html)、[strider/](../src/exhibits/strider/) | [出图打包](../scripts/capture/capture-strider.mjs) | [strider.test.js](../tests/unit/strider.test.js) · [自律行者展台说明](模块说明/自律行者展台说明.md) |
| `washer` (小鹏洗涤壶与泵) | [washer.html](../pages/washer.html)、[washer/](../src/exhibits/washer/) | [出图打包](../scripts/capture/capture-washer.mjs)、[共面审计](../scripts/verify/audit-coplanar.mjs) | [washer.test.js](../tests/unit/washer.test.js) |
| `duskhead` (暮岬海岸村落) | [duskhead.html](../pages/duskhead.html)、[duskhead/](../src/exhibits/duskhead/) | [出图打包](../scripts/capture/capture-duskhead.mjs) | [duskhead.test.js](../tests/unit/duskhead.test.js) |
| `scout` (AR-04 荒漠侦察机器人) | [scout.html](../pages/scout.html)、[scout/](../src/exhibits/scout/) | [出图打包](../scripts/capture/capture-scout.mjs)、[FBX 优化](../scripts/export/optimize-scout-fbx.mjs) | [scout.test.js](../tests/unit/scout.test.js) |
