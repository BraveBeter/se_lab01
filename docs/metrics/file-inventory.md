# CLI 文件清单与职责（按「内核 / 装配处 / 插件」拆分）

> 基线 `final`（`e422167`）→ 目标 `HEAD`（`6adb54e`），由 `npm run metrics` 从 Git 历史自动生成。

## 内核 (Kernel)（53 项）

| 文件路径 | 状态 | 行数 (增量) | 有效代码行 | 函数数 | 圈复杂度 (增量) | 单函数最大 CC | 职责 |
| --- | --- | --- | ---: | ---: | --- | ---: | --- |
| `src/application/Arguments.ts` | unchanged | 29 (0) | 24 | 6 | 11 (0) | 3 | Exports Arguments |
| `src/application/AttributeDispatcher.ts` | added | 60 (+60) | 52 | 6 | 21 (+21) | 11 | Dispatches set commands to registered AttributeHandlers with conflict rejection and atomic fallback rules. |
| `src/application/AttributeHandler.ts` | added | 25 (+25) | 19 | 0 | 0 (0) | 0 | Optional display overrides returned by an AttributeHandler for command/undo summaries. |
| `src/application/Command.ts` | unchanged | 5 (0) | 4 | 0 | 1 (0) | 0 | Exports Command |
| `src/application/CommandProvider.ts` | added | 17 (+17) | 13 | 0 | 0 (0) | 0 | Context provided to CommandProvider.renderHelp when formatting dynamic help output. |
| `src/application/CommandRegistry.ts` | added | 50 (+50) | 42 | 6 | 15 (+15) | 8 | Registry of CommandProvider extensions used by CommandParser and HelpCommand. |
| `src/application/EditCommand.ts` | unchanged | 37 (0) | 30 | 4 | 10 (0) | 3 | Exports EditResult, EditCommand |
| `src/application/Editor.ts` | modified | 131 (+50) | 115 | 14 | 25 (+7) | 5 | Exports Editor |
| `src/application/History.ts` | unchanged | 44 (0) | 38 | 5 | 8 (0) | 2 | Exports History |
| `src/application/PluginContext.ts` | added | 29 (+29) | 21 | 0 | 0 (0) | 0 | Extension categories supported by PluginContext and PluginManifestContributes. |
| `src/application/PluginRegistry.ts` | added | 124 (+124) | 111 | 12 | 45 (+45) | 13 | Per-instance extension registry coordinating committed extensions and transactional plugin staging. |
| `src/application/ReadonlyDocumentView.ts` | added | 86 (+86) | 75 | 7 | 9 (+9) | 2 | Frozen, read-only snapshot view of a single SVG shape for plugins and decorators. |
| `src/application/ScopedAttributeTransaction.ts` | added | 47 (+47) | 37 | 8 | 10 (+10) | 2 | Transaction-scoped write capability revoked as soon as AttributeHandler.apply completes. |
| `src/application/StagedPluginContext.ts` | added | 159 (+159) | 141 | 12 | 40 (+40) | 8 | Committed lookup callbacks plus commit callback provided by PluginRegistry. |
| `src/application/SvgRepository.ts` | unchanged | 6 (0) | 5 | 0 | 0 (0) | 0 | Exports SvgRepository |
| `src/application/TreeDecorator.ts` | added | 29 (+29) | 21 | 0 | 0 (0) | 0 | Event kinds emitted by Editor after successful state-changing operations. |
| `src/application/TreeFormatter.ts` | modified | 92 (+54) | 84 | 12 | 25 (+9) | 7 | Save-point and revision metadata passed to TreeFormatter and TreeDecorator contexts. |
| `src/application/commands/AddToCommand.ts` | unchanged | 19 (0) | 17 | 2 | 3 (0) | 2 | Exports AddToCommand |
| `src/application/commands/BackCommand.ts` | unchanged | 15 (0) | 13 | 2 | 2 (0) | 1 | Exports BackCommand |
| `src/application/commands/CanvasCommand.ts` | unchanged | 14 (0) | 12 | 2 | 3 (0) | 2 | Exports CanvasCommand |
| `src/application/commands/CreateCommand.ts` | modified | 36 (+11) | 34 | 2 | 7 (+2) | 6 | Exports CreateCommand |
| `src/application/commands/DeleteCommand.ts` | unchanged | 16 (0) | 14 | 2 | 3 (0) | 2 | Exports DeleteCommand |
| `src/application/commands/FrontCommand.ts` | unchanged | 15 (0) | 13 | 2 | 2 (0) | 1 | Exports FrontCommand |
| `src/application/commands/GroupCommand.ts` | unchanged | 17 (0) | 15 | 2 | 2 (0) | 1 | Exports GroupCommand |
| `src/application/commands/HelpCommand.ts` | modified | 42 (+5) | 39 | 3 | 7 (+5) | 4 | Exports HelpCommand |
| `src/application/commands/InitCommand.ts` | unchanged | 13 (0) | 11 | 2 | 4 (0) | 3 | Exports InitCommand |
| `src/application/commands/MoveCommand.ts` | unchanged | 20 (0) | 18 | 2 | 2 (0) | 1 | Exports MoveCommand |
| `src/application/commands/ReadCommand.ts` | unchanged | 13 (0) | 11 | 2 | 2 (0) | 1 | Exports ReadCommand |
| `src/application/commands/RedoCommand.ts` | unchanged | 12 (0) | 10 | 2 | 2 (0) | 1 | Exports RedoCommand |
| `src/application/commands/SaveCommand.ts` | unchanged | 13 (0) | 11 | 2 | 3 (0) | 2 | Exports SaveCommand |
| `src/application/commands/ScaleCommand.ts` | unchanged | 16 (0) | 14 | 2 | 2 (0) | 1 | Exports ScaleCommand |
| `src/application/commands/SetCommand.ts` | modified | 19 (-2) | 17 | 2 | 2 (-2) | 1 | Exports SetCommand |
| `src/application/commands/ShowCommand.ts` | modified | 19 (+5) | 17 | 2 | 2 (0) | 1 | Exports ShowCommand |
| `src/application/commands/TreeCommand.ts` | modified | 23 (+9) | 21 | 2 | 3 (0) | 2 | Exports TreeCommand |
| `src/application/commands/UndoCommand.ts` | unchanged | 12 (0) | 10 | 2 | 2 (0) | 1 | Exports UndoCommand |
| `src/application/commands/UngroupCommand.ts` | unchanged | 15 (0) | 13 | 2 | 2 (0) | 1 | Exports UngroupCommand |
| `src/domain/Circle.ts` | unchanged | 13 (0) | 9 | 3 | 4 (0) | 2 | Exports Circle |
| `src/domain/Ellipse.ts` | unchanged | 13 (0) | 9 | 3 | 4 (0) | 2 | Exports Ellipse |
| `src/domain/Group.ts` | modified | 67 (+21) | 53 | 13 | 24 (+4) | 10 | Subclasses may override to prevent removing required composite children. |
| `src/domain/Line.ts` | unchanged | 13 (0) | 9 | 3 | 4 (0) | 2 | Exports Line |
| `src/domain/Rect.ts` | unchanged | 15 (0) | 11 | 3 | 4 (0) | 2 | Exports Rect |
| `src/domain/Shape.ts` | modified | 137 (+5) | 115 | 32 | 52 (+4) | 5 | Common, encapsulated SVG behavior shared by leaves and composite groups. |
| `src/domain/ShapeFactory.ts` | modified | 84 (+6) | 73 | 10 | 27 (+1) | 10 | Registry-backed shape factory that dispatches strictly through registered ShapeProvider instances. |
| `src/domain/ShapeProvider.ts` | added | 23 (+23) | 19 | 0 | 0 (0) | 0 | Read-only context passed to a ShapeProvider when decoding an SVG element. |
| `src/domain/SvgDocument.ts` | modified | 172 (+14) | 150 | 28 | 67 (+6) | 11 | Exports SvgDocument |
| `src/domain/TextShape.ts` | unchanged | 22 (0) | 16 | 5 | 6 (0) | 2 | Exports TextShape |
| `src/extension/index.ts` | added | 43 (+43) | 42 | 0 | 0 (0) | 0 | Module index.ts |
| `src/infrastructure/LocalSvgRepository.ts` | unchanged | 33 (0) | 29 | 3 | 5 (0) | 2 | Exports LocalSvgRepository |
| `src/infrastructure/SvgCodec.ts` | modified | 228 (+13) | 207 | 18 | 82 (+2) | 10 | Converts the supported SVG subset without discarding imported presentation attributes. |
| `src/presentation/Cli.ts` | unchanged | 49 (0) | 46 | 4 | 14 (0) | 10 | Exports Cli |
| `src/presentation/CommandParser.ts` | modified | 15 (-28) | 12 | 2 | 3 (0) | 2 | Exports CommandParser |
| `src/presentation/CommandRunner.ts` | modified | 19 (+1) | 17 | 2 | 5 (0) | 4 | Exports CommandRunner |
| `src/presentation/Tokenizer.ts` | unchanged | 29 (0) | 29 | 1 | 13 (0) | 13 | Exports Tokenizer |

## 装配处 (Assembly)（10 项）

| 文件路径 | 状态 | 行数 (增量) | 有效代码行 | 函数数 | 圈复杂度 (增量) | 单函数最大 CC | 职责 |
| --- | --- | --- | ---: | ---: | --- | ---: | --- |
| `src/assembly/AppRuntime.ts` | added | 59 (+59) | 52 | 6 | 7 (+7) | 2 | Composition root constructing an isolated per-instance CLI runtime and extension registry. |
| `src/assembly/BuiltinPlugin.ts` | added | 200 (+200) | 193 | 25 | 27 (+27) | 2 | Default assembly plugin registering Phase 1's 6 built-in shapes and 19 built-in commands. |
| `src/assembly/shapes/CircleShapeProvider.ts` | added | 35 (+35) | 31 | 3 | 3 (+3) | 1 | Exports CircleShapeProvider |
| `src/assembly/shapes/EllipseShapeProvider.ts` | added | 37 (+37) | 33 | 3 | 3 (+3) | 1 | Exports EllipseShapeProvider |
| `src/assembly/shapes/GroupShapeProvider.ts` | added | 26 (+26) | 22 | 3 | 4 (+4) | 2 | Exports GroupShapeProvider |
| `src/assembly/shapes/LineShapeProvider.ts` | added | 37 (+37) | 33 | 3 | 3 (+3) | 1 | Exports LineShapeProvider |
| `src/assembly/shapes/RectShapeProvider.ts` | added | 37 (+37) | 33 | 3 | 3 (+3) | 1 | Exports RectShapeProvider |
| `src/assembly/shapes/ShapeNumberParser.ts` | added | 23 (+23) | 20 | 3 | 9 (+9) | 4 | Shared numeric and parameter-count parser for built-in ShapeProvider implementations. |
| `src/assembly/shapes/TextShapeProvider.ts` | added | 33 (+33) | 29 | 3 | 5 (+5) | 2 | Exports TextShapeProvider |
| `src/presentation/main.ts` | modified | 3 (-4) | 2 | 0 | 1 (0) | 0 | CLI process entry point wiring AppRuntime |

## 插件 (Plugins)（0 项）

当前提交范围内暂无该类别文件（外置独立插件包待后续节点接入）。
