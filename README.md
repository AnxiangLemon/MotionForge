# MotionForge

**用一组截图或录屏，在本地生成一套产品宣传素材。**

选出 1–4 个功能场景，MotionForge 会把它们剪成横版介绍片，把主打功能单独做成竖版短片，再为每个功能导出循环 GIF。封面、字幕和发布文案随片生成，方便放到产品主页、社交平台或项目 README。

[快速开始](#快速开始) · [交给 AI 助手](#交给-ai-助手) · [配置与命令](使用指南.md) · [Codex Skill](.agents/skills/motionforge/SKILL.md)

## 快速开始

准备好 Node.js 22 或更新版本、FFmpeg 和 ffprobe。FFmpeg 需包含 `libx264` 编码器，且 `scale` 滤镜支持 `reset_sar`。建议安装中文字体。

```sh
git clone https://github.com/AnxiangLemon/MotionForge.git
cd MotionForge
npm ci
npm run doctor
npm start
```

第一次运行无需自备素材或模型密钥。`npm start` 会在本地绘制虚构应用「晴笺」的任务清单和每周统计，生成 10 个文件，并检查视频播放和预览布局。按终端提示打开 **`review/index.html`** 看效果，在同一任务的 **`release/`** 目录取成品。

首次渲染可能需要下载浏览器。离线环境请参考[浏览器配置](使用指南.md#先跑通一个任务)。如果 Windows PowerShell 限制脚本执行，把 `npm` 换成 `npm.cmd` 即可。

## 换成自己的产品

在项目根目录新建 `素材` 文件夹，放入已脱敏的截图或录屏。用 `01.png`、`02.mp4` 这样的文件名确定镜头顺序。支持 PNG、JPEG、WebP、GIF、MOV 和 MP4。

```sh
# 先看 12 秒横版试片和主打功能 GIF
npm start -- "./素材" --name "我的产品" --pilot

# 用同一份配置导出完整版，将路径改为上一步打印的配置路径
npm start -- "./products/产品编号/product.json"
```

如果想直接生成整套，去掉第一条命令的 `--pilot` 即可。导入时会生成通用文案，建议在 `product.json` 里填入真实卖点。每次渲染都使用独立目录，保留原件和旧版本。

| 用途 | 默认输出 |
| --- | --- |
| 产品主页或发布页 | 横版 MP4，1920 × 1080，按场景数为 14、19、25 或 30 秒 |
| 手机端短视频 | 竖版 MP4，1080 × 1920，15 秒，突出主打功能 |
| 项目 README 或功能说明 | 每个功能一张循环 GIF，800 × 450，5–8 秒 |
| 发布配套 | 横竖版 PNG 封面、SRT 字幕、Markdown 发布说明和社交短文 |

通用模板输出静音视频。截图可以做聚焦、滚动和分步展示。需要展示连续操作时，请使用录屏。

## 交给 AI 助手

在能读写本地文件并执行命令的 AI 助手中打开仓库，把下面的产品名、路径和重点换成自己的。

> 先读 AGENTS.md，给「我的产品」做一套中文宣传素材。素材在 ./素材，主推批量整理。检查画面隐私，按真实操作写标题和文案。先做 12 秒试片，再制作横竖版、GIF、封面和字幕。复验通过后给我预览页和成品目录，只在本地生成。

Codex 可以使用 [`$motionforge`](.agents/skills/motionforge/SKILL.md)。其他助手可通过 [JSON 命令行接口](使用指南.md#ai-助手的工作流) 接入。`schema` 给出配置结构，`init` 返回可编辑的 `config` 路径，`make --json` 返回任务状态、预览页和成品路径。

```sh
node --import tsx src/cli.ts schema
node --import tsx src/cli.ts init "./素材" --name "我的产品" --json
```

## 本地数据与发布

渲染器在本机处理素材。外部 AI 助手如何读取或传输文件取决于它的配置。导入前请先移除真实账号、消息、凭据及无关窗口。

- `products/`、`runs/` 和 `.work/` 默认被 Git 忽略。原始输入、任务记录、预览和渲染缓存都留在本地。
- 要在仓库展示成片，请先核对画面、声音、元数据和授权，再将选定的 MP4、PNG 或 GIF 单独复制到 `showcase/` 根目录。
- 提交前运行 `npm run check:repo` 检查暂存区。脚本会检查文件路径、文件头和常见敏感文本，媒体内容仍需人工审看。

[使用指南](使用指南.md) · [项目协作说明](AGENTS.md) · [Remotion 授权](https://www.remotion.dev/license)
