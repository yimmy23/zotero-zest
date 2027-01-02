# Zest

**简体中文** · [English](README.en.md)

Zotero 里的阅读工作台。

Zest 是面向 **Zotero 10 和 11** 的插件，源码公开，非商业用途免费，陪你走完选文献、读文献、留下要点和写综述的过程。

[下载插件](https://github.com/yimmy23/zotero-zest/releases/latest) ·
[使用教程](docs/guide.zh-CN.md) ·
[问题反馈](https://github.com/yimmy23/zotero-zest/issues)

## 界面预览

以下为项目已有界面截图，展示阅读列与文献整理布局；具体菜单与外观以当前版本为准。

![Zest 条目列表与阅读布局示例](https://github.com/user-attachments/assets/e0f74c95-d707-4da9-9e75-b18559bbd1ce)

## 主要功能

| 功能     | 用途                                                                                                                                       |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 奠基文献 | 找出一个分类里多篇文献共同引用的关键研究，缺少的可直接加入文库                                                                             |
| 问题导读 | 带着研究问题读，记录每页停留时间，查看后续研究引用这篇时的原句                                                                             |
| 研读札记 | 读完写下核心发现、研究价值和用处，随 Zotero 同步                                                                                           |
| 证据综合 | 每篇一行、按标注颜色分列，对照方法与结论，生成带引文的 Zotero 笔记，或导出 Markdown、CSV                                                   |
| 判断依据 | 期刊分区、影响因子、被引数、作者机构、摘要与翻译；点一次下载新锐、中科院和 JCR 分区表，不用密钥，也支持自己的表格、easyScholar 与 OpenAlex |
| 列与布局 | 挑选时、阅读时、回看时三套列布局，可修改、可另存自己的布局，也可给分类设专用布局，另有嵌套标签树                                           |
| AI 辅助  | 可选，默认关闭。定位证据、对照批注、比较异同；用自己的 API 密钥连接 OpenAI、Claude 或 DeepSeek，也可用本机模型                             |

功能可按需启用。AI、嵌套标签树及期刊自动联网默认关闭；
阅读记录与右侧的 Zest 栏目默认开启。

## 环境要求

- **Zotero 10.x 或 11.x**。
- 可以单独使用，不需要其他插件。
- 同时安装 [Refs 2.0](https://github.com/yimmy23/zotero-refs) 时，工作台多出“引文脉络”一页，列表可以显示“库内被引”，奠基文献会直接使用它读过的参考文献，它的列表里也能看到 Zest 的期刊分区和阅读状态。
- 核心阅读与整理功能可在本地使用。
- 在线数据与翻译需要能访问相应服务；部分来源需要另行配置密钥。

## 安装

1. 从 [最新 Release](https://github.com/yimmy23/zotero-zest/releases/latest) 下载 `zest.xpi`。
2. 打开 Zotero 的 **工具 → 插件**，在齿轮菜单中选择 **Install Plugin From File…**，选中下载的文件。
3. 按提示重启 Zotero。
4. 点击条目列表上方的橙子切片按钮，在 **列布局** 下选一套。

详细设置、数据来源与常见问题见[中文使用教程](docs/guide.zh-CN.md)。

## 交给 AI 安装和下载

不想自己动手，可以把下面这段话复制给能操作电脑的 AI 助手。只能聊天的 AI 也会一步一步告诉你点哪里。

```text
请帮我安装 Zotero 插件 Zest，并下载它要用的期刊数据。

1. 确认我的 Zotero 是 10 或 11。如果不是，先停下来告诉我。
2. 打开 https://github.com/yimmy23/zotero-zest/releases/latest ，下载 zest.xpi。用 Firefox 时，在链接上点右键选“链接另存为”。
3. 在 Zotero 里打开“工具 → 插件”，在齿轮菜单中选“Install Plugin From File…”，选中 zest.xpi。如果提示重启，就重启 Zotero。
4. 打开 Zotero 的“设置 → Zest → 数据”，在“期刊分区表”那一行点“下载”。一共三套表，约 6 MB，不用密钥。等这一行列出新锐、中科院和 JCR 三套表和年份，就是下载好了；如果已经列出，就跳过这一步。
5. 问我要查哪几篇文献的被引数。选中它们，右键选“Zest → 更新被引和期刊数据”。结果会写进这些文献的“其他”字段。
6. 看一下文献列表里的“期刊分区”和“被引数”两列有没有内容。没有这两列，就在“设置 → Zest → 列表”里打开。最后告诉我哪些成功了，哪些没有。

能替我操作的步骤请直接做，做不到的就一步一步告诉我点哪里。
只用上面写的官方地址。不要改动 Zotero 的数据库和配置文件夹，不要向我要密码或 API 密钥。哪一步失败了，就把原来的提示告诉我，不要换别的下载来源。
```

## 文档

- [中文使用教程](docs/guide.zh-CN.md)：从首次布局到阅读、标注、期刊数据与备份。
- [English guide](docs/guide.en.md)：英文使用教程。
- [只读 API](src/api.ts)：供模板与脚本调用的 `Zotero.Zest.api`。
- [开发约定](AGENTS.md)：代码结构、数据边界与开发验证流程。
- [Releases](https://github.com/yimmy23/zotero-zest/releases)：版本更新记录与下载。

## 数据与联网

阅读时长保存在 Zotero 数据目录下的 `zest.sqlite`，**不会自动随 Zotero 同步**。
跨设备转移阅读记录需要手动导出与导入。

手动设置的状态、评级、研究问题和札记保存在条目 `Extra` 中，可随 Zotero 条目同步。
引用键只读取已有值，Zest 不生成或改写引用键。

期刊自动查询和作者机构自动查询默认关闭。摘要获取、翻译、被引数、奠基文献和引用原句只在你点击时查询。
AI 只在你开启、点击并确认后发送内容。密钥保存在 Zotero 的登录管理器中。

[教程中的数据说明](docs/guide.zh-CN.md#data)列出了阅读记录、设置和期刊数据的备份方式。

## 从源码构建

需要 Node.js、npm 和 Git；依赖版本由 [package-lock.json](package-lock.json) 固定。

```bash
git clone https://github.com/yimmy23/zotero-zest.git
cd zotero-zest
npm ci
npm run build
```

构建产物位于 `.scaffold/build/zest.xpi`。

### 开发与检查

```bash
npm run gate
npm start
```

`npm run gate` 用 Node.js 和 Python 3.9 以上版本执行与 CI 相同的回归和安装包检查。
修改前可按症状查阅[历史故障、解决方法与测试入口](docs/zest-core-review.zh-CN.md)。
`npm start` 用于配置好的开发实例；开发和原生验证仅使用 `.scaffold/dev-profile`，
不要指向日常文库。具体环境配置与检查流程见[开发约定](AGENTS.md)。

## 反馈与贡献

欢迎通过 [Issues](https://github.com/yimmy23/zotero-zest/issues) 报告问题或提出建议。
请提供 Zotero 与 Zest 版本、操作系统、复现步骤、预期结果和实际结果；
界面问题可附截图，并注明明暗主题及字号。

涉及期刊数据时，可提供公开的刊名、ISSN、DOI 及已启用的数据来源。
请勿上传 API 密钥、私人文库或敏感文献内容。

提交代码前请阅读 [AGENTS.md](AGENTS.md)，保持改动聚焦，并说明相应检查方式。

## 许可

Copyright © 2026 the Zest authors.

Zest 采用 [PolyForm Noncommercial License 1.0.0](LICENSE)，**禁止商业使用**：

- **可以**：个人学习、研究和兴趣使用；学校、公立研究机构、公益组织和政府机构使用。
  以非商业目的修改和分发也可以，分发时须附上协议和版权声明。
- **不可以**：出售 Zest 或它的修改版，把它用于商业产品或服务，或在企业里用于商业目的的工作。

以上是概要，以 [LICENSE](LICENSE) 的英文原文为准。需要商业授权请通过
[Issues](https://github.com/yimmy23/zotero-zest/issues) 联系。

1.7.4 及更早版本按 AGPL-3.0-or-later 发布，已经取得的副本仍适用该协议。
随插件打包的第三方代码保留各自的协议，见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。
