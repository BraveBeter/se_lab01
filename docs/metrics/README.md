# CLI 重构度量报告（`docs/metrics/`）

> 本目录全部数据由 [scripts/GenerateMetrics.ts](../../scripts/GenerateMetrics.ts) 与 [scripts/MetricsAnalyzer.ts](../../scripts/MetricsAnalyzer.ts) 从 Git 历史自动生成，禁止手填。

- **基线提交（base）**：`final` → `e42216708a9362f8fa2f50491267eebe04db5c88`
- **目标提交（target）**：`HEAD` → `6adb54e591ec4e485192c32114779e039c4904c7`
- **复现命令**：`npm run metrics`（打 `p2` 标签后自动对比 `final` 与 `p2`；也可显式执行 `node --import tsx scripts/GenerateMetrics.ts --base final --target p2`）
- **统计范围**：仅计入 CLI 源码（`内核 / 装配处 / 插件`）；排除 `node_modules/`、`dist/`、`tests/`、`scripts/`、`examples/`、`opendesign/`、文档及独立统计的 VSCode 扩展目录。

## 1. 三类拆分汇总与增量对比

| 类别 | 基线文件数 | 目标文件数 | 文件变化 | 基线行数 | 目标行数 | 行数增量 | 基线有效代码行 | 目标有效代码行 | 基线圈复杂度 | 目标圈复杂度 | 圈复杂度增量 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 内核 (Kernel) | 41 | 53 | +12 | 1438 | 2294 | +856 | 1248 | 1988 | 411 | 589 | +178 |
| 装配处 (Assembly) | 1 | 10 | +9 | 7 | 490 | +483 | 6 | 448 | 1 | 65 | +64 |
| 插件 (Plugins) | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| **CLI 合计** | **42** | **63** | **+21** | **1445** | **2784** | **+1339** | **1254** | **2436** | **412** | **654** | **+242** |

## 2. 变更文件圈复杂度增量明细（按绝对增量降序）

完整文件清单与职责见 [file-inventory.md](file-inventory.md)。

| 文件路径 | 归属 | 状态 | 基线行 → 目标行 | 行数变化 | 基线 CC → 目标 CC | CC 变化 | 目标单函数最大 CC |
| --- | --- | --- | --- | ---: | --- | ---: | ---: |
| `src/application/PluginRegistry.ts` | kernel | added | 0 → 124 | +124 | 0 → 45 | +45 | 13 |
| `src/application/StagedPluginContext.ts` | kernel | added | 0 → 159 | +159 | 0 → 40 | +40 | 8 |
| `src/assembly/BuiltinPlugin.ts` | assembly | added | 0 → 200 | +200 | 0 → 27 | +27 | 2 |
| `src/application/AttributeDispatcher.ts` | kernel | added | 0 → 60 | +60 | 0 → 21 | +21 | 11 |
| `src/application/CommandRegistry.ts` | kernel | added | 0 → 50 | +50 | 0 → 15 | +15 | 8 |
| `src/application/ScopedAttributeTransaction.ts` | kernel | added | 0 → 47 | +47 | 0 → 10 | +10 | 2 |
| `src/application/ReadonlyDocumentView.ts` | kernel | added | 0 → 86 | +86 | 0 → 9 | +9 | 2 |
| `src/application/TreeFormatter.ts` | kernel | modified | 38 → 92 | +54 | 16 → 25 | +9 | 7 |
| `src/assembly/shapes/ShapeNumberParser.ts` | assembly | added | 0 → 23 | +23 | 0 → 9 | +9 | 4 |
| `src/assembly/AppRuntime.ts` | assembly | added | 0 → 59 | +59 | 0 → 7 | +7 | 2 |
| `src/application/Editor.ts` | kernel | modified | 81 → 131 | +50 | 18 → 25 | +7 | 5 |
| `src/domain/SvgDocument.ts` | kernel | modified | 158 → 172 | +14 | 61 → 67 | +6 | 11 |
| `src/assembly/shapes/TextShapeProvider.ts` | assembly | added | 0 → 33 | +33 | 0 → 5 | +5 | 2 |
| `src/application/commands/HelpCommand.ts` | kernel | modified | 37 → 42 | +5 | 2 → 7 | +5 | 4 |
| `src/assembly/shapes/GroupShapeProvider.ts` | assembly | added | 0 → 26 | +26 | 0 → 4 | +4 | 2 |
| `src/domain/Group.ts` | kernel | modified | 46 → 67 | +21 | 20 → 24 | +4 | 10 |
| `src/domain/Shape.ts` | kernel | modified | 132 → 137 | +5 | 48 → 52 | +4 | 5 |
| `src/assembly/shapes/EllipseShapeProvider.ts` | assembly | added | 0 → 37 | +37 | 0 → 3 | +3 | 1 |
| `src/assembly/shapes/LineShapeProvider.ts` | assembly | added | 0 → 37 | +37 | 0 → 3 | +3 | 1 |
| `src/assembly/shapes/RectShapeProvider.ts` | assembly | added | 0 → 37 | +37 | 0 → 3 | +3 | 1 |
| `src/assembly/shapes/CircleShapeProvider.ts` | assembly | added | 0 → 35 | +35 | 0 → 3 | +3 | 1 |
| `src/infrastructure/SvgCodec.ts` | kernel | modified | 215 → 228 | +13 | 80 → 82 | +2 | 10 |
| `src/application/commands/CreateCommand.ts` | kernel | modified | 25 → 36 | +11 | 5 → 7 | +2 | 6 |
| `src/application/commands/SetCommand.ts` | kernel | modified | 21 → 19 | -2 | 4 → 2 | -2 | 1 |
| `src/domain/ShapeFactory.ts` | kernel | modified | 78 → 84 | +6 | 26 → 27 | +1 | 10 |
| `src/extension/index.ts` | kernel | added | 0 → 43 | +43 | 0 → 0 | 0 | 0 |
| `src/application/PluginContext.ts` | kernel | added | 0 → 29 | +29 | 0 → 0 | 0 | 0 |
| `src/application/TreeDecorator.ts` | kernel | added | 0 → 29 | +29 | 0 → 0 | 0 | 0 |
| `src/presentation/CommandParser.ts` | kernel | modified | 43 → 15 | -28 | 3 → 3 | 0 | 2 |
| `src/application/AttributeHandler.ts` | kernel | added | 0 → 25 | +25 | 0 → 0 | 0 | 0 |
| `src/domain/ShapeProvider.ts` | kernel | added | 0 → 23 | +23 | 0 → 0 | 0 | 0 |
| `src/application/CommandProvider.ts` | kernel | added | 0 → 17 | +17 | 0 → 0 | 0 | 0 |
| `src/application/commands/TreeCommand.ts` | kernel | modified | 14 → 23 | +9 | 3 → 3 | 0 | 2 |
| `src/application/commands/ShowCommand.ts` | kernel | modified | 14 → 19 | +5 | 2 → 2 | 0 | 1 |
| `src/presentation/main.ts` | assembly | modified | 7 → 3 | -4 | 1 → 1 | 0 | 0 |
| `src/presentation/CommandRunner.ts` | kernel | modified | 18 → 19 | +1 | 5 → 5 | 0 | 4 |

## 3. VSCode 扩展独立统计（不混入 CLI 重构增量）

| 统计项 | 基线（`final`） | 目标（`HEAD`） |
| --- | ---: | ---: |
| VSCode 扩展源文件数 | 0 | 0 |
| VSCode 扩展总行数 | 0 | 0 |
| VSCode 扩展总圈复杂度 | 0 | 0 |

## 4. 度量口径说明

- **行数（Total Lines / Code Lines）**：`Total Lines` 为物理行数（去除末尾单个换行符），`Code Lines` 为剔除注释与空行后的有效代码行。
- **圈复杂度（McCabe Cyclomatic Complexity）**：每个可执行函数/方法/箭头函数基础值为 `1`（纯接口/类型声明文件无可执行体记为 `0`，无函数包装的顶层脚本模块基础值为 `1`），遇到分支决策点（`if`、`for`、`while`、`case`、`catch`（排除 `.catch(...)`）、`&&`、`||`、`??`、`&&=`、`||=`、`??=` 与三元 `?:`（排除可选链 `?.` 与 TS 可选标记 `?:`））各加 `1`。
- **分类口径**：
  - **内核**：`src/domain/**`、`src/application/**`、`src/infrastructure/**`、`src/presentation/**`（不含 `main.ts`）、`src/extension/**`。
  - **装配处**：`src/assembly/**`、`src/loader/**`、`src/presentation/main.ts`。
  - **插件**：`plugins/**`、`src/plugins/**`、`packages/plugin-*/src/**`。
