# SVG 编辑器 CLI · Lab1（Phase 1 & Phase 2 内核）

Git 仓库：[https://github.com/MAK1MAAaa/se_lab01](https://github.com/MAK1MAAaa/se_lab01)

Phase 1 基线标签：[final](https://github.com/MAK1MAAaa/se_lab01/tree/final)（当前 `main` 已合入 Phase 2 成员 A 的 CLI 插件式内核与初始代码度量；待全组插件完成后统一打 `p2` 标签）

作业提交文件：[doc/README.md](doc/README.md)，包含仓库地址、架构方案、扩展点清单、过程记录、一致性自查与质量保证手段，可单独提交。

TypeScript 面向对象实现，默认内置六种 SVG 元素与 19 条命令，并已开放四类插件扩展点。架构与过程见 [doc/README.md](doc/README.md)，扩展接口见 [doc/phase2-extension-api.md](doc/phase2-extension-api.md)，Phase 1 逐项验收证据见 [需求复核报告](doc/requirement-checklist.md)，任务原文归档见 [docx/](docx/)（[Phase 1](docx/phase_cli_1.md) · [Phase 2](docx/phase_cli_2-研-1.md)）。

## 运行

需要 Node.js 22 或更新版本。在项目根执行：

```sh
npm ci
npm run cli
```

交互提示符为 svg>，输入 help 查看命令，Ctrl+D 结束。脚本回放不显示提示符；遇到错误仍继续后续命令，最终退出码为 1。

```sh
npm run cli -- --help
npm run cli -- --script examples/flowchart.commands
npm run cli -- --config plugins.config.json --script examples/flowchart.commands
npm run check
npm run metrics
```

流程图脚本保存到项目根的 examples/flowchart.svg，可用浏览器打开。外部 SVG 示例为 [examples/other.svg](examples/other.svg)。

## 使用示例

```text
init 800 600
create g scene
create rect r1 10 20 100 50 #4a90d9 in scene
create text t1 20 50 "开始节点" in scene
move scene 30 10
set r1 fill #f5a623
undo
redo
tree
show r1
save drawing.svg
```

以 # 开头的行是注释，带空格文字使用双引号。id 大小写敏感且文档内唯一，图形命令通过 id 定位。

| 命令 | 语法 |
| --- | --- |
| 新建、读写 | `init [w] [h]` · `read <file.svg>` · `save [file.svg]` |
| 画布 | `canvas [w] [h]` |
| 创建 | `create <type> <id> [params…] [in <containerId>]` |
| 编辑 | `delete <id>` · `move <id> <dx> <dy>` · `scale <id> <factor>` · `set <id> <attr> <value>` |
| 结构 | `group <newGid> <id1> <id2>…` · `ungroup <gid>` · `addto <gid> <id>` |
| 层叠 | `front <id>` · `back <id>` |
| 显示 | `tree [id]` · `show <id>` · `help` |
| 历史 | `undo` · `redo` |

| type | create 的 params |
| --- | --- |
| rect | `<x> <y> <w> <h> [fill]` |
| circle | `<cx> <cy> <r> [fill]` |
| ellipse | `<cx> <cy> <rx> <ry> [fill]` |
| line | `<x1> <y1> <x2> <y2> [stroke]` |
| text | `<x> <y> "content"` |
| g | 无 |

set 支持 fill/stroke/stroke-width、对应类型的几何属性，以及 text 的 text 内容。画布宽高、缩放因子须有限且为正；形状尺寸和 stroke-width 可为零。省略 fill/stroke 时遵循 SVG 默认值。

一次编辑对应一个 undo 单元；成功 init/read/save 或修改 canvas 后禁止撤销重做，直到下一次编辑。无参数 save 使用最近成功 read 的路径；新文档第一次成功 save 建立默认路径，之后另存副本不改变默认路径，init 清空默认路径。例如 read original.svg → save copy.svg → save，最后仍写 original.svg。错误以 error: 开头，失败命令不改变当前文档和历史。

## 实现边界

默认内置装配保持 Phase 1 兼容范围：只内置 `rect`/`circle`/`ellipse`/`line`/`text`/`g`，未加载外部插件时不内置 `box`、`stats`、`dir`、`modified-star`、`path`、`tspan` 或完整 SVG/CSS；扩展能力通过下节的四个插件扩展点接入。输入要求 SVG 命名空间；根尺寸支持无单位数值或 px。缺 id 自动补名并警告，未知元素和畸形输入报错。

transform、字体属性、根 viewBox 等可保留，几何操作使用局部坐标。group/addto/ungroup 不重算世界坐标或补偿父级样式，重挂后可能改变视觉效果；scale 不修改 font-size 等样式。group 在画布根末尾创建并按原树顺序收编；按任务约定，根级组禁止 ungroup。

`npm run check` 包含严格类型检查、全部行为与契约测试及生产构建。具体核验范围见 [工程记录](doc/README.md) 和 [Phase 1 复核报告](doc/requirement-checklist.md)。

## 可视化命令回放（附加展示）

OpenDesign 展示页提供创建、移动、撤销、重做、文字修改和保存的九阶段回放；每一帧都来自实际命令执行后的 SVG 与输出，页面不提供在线编辑接口，也不改变 CLI 作业范围。

```sh
npm run demo:build
python3 -m http.server 8289 --bind 127.0.0.1
```

打开 [OpenDesign 查看器](http://localhost:8289/opendesign/)，选择 `cli-showcase/index.html`；也可直接打开 [命令回放页](http://localhost:8289/opendesign/mockups/cli-showcase/)。

新版 [流程图 SVG](examples/flowchart-polished.svg) 使用字体模板、蓝橙描边和三条 line 组成的箭头。全部操作仍可用原 CLI 回放：

```sh
npm run cli -- --script examples/flowchart-polished.commands
```

`scripts/DemoBuilder.ts` 仅为演示产物生成工具；字体模板只提供 SVG 已支持的根属性，未扩大 set 白名单或新增图形类型。原始 `examples/flowchart.commands` 和 CLI 入口继续保留。

---

## Phase 2：CLI 内核与扩展点（成员 A）

`main` 分支已合入成员 A 的 Phase 2 内核重构（PR #2 已合并，Phase 1 `final` 标签完整保留在 `e422167`）。内核将内置 6 种图形与 19 条命令迁移至显式插件注册机制，对外开放 `ShapeProvider`、`CommandProvider` / `Command`、`TreeDecorator`、`AttributeHandler` 四个扩展点与 `PluginContext` / `PluginRegistry`：

- 扩展点清单、模块依赖图与工程记录：[doc/README.md](doc/README.md#lab1-phase-2cli-内核与扩展点成员-a)
- 完整扩展接口文档（面向插件与装配开发）：[doc/phase2-extension-api.md](doc/phase2-extension-api.md)
- 属性事务 ADR：[doc/adr/0001-attribute-handler-transaction.md](doc/adr/0001-attribute-handler-transaction.md)
- CLI 代码度量报告（由 `npm run metrics` 从 Git 历史自动生成）：[docs/metrics/README.md](docs/metrics/README.md) · [文件清单与职责](docs/metrics/file-inventory.md)
- 需求与实施计划归档：[docx/phase_cli_1.md](docx/phase_cli_1.md) · [docx/phase_cli_2-研-1.md](docx/phase_cli_2-研-1.md) · [docx/phase2-cli-kernel.md](docx/phase2-cli-kernel.md)

成员 A 的基线包含 63 项自动化测试，覆盖 Phase 1 行为与字节基线、Phase 2 内核契约和代码度量。

## Phase 2 双装配加载器（成员 B）

不带 `--config` 时，CLI 使用启动文件中的空插件列表，提供 Phase 1 内置命令和图形。带 `--config plugins.config.json` 时，显式启用成员 C 的 `box` 和 `modified-star`。 [成员 C 交付与验收](doc/README.md#成员-c-交付与验收)

成员 C、D 可以参照测试插件提供可导入的包入口、默认导出的同步 `activate(ctx, options)` 和 `package.json` 中的 `contributes`。运行以下命令可验证加载失败回滚、两种装配的 CLI 输出及 SVG 字节一致性。参见[配置格式与代码接入说明](doc/README.md#双装配使用方法)。

```sh
node --import tsx --test tests/plugin-loader.test.ts tests/plugin-assembly-cli.test.ts
```
