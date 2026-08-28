# 海龟汤 · 锐评局

> 一款与“老王”对话的中文海龟汤推理小游戏。玩家通过提问逐步确认线索，在提交答案后由 Agnes AI 判断推理结果，并根据完整提问路径生成一份个性化的本局结算与犀利点评。

## 开始界面

![海龟汤 · 锐评局开始界面](https://turtleroast-wzurcu6r.manus.space/manus-storage/start-screen_9bee7d9f.png)

当前在线地址为：[turtleroast-wzurcu6r.manus.space](https://turtleroast-wzurcu6r.manus.space)。

开始界面采用“午夜档案室”视觉方向：左侧展示出题人、已获得线索和本局操作，右侧展示汤面、对话记录与玩家输入区。当前固定首题围绕“星城映象小区 270 万元消防整改预算异议书”展开；使用“更换汤面”后，后续案件由 Agnes API 动态生成。

## 游戏玩法

玩家先阅读当前汤面，再在右侧输入可以用“是 / 不是”回答的问题。每次提问都会提交给 Agnes AI 进行动态裁判，系统严格将结果归一化为“是”“不是”或“无关”，并在对话中显示解释与新增线索。

当玩家认为已经还原故事时，可以输入“给出答案”“我猜……”或类似的明确答案表达。系统会将案件、汤底、完整问答记录和玩家答案一起发送给 Agnes AI 进行结算。若 Agnes 判定答案正确，系统会自动打开本局结算；未命中或部分正确时，玩家仍可通过左侧“本局结算”查看当前结果。

左侧提供两个不同的操作。**重新开局**只清空当前汤面的聊天、线索和回合状态，不改变汤面；**更换汤面**会跳过当前案件，切换到题库中的下一道汤面并重新开始。获得新线索时，线索列表会短暂显示暖橙色高亮，帮助玩家注意推理进展。

## 核心功能

| 功能 | 说明 |
| --- | --- |
| 动态问答裁判 | Agnes AI 根据当前汤面、官方汤底、问题和历史对话返回“是 / 不是 / 无关”。 |
| 线索档案 | 左侧实时列出已经获得的线索，并对新线索提供短暂高亮提示。 |
| 对话历史 | 支持历史记录折叠与展开，聊天区域独立滚动并自动跟随最新消息。 |
| 答案识别 | 识别“给出答案”“我猜”“真相”等答案意图，进入 Agnes 结算流程。 |
| 自动锐评 | 玩家答案被判定为正确后自动打开本局结算，展示汤底、表现分析、提问风格和个性化锐评。 |
| 动态题库 | “270万消防整改预算的异议书”作为固定首题保留；之后通过服务端 Agnes API 动态生成不重复汤面。 |
| 响应式界面 | 支持桌面端和移动端；手机端采用自适应双列资料栏、触控尺寸按钮、动态安全区和顺序流式输入区。 |

## 默认第 1 题

**汤面：**

2026 年 8 月，星城映象小区业主对一项 270 万元的消防整改项目提出异议，并提交了书面异议书。奇怪的是，他们并不是反对消防整改，也不是认为项目完全没有必要。

**汤底：**

业主发现，这项 270 万元消防整改预算中，地下车库部分按 15% 计入，地面部分按 85% 计入。业主认为地下车库与地面部分的实际整改内容、工程量或费用分配依据存在问题，因此对“地下车库 15%、地面部分 85%”这一比例提出异议，并提交了书面异议书。

## 技术栈

项目采用 React 19 与 TypeScript 构建前端界面，使用 Vite 负责开发与生产构建；服务端基于 Express 与 tRPC，前后端通过类型安全的 RPC 调用通信。界面使用 Tailwind CSS 4、Lucide React 与项目内的 shadcn/ui 组件，状态和异步请求由 TanStack React Query 管理。

AI 能力由 Agnes API 的 `agnes-2.5-flash` 模型提供。服务端会负责 Agnes 请求、超时控制、条件重试、响应字段归一化和安全降级，Agnes API Key 不进入浏览器端代码。项目同时保留 Manus OAuth、数据库和 S3 存储模板能力，当前游戏核心状态主要在前端会话中管理。相关模型与能力可参考 [AgnesAI-Models 官方仓库](https://github.com/AgnesAI-Labs/AgnesAI-Models)。

## 本地运行

### 环境要求

| 项目 | 要求 |
| --- | --- |
| Node.js | 22 或兼容的现代 Node.js 版本 |
| pnpm | 10.x，项目已声明 package manager |
| Agnes API Key | 必须配置服务端环境变量 `AGNES_API_KEY` |

### 安装依赖

```bash
pnpm install
```

### 配置环境变量

**服务端必须配置环境变量 `AGNES_API_KEY`，否则动态裁判和本局结算无法调用 Agnes API。** 在本地开发环境中配置 Agnes 服务端密钥。不要将真实密钥提交到 Git 仓库，也不要在前端代码中读取该密钥。托管环境应通过项目 Secrets 管理 `AGNES_API_KEY`。

```bash
export AGNES_API_KEY="你的 Agnes API Key"
```

### 启动开发服务器

```bash
pnpm dev
```

启动后访问终端输出的本地地址，默认开发端口为 `3000`。项目不会在服务端代码中硬编码部署端口，托管平台可以根据运行环境注入端口配置。

### 质量检查

```bash
pnpm check
pnpm test
pnpm build
```

`pnpm check` 执行 TypeScript 类型检查，`pnpm test` 执行 Vitest 测试，`pnpm build` 构建前端静态资源并打包 Express 服务端。针对 Agnes 配置可运行 `pnpm test:agnes-isolation`，该脚本会先构建 `dist/`（包括 `dist/public/` 和服务端 `dist/index.js`），再请求 Agnes `/v1/models` 轻量接口验证服务端密钥，并检查 API Key 完整值、前 8 位、中间片段和后 8 位均未进入构建产物。

### 生产运行

```bash
pnpm build
pnpm start
```

## 项目结构

```text
client/
  src/
    pages/Home.tsx       # 游戏主界面、案件状态和交互流程
    index.css            # 午夜档案室主题、响应式布局与动画
    App.tsx              # 路由和全局应用外壳
    components/          # 项目通用 UI 组件
server/
  agnes.ts               # Agnes 请求、响应解析、归一化和安全降级
  routers.ts             # judgeQuestion 与 settle 等 tRPC 接口
  db.ts                  # 数据库访问辅助方法
  _core/                 # 项目运行时、认证和服务端基础设施
drizzle/
  schema.ts              # 数据库 schema
todo.md                  # 功能迭代与验证记录
verification-notes.md    # 浏览器、构建和回归验证记录
package.json              # 依赖与开发脚本
```

## Agnes 接口行为

动态裁判接口会将当前案件信息与完整对话记录发送给 Agnes，并要求返回结构化 JSON。服务端兼容常见的 `content`、`output_text`、`text`、`reasoning_content` 和嵌套响应字段；当上游返回空判断时，会使用安全的“无关”结果，避免游戏回合被阻断。

结算接口会要求 Agnes 返回 `verdict`、`truth`、`roast`、`performance` 和 `style`。服务端兼容 Markdown 代码围栏、嵌套 `result/data/output/response/settlement` 结构及常见字段别名，并对部分正确、正确和未命中进行明确归一化。请求超时、限流和上游错误会进入可恢复的错误流程。

## 设计与交互原则

项目的视觉主题是深蓝、暖橙和旧档案纸张质感组成的“午夜档案室”。聊天区域优先保证可读性，输入框固定在交互区域底部；关键线索通过徽章、列表和短暂高亮强化；结算过程通过加载过渡和弹窗形成明确的阶段感。

界面遵循“低干扰、强反馈”的交互原则：提问时显示 Agnes 分析状态，提交答案时根据判定自动进入本局结算，切换案件和重新开局则明确区分为两种不同操作。动画会尊重用户的 `prefers-reduced-motion` 设置。

## 测试与验证

项目包含 Agnes 响应归一化、空响应安全降级、结算字段兼容、答案判定和认证相关的 Vitest 测试。浏览器回归覆盖动态提问、线索更新、案件切换、同题重新开局、正确答案自动结算、错误答案手动结算、移动端布局以及按钮几何对齐。

在提交代码前，建议依次运行：

```bash
pnpm check && pnpm test && pnpm build
pnpm test:agnes-isolation
```

## 部署

项目已配置为 Manus WebDev 全栈项目。生产环境需要在项目 Secrets 中提供 `AGNES_API_KEY`，保存 checkpoint 后会按照项目托管设置自动发布。

## 许可证

项目使用 MIT License。具体以仓库中的许可证文件和托管平台配置为准。


## 动态换题与手机端集成验证

运行 `pnpm test:case-flow` 可执行正式 Playwright 浏览器集成测试。该测试在 390px 手机视口下确认固定首题能够通过“更换汤面”切换到 Agnes 题目，输入框能够填写并发送问题，同时模拟首次网络失败后确认出现“重试获取汤面”，再次点击后题面成功更新。测试脚本保存在 `scripts/verify-case-flow.mjs`，可通过 `PREVIEW_URL` 环境变量切换待测预览地址。
