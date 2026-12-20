# Prompt Studio Lite

一个给 ComfyUI 用的本地提示词与分镜工作台。可以直接写提示词出一张图，也可以从一个想法组织几张分镜，再挑喜欢的卡片出图。

**手写提示词出图不需要 AI API Key。** 只要 ComfyUI、工作流和模型准备好，就能生成。需要自动出词等 AI 功能时，再配置对应接口。

[下载最新 Windows 源码包](https://github.com/hgh159357hgh-tech/prompt-studio-lite/releases/latest)

## 界面预览（v0.1.1）

新版开箱内置 **1,006 个中英双语标签**，不用另行导入。下图为 v0.1.1 实际运行界面。

**单图生成**：按分类挑选标签、预览组装后的提示词，再交给本地 ComfyUI 出图。

![Prompt Studio Lite v0.1.1 单图生成：标签选择、提示词预览与 ComfyUI 出图](lite-v011-single.png)

**平行场景**：从一个构思生成多张变体卡，分别调整构图、画幅和工作流，再选择出图。

![Prompt Studio Lite v0.1.1 平行场景：变体卡、角色分配与生成参数](lite-v011-parallel.png)

## 能做什么

- **单图生成**：手写标签或自然语言，选好工作流，让 ComfyUI 出图。可以保存固定正面词和固定负面词。
- **导演台与平行场景**：分镜逐张安排，或从一个构思展开多张卡片，再分别预览与出图。
- **素材与 LoRA 整理**：管理标签、角色和预设，按底模或用途分类。自定义底模分区目前用于整理和保存，不会自动绑定出图工作流。
- **收藏与历史**：收藏图片和提示词；历史批次内可以用左右按钮或方向键翻图。旧图不一定保留了当时提交的完整提示词。

## Windows 快速开始

1. 安装 [Node.js](https://nodejs.org/) 22 或更高版本。新开一个终端，运行 `node --version` 确认已安装。
2. 完整解压 ZIP，保留解压目录的文件结构。双击 `Start Prompt Studio Lite.cmd`，或在该目录运行 `npm start`。不需要安装 npm 依赖。
3. 如果浏览器没有自动打开，在同一台电脑打开 `http://127.0.0.1:43139/`。
4. 启动自己的 [ComfyUI](https://github.com/Comfy-Org/ComfyUI)。在 Lite 中连接 ComfyUI（本机默认 `http://127.0.0.1:8188`），导入可用的工作流，确保所需节点和模型在 ComfyUI 里可用。
5. 打开「单图生成」，输入例如 `a blue ceramic mug on a wooden desk, soft window light`，选择工作流，点击出图。

这是本地浏览器版源码包，不包含 Windows 桌面 EXE、模型权重、LoRA 或现成的出图工作流。Lite 不代替 ComfyUI。

### 可选：打开 AI 出词

在单图或导演台点击「配置出词 AI」，填写兼容服务提供的 Base URL、模型和密钥，再点「测试连接」。「已保存」只代表配置已存。使用第三方服务时，出词请求会发送给你配置的服务商，使用费用也以该服务商为准。

## 常见问题

| 问题 | 怎么处理 |
| --- | --- |
| 双击后没打开页面 | 检查 `node --version`，或在项目目录运行 `node launch.mjs --no-browser`，再手动打开本地地址。 |
| Lite 端口已占用 | 确认没有另一份 Lite 占用该端口。可在 PowerShell 设置 `$env:PROMPT_STUDIO_LITE_PORT='43149'`，再运行 `npm start`，打开对应端口。 |
| ComfyUI 离线或出图失败 | 检查地址、工作流所需节点和模型；先在 ComfyUI 里验证同一工作流。 |
| 没配 AI，为什么「生成词」不能用？ | 自动出词需要接口。不填接口也可以手写词，再直接点出图。 |

应用运行数据放在解压目录的 `lite-data/`。不要在反馈时上传整个目录；其中可能有接口设置、历史记录和私人素材。排障时截取必要报错，并先去掉密钥和个人路径。

## 版本、反馈与第三方来源

- 更新记录见 [CHANGELOG.md](CHANGELOG.md)。
- 遇到问题可提交 GitHub Issue，附版本、系统、复现步骤和去除隐私后的报错。
- 本项目原创部分采用 [MIT 许可证](LICENSE)。第三方素材保留原许可与署名，见[第三方声明](THIRD_PARTY_NOTICES.md)。

## 随包初始素材

v0.1.1 内置 1006 个标签、3 个原创示例角色、15 个预设，不用导入词库。第三方标签和预设按行记录来源；见 [来源清单](SOURCE-MANIFEST.json) 与 [第三方声明](THIRD_PARTY_NOTICES.md)。未纳入测试电脑上整套扩展库。



可选：[配置本机打标器](LOCAL-TAGGERS.md)。
