---
name: motionforge
description: 用本地截图、录屏或已有产品配置制作软件宣传素材，生成横竖 MP4、GIF、封面、字幕、文案和预览，或局部重做旧任务。
---

从本文件目录向上三级找到仓库根目录。先看 [使用指南](../../../使用指南.md)。Windows PowerShell 可用 `npm.cmd`。仅安装缺失的项目依赖，运行 `npm run doctor` 诊断环境。

1. 确定产品名、目标受众、重点功能和格式。优先使用用户指定的配置或已授权的本地适配器，查看相应说明。只有用户要求查看虚构样片时才运行无输入的 `npm start`。
2. 审看素材，挑 1–4 个已脱敏镜头。只收到项目或可执行文件时，先找可用的演示资产或受控脚本。缺少可验证画面时说明还需要的截图或录屏。不要盲启程序、读取日常剪贴板或拍摄用户桌面。
3. 新产品运行 `node --import tsx src/cli.ts init "<素材>" --name "<产品名>" --json`。编辑返回的 `config`。已有配置先确认改动范围。可用 `node --import tsx src/cli.ts schema` 读取字段。根据画面撰写 tagline、title、headline、detail，主打镜头可加 hero、cover、social。静态展示不要声称是真实操作。
4. 用 `node --import tsx src/cli.ts plan "<配置>"` 确认时间线，再调用 `node --import tsx src/cli.ts make "<配置>" --json`。选项包括 `--only`、`--focus`、`--pilot`、`--style`。默认在本地生成中文静音素材。
5. 修改时保留之前的任务。配置改动后用 `make` 加 `--reuse "<旧任务>"`。通用任务也能用 `resume "<旧任务>" --tall-intro 3 --json` 重做，再运行 `npm run verify -- "<新任务>"`。
6. 读取返回的 `status` 和 `verified`。遇到 `partial` 或 `blocked`，检查 `review/qc.json` 并修复素材，避免交付未通过项。即使验证成功也要审看实际画面、手机文字、字幕和 GIF 循环。
7. 给用户预览和成品的绝对链接，标明合成内容及未验证的操作。对外只选取 `release/` 内经过审核的成品。不要提交任何配置、原始素材、任务记录或凭据，未经明确要求不上传、不推送。
