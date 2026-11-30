# Phase 2 扩展接口参考文档（CLI 内核）

本文档提供成员 A（CLI 内核与扩展点）对插件与装配层的完整公开接口签名、生命周期契约、错误诊断约定以及各组对接最小示例。所有接口均来自真实源码实现，统一通过公开出口 [src/extension/index.ts](../src/extension/index.ts) 导出。

---

## 1. 公开导出总览

插件源码只应从 [src/extension/index.ts](../src/extension/index.ts) 导入符号，禁止直接依赖 `src/assembly/`、具体内置命令或具体内置 `ShapeProvider`：

| 分组 | 导出符号 | 类型 | 源文件 |
| --- | --- | --- | --- |
| **领域基类与容器** | `Shape`、`Group`、`SvgDocument`、`Rect`、`Circle`、`Ellipse`、`Line`、`TextShape` | 类 | `src/domain/*.ts` |
| **图形扩展点** | `ShapeProvider`、`ShapeReadContext`、`ShapeFactory` | 接口 / 类 | [ShapeProvider.ts](../src/domain/ShapeProvider.ts)、[ShapeFactory.ts](../src/domain/ShapeFactory.ts) |
| **命令扩展点** | `Command`、`EditCommand`、`EditResult`、`CommandProvider`、`HelpRenderContext`、`CommandRegistry`、`Arguments` | 抽象类 / 接口 / 类 | [Command.ts](../src/application/Command.ts)、[EditCommand.ts](../src/application/EditCommand.ts)、[CommandProvider.ts](../src/application/CommandProvider.ts)、[CommandRegistry.ts](../src/application/CommandRegistry.ts)、[Arguments.ts](../src/application/Arguments.ts) |
| **树装饰扩展点** | `TreeDecorator`、`TreeLineContext`、`EditorEvent`、`EditorEventType`、`TreeFormatter`、`TreeRenderState` | 接口 / 类型 / 类 | [TreeDecorator.ts](../src/application/TreeDecorator.ts)、[TreeFormatter.ts](../src/application/TreeFormatter.ts) |
| **属性扩展点** | `AttributeHandler`、`AttributeTransaction`、`AttributeEditFeedback` | 接口 | [AttributeHandler.ts](../src/application/AttributeHandler.ts) |
| **只读视图** | `ReadonlyDocumentView`、`ReadonlyShapeView`、`ReadonlyDocumentViewSnapshot` | 接口 / 类 | [ReadonlyDocumentView.ts](../src/application/ReadonlyDocumentView.ts) |
| **插件生命周期与注册表** | `Plugin`、`PluginContext`、`PluginManifestContributes`、`RegistrationCategory`、`PluginRegistry`、`StagedPluginContext` | 接口 / 类型 / 类 | [PluginContext.ts](../src/application/PluginContext.ts)、[PluginRegistry.ts](../src/application/PluginRegistry.ts)、[StagedPluginContext.ts](../src/application/StagedPluginContext.ts) |
| **运行宿主与存储端口** | `Editor`、`SvgRepository` | 类 / 接口 | [Editor.ts](../src/application/Editor.ts)、[SvgRepository.ts](../src/application/SvgRepository.ts) |

组合根 [AppRuntime.ts](../src/assembly/AppRuntime.ts) 位于装配层，供启动入口（`main.ts`）、配置加载器及测试构造独立运行时实例。

---

## 2. 接口签名与契约详述

### 2.1 插件入口与暂存注册：`Plugin` / `PluginContext` / `PluginRegistry`

```ts
export type RegistrationCategory = 'shapes' | 'commands' | 'decorators' | 'attributes';

export interface PluginManifestContributes {
  readonly shapes?: readonly string[] | undefined;
  readonly commands?: readonly string[] | undefined;
  readonly decorators?: readonly string[] | undefined;
  readonly attributes?: readonly string[] | undefined;
}

export interface PluginContext {
  registerShape(provider: ShapeProvider): void;
  registerCommand(provider: CommandProvider): void;
  registerTreeDecorator(decorator: TreeDecorator): void;
  registerAttributeHandler(handler: AttributeHandler): void;
}

export interface Plugin {
  readonly name?: string | undefined;
  activate(context: PluginContext, options?: Readonly<Record<string, unknown>>): void;
}
```

**暂存与事务提交（对接成员 B 的代码装配与配置加载器）**：

- `PluginRegistry.activatePlugin(plugin, options?, declaredContributes?)`：
  1. 调用 `beginStaging()` 创建 `StagedPluginContext`。
  2. 执行 `plugin.activate(staged, options)`。
  3. 若传入 `declaredContributes`，调用 `verifyContributes(pluginName, declaredContributes, staged.getRegisteredContributes())` 校验四类集合是否完全一致。
  4. 调用 `staged.commit()`；若任意步骤抛错（含重名、契约违规、清单不一致或插件内部异常），`finally/catch` 中执行 `staged.rollback()` 并向上抛出异常。
- `StagedPluginContext` 还直接暴露给配置加载器：
  - `getRegisteredContributes(): Required<PluginManifestContributes>`：返回本次激活实际注册的四类名称。
  - `commit(): void` / `rollback(): void`：提交前对全部四类注册项做全量冲突预检；一旦提交或回滚，`isClosed` 变为 `true`，再调用任意 `register*` 抛出 `staging session is already closed`。

---

### 2.2 图形扩展点：`ShapeProvider` 与复合容器钩子

```ts
export interface ShapeReadContext {
  readonly id: string;
  readonly tagName: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly textContent: string | undefined;
  readonly children: readonly Shape[];
  warn(message: string): void;
}

export interface ShapeProvider {
  readonly type: string;
  readonly svgTag: string;
  readonly isContainer: boolean;
  readonly helpSyntax?: string | undefined;
  create(id: string, params: readonly string[]): Shape;
  fromSvg(context: ShapeReadContext): Shape;
  formatCreated?(shape: Shape, parent?: Group): string;
}
```

**关键语义与复合容器扩展钩子（对接成员 C）**：

- **`create` 与 `svgTag`**：
  - `type` 为 CLI 创建及插件注册名（如 `box`）；`svgTag` 为写入 XML 的原生标签名（如 `g`）。
  - 自定义容器插件建议把 `data-kind="<type>"` 写入属性，[SvgCodec.readShape](../src/infrastructure/SvgCodec.ts) 与 [ShapeFactory.resolveSvgProvider](../src/domain/ShapeFactory.ts) 按以下优先级解码：
    1. 若属性存在非空 `data-kind` 且注册表中有同名 provider 且其 `svgTag === tagName`，使用该 provider；
    2. 否则按 `tagName` 查找对应原生 provider（如未装 `box` 插件时 `<g data-kind="box">` 自动退化为内置 `g`）；
    3. 均未找到时抛出 `unknown shape type: <tagName> (is the plugin loaded?)`。
- **容器子类可覆写钩子（[Shape.ts](../src/domain/Shape.ts)、[Group.ts](../src/domain/Group.ts)）**：
  - `svgTag`：序列化元素标签（`Group` 默认返回 `'g'`）。
  - `treeLabel`：树行展示前缀，默认 `${this.svgTag}#${this.id}`（例：`g#n1`）。
  - `canUngroup`：返回 `false` 时，`SvgDocument.ungroup(id)` 拒绝解散并报 `cannot ungroup composite shape: <id>`。
  - `validateStructure()`：`SvgDocument.add()`、`Editor.executeEdit()` 提交前与 `AttributeDispatcher` 完成后自动调用，用于校验复合容器的必要子部件不变量。
  - `assertCanDetach(child)`：`Group.remove()` 与 `SvgDocument.group()` / `addTo()` 跨父脱离前检查（通过 `checkDetach()`），用于保护必要子部件不可被 `delete` / `addto` / `group` 移走。
  - **同父级重排豁免**：`SvgDocument.bringFront()` / `sendBack()` 对父容器内子节点直接调用 `Group.add(shape)` 原地调整次序，不触发 `assertCanDetach`。
  - `cloneChildrenInto(target)`：供自定义 `Group` 子类在 `clone()` 中保留具体运行期类型地深拷贝全部子节点。

---

### 2.3 命令扩展点：`Command` / `CommandProvider` / `Editor` 只读视图

```ts
export interface HelpRenderContext {
  readonly shapes: readonly ShapeProvider[];
}

export interface CommandProvider {
  readonly name: string;
  readonly usage: string;
  readonly description: string;
  readonly helpLines?: readonly string[] | undefined;
  renderHelp?(context: HelpRenderContext): readonly string[];
  create(args: readonly string[]): Command;
}
```

- **不可撤销的查询 / 环境命令**：继承 `Command` 并实现 `async execute(editor: Editor): Promise<readonly string[]>`：
  - 只读统计命令（如 `stats`）调用 `editor.viewDocument()` 获取深冻 [ReadonlyDocumentView](../src/application/ReadonlyDocumentView.ts)，按子节点原始顺序深度优先遍历，**不会**改动文档或历史栈。
  - 无文档命令（如 `dir`）不访问 `editor.document` 即可在 `init`/`read` 前执行，可通过 `editor.hasDocument` 查询是否已有文档，且不触发 Phase 1 文档类 IO 屏障。
- **可撤销的编辑命令**：继承 `EditCommand` 并实现 `apply(document: SvgDocument): EditResult`，由 `Editor.executeEdit()` 自动在工作副本执行、校验结构、捕获前后快照并写入一条历史。

---

### 2.4 树装饰扩展点：`TreeDecorator` / `TreeLineContext` / `EditorEvent`

```ts
export type EditorEventType = 'init' | 'read' | 'save' | 'canvas' | 'edit' | 'undo' | 'redo';

export interface EditorEvent {
  readonly type: EditorEventType;
  readonly document: ReadonlyDocumentView;
  readonly filePath?: string | undefined;
  readonly revision: number;
}

export interface TreeLineContext {
  readonly kind: 'root' | 'shape';
  readonly document: ReadonlyDocumentView;
  readonly shape?: ReadonlyShapeView | undefined;
  readonly savedDocument?: ReadonlyDocumentView | undefined;
  readonly revision: number;
  readonly hasSavedBaseline: boolean;
}

export interface TreeDecorator {
  readonly name: string;
  decorate(context: TreeLineContext): string | undefined;
  onEditorEvent?(event: EditorEvent): void;
}
```

- **调用位置与顺序**：[TreeFormatter](../src/application/TreeFormatter.ts) 对 `tree` 根行（`kind: 'root'`）、`tree <id>` 子树根行（`kind: 'shape'`）与每个子孙节点行（`kind: 'shape'`）按注册顺序依次调用所有已注册装饰器的 `decorate(context)`；返回非空且 trim 后非空的字符串以单个空格拼接到行尾；`show <id>` 不经过装饰器。
- **保存点状态机支持**：[Editor](../src/application/Editor.ts) 只在 `init`、`read`、`save`、修改尺寸的 `canvas`、`executeEdit`、`undo`、`redo` **成功后**递增 `revision` 并派发 `EditorEvent`（`read` 和 `save` 更新 `savedBaseline`，`init` 清空 `savedBaseline`；失败操作和只读命令绝不派发事件）。装饰器可将实例自身状态（如已修改集合或保存点快照）封装在装饰器实例字段中，绝不污染内核或使用模块级全局状态。

---

### 2.5 属性扩展点：`AttributeHandler` / `AttributeTransaction` / `AttributeEditFeedback`

```ts
export interface AttributeEditFeedback {
  readonly previousValue?: string | undefined;
  readonly nextValue?: string | undefined;
  readonly output?: string | undefined;
  readonly undoOutput?: string | undefined;
}

export interface AttributeTransaction {
  readonly document: ReadonlyDocumentView;
  findShape(id: string): ReadonlyShapeView | undefined;
  getShape(id: string): ReadonlyShapeView;
  getAttribute(targetShapeId: string, attr: string): string | undefined;
  setAttribute(targetShapeId: string, attr: string, value: string): void;
}

export interface AttributeHandler {
  readonly name: string;
  handles(shapeId: string, attr: string, view: ReadonlyDocumentView): boolean;
  apply(shapeId: string, attr: string, value: string, tx: AttributeTransaction): AttributeEditFeedback | void;
}
```

完整事务规则、多命中拒绝策略与回滚保证见 [ADR 0001](adr/0001-attribute-handler-transaction.md)。

---

### 2.6 运行宿主：`AppRuntime`

位于 [src/assembly/AppRuntime.ts](../src/assembly/AppRuntime.ts)：

```ts
export interface AppRuntimeOptions {
  readonly repository?: SvgRepository | undefined;
}

export class AppRuntime {
  readonly registry: PluginRegistry;
  readonly codec: SvgCodec;
  readonly repository: SvgRepository;
  readonly formatter: TreeFormatter;
  readonly dispatcher: AttributeDispatcher;
  readonly editor: Editor;
  readonly parser: CommandParser;
  readonly runner: CommandRunner;
  readonly cli: Cli;

  static create(options?: AppRuntimeOptions): AppRuntime;
  activatePlugin(
    plugin: Plugin,
    options?: Readonly<Record<string, unknown>>,
    declaredContributes?: PluginManifestContributes,
  ): void;
}
```

每次 `AppRuntime.create()` 生成完全隔离的注册表、编解码器、编辑器和命令运行器，保证多实例及测试之间零注册泄漏。

---

## 3. 错误与契约违规诊断速查表

| 触发场景 | 精确报错文本 | 状态保证 |
| --- | --- | --- |
| 同类重名注册（含与内置项重名） | `duplicate registration: <category>/<name>` | 暂存回滚，已注册项不变 |
| `contributes` 声明与实际注册不一致 | `plugin manifest mismatch: <name> (declared: …, registered: …)` | 暂存回滚，已注册项不变 |
| 注册名称为空或非法提供者结构 | `invalid registration name for <category>: <empty>` / `invalid <kind> ...` | 暂存回滚 |
| 闭合后的暂存上下文再次注册 | `staging session is already closed` | 抛出异常 |
| `create` 或 SVG 读回遇到未注册图形 | `unknown shape type: <type> (is the plugin loaded?)` | 当前文档与历史不变 |
| 执行未注册命令 | `unknown command: <name>` | 当前文档与历史不变 |
| 解散 `canUngroup === false` 的复合容器 | `cannot ungroup composite shape: <id>` | 当前文档与历史不变 |
| 多个 `AttributeHandler` 同时命中 | `conflicting attribute handlers: <id>.<attr> (<sortedNames>)` | 不调用任何 `apply()`，不改文档/历史/路径 |
| `AttributeHandler.apply` 返回 Promise | `attribute handler "<name>" must be synchronous` | 吊销 `tx`，工作副本丢弃 |
| 在 `apply` 返回后继续使用 `tx` | `attribute transaction is no longer active` | 阻止延时写入 |
| `TreeDecorator.decorate` 抛错 | `tree decorator "<name>" failed: <reason>` | 当前文档与历史不变 |

---

## 4. 对接最小示例

### 成员 B（加载器与清单校验）

```ts
const runtime = AppRuntime.create();
runtime.activatePlugin(pluginInstance, parsedOptions, packageJson.contributes);
```

### 成员 C（复合图形 + 属性处理器 + 树装饰器）

```ts
const plugin: Plugin = {
  name: 'demo-box',
  activate(ctx) {
    ctx.registerShape(boxProvider);
    ctx.registerAttributeHandler(boxAttributeHandler);
    ctx.registerTreeDecorator(boxTypeLabelDecorator);
  },
};
```

### 成员 D（只读文档统计命令与无文档目录命令）

```ts
class StatsCommand extends Command {
  override async execute(editor: Editor): Promise<readonly string[]> {
    const view = editor.viewDocument(); // 若未 init/read，按约定抛 no document 错误
    // 递归遍历 view.children 统计叶子与容器，不修改文档也不进入 undo 栈
    return [`... (${view.elementCount})`];
  }
}

class DirCommand extends Command {
  constructor(private readonly fsAdapter: DirectoryReader) { super(); }
  override async execute(_editor: Editor): Promise<readonly string[]> {
    // 不访问 editor.document，未 init/read 时同样可用
    return this.fsAdapter.listCurrentDirectory();
  }
}
```
