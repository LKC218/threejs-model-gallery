# `scripts/lib/` 脚本公共库

本目录用于存放构建、出图、验收脚本共用的底层工具模块，避免在每个展台脚本中重复粘贴相同样板代码。

- `offline-pack.mjs`：离线单文件 HTML 自解压启动壳与组装器（`startOffline`、`assemblePortableHtml`）。
