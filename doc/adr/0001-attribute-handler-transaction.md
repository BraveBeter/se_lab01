# ADR 0001：AttributeHandler 访问契约、冲突裁决与事务回滚

- **状态**：Accepted（Lab1 Phase 2 · 成员 A 内核与扩展点）
- **日期**：2026-11-30
- **需求依据**：Phase 2 需求书第 3 节（`AttributeHandler` 初始接口、多命中冲突、单次 `set` 原子撤销与失败回滚）；Phase 1 [doc/README.md](../README.md#设计模式如何落地) 中的 Memento 快照与工作副本事务模型。

## 1. 背景与需要解决的问题

Phase 2 给出的 `AttributeHandler` 初始接口只描述了 `handles(shapeId, attr)` 与 `apply(shapeId, attr, value)` 的概念边界，尚未冻结以下四项契约：

1. **受控访问**：处理器不直接持有可变领域树或 `SvgDocument`，如何查询目标图形的类型、结构与子部件，并把修改写到目标或子部件（例如 `box` 的 `fill` 写入 `<id>-rect`，`label` 写入 `<id>-label`）。
2. **多处理器命中裁决**：当同一对 `(shapeId, attr)` 被多个已注册处理器声明负责时，如何避免注册顺序悄悄覆盖语义。
3. **原子编辑与单次历史单元**：一次 `set` 内可能修改多个图形或多个字段，如何保证成功时只产生一条 `undo`/`redo` 记录，且撤销/重做不再触发处理器副作用。
4. **失败回滚与兼容性**：当处理器在写入部分字段后抛错时，如何保证当前文档、`filePath`、undo 栈与 redo 栈均保持命令执行前状态，且不回退到内置 setter 掩盖错误。

## 2. 决策

### 2.1 访问契约（两阶段受限接口）

在 [AttributeHandler.ts](../../src/application/AttributeHandler.ts) 中将接口定案为：

```ts
export interface AttributeHandler {
  readonly name: string;
  handles(shapeId: string, attr: string, view: ReadonlyDocumentView): boolean;
  apply(shapeId: string, attr: string, value: string, tx: AttributeTransaction): AttributeEditFeedback | void;
}
```

- **只读匹配视图（`handles`）**：传入 `ReadonlyDocumentView`（由 [ReadonlyDocumentViewSnapshot.from](../../src/application/ReadonlyDocumentView.ts) 深冻结构建），包含 `type`、`svgTag`、`attributes`、`textContent`、`parentId` 和 `children`，不暴露可变 `Shape` 或 `SvgDocument` 引用。
- **受限事务写入口（`apply`）**：传入 [ScopedAttributeTransaction](../../src/application/ScopedAttributeTransaction.ts)，仅提供 `document`（只读视图）、`findShape(id)`、`getShape(id)`、`getAttribute(targetShapeId, attr)` 和 `setAttribute(targetShapeId, attr, value)`。`tx.setAttribute` 在 `Editor.executeEdit` 创建的**工作副本（`working`）**上调用目标图形公开的 `Shape.setAttribute()`（保留字段封装与数值/类型校验）。
- **显示反馈（`AttributeEditFeedback`）**：虚拟或复合属性（如 `box.fill` 传播到子部件、`box.label` 修改内部文本）可返回可选的 `previousValue`、`nextValue`、`output`、`undoOutput`，由内核生成准确的成功与撤销提示。
- **同步约束与写权限回收**：`AttributeDispatcher.dispatch` 在 `try ... finally { tx.revoke(); }` 中同步执行 `apply`；若处理器返回 Promise（thenable），立即抛出 `attribute handler "<name>" must be synchronous`；`apply` 返回或抛错后句柄被吊销，后续任何延时访问都会抛出 `attribute transaction is no longer active`。

### 2.2 分发规则与多命中冲突裁决

[AttributeDispatcher.dispatch](../../src/application/AttributeDispatcher.ts) 按以下确定性规则分发：

1. **目标检查**：先调用 `document.requireShape(shapeId)`，目标不存在直接报 `error: no such shape: <id>`。
2. **全量匹配**：对同一份初始 `ReadonlyDocumentView` 依次调用全部已注册处理器的 `handles(shapeId, attr, initialView)`。
3. **零命中（Phase 1 回退）**：调用 `shape.setAttribute(attr, value)`，保持 Phase 1 原有白名单和 `error: unknown attribute: <attr>`。
4. **单命中**：进入受限事务执行 `handler.apply(...)`，随后执行 `document.validateStructure()` 校验容器不变量。
5. **多命中拒绝**：**拒绝执行任何 `apply`**，将命中处理器注册名按稳定字典序（Unicode 码位序）排序后抛出：
   `conflicting attribute handlers: <shapeId>.<attr> (<name1>, <name2>, ...)`。

**选择“多命中拒绝”而非“优先级覆盖 / 链式组合”的理由**：

- 链式组合会让不同插件以隐式顺序互相覆盖同一属性，插件加载顺序变化即改变编辑结果，难以排查。
- 在当前 CLI 架构中，属性扩展主要用于各图形插件（如 `box`）为自身类型定义专属语义；同一 `(shapeId, attr)` 被两个独立处理器同时认领属于明确的设计冲突，尽早报错能把重叠职责暴露给集成方。

### 2.3 提交点、异常传播与回滚边界

- **提交点**：一次 `set` 只进入一次 [SetCommand.apply](../../src/application/commands/SetCommand.ts) → [Editor.executeEdit](../../src/application/Editor.ts)。只有 `dispatch`、`document.validateStructure()` 和 `command.capture(before, working, result)` 全部成功后，`Editor` 才替换 `this.current`、写入一条 `History.record(command)` 并触发 `'edit'` 事件。
- **失败不回退**：无论在 `handles` 还是 `apply` 中抛错，都直接沿 `CommandRunner` 的单行 `error:` 通道返回，**绝不**转入 Phase 1 默认 `shape.setAttribute`（避免掩盖处理器报错或造成重复修改）。
- **完整回滚**：因为全部写入都只落在工作副本 `working` 上，一旦途中抛错，`working` 随异常栈被丢弃；`this.current`、`this.filePath`、`this.savedBaseline`、`History.undoStack` 和 `History.redoStack` 均维持调用前状态。
- **外部副作用边界**：`AttributeTransaction` 只覆盖内存中的 SVG 文档状态；处理器不得在 `apply` 中执行文件系统写入、修改全局模块状态或变更插件注册表，因为这些外部副作用不在文档快照与 `History` 的恢复范围内。

### 2.4 `undo`/`redo`：整文档快照 vs 差量逆操作

沿用 Phase 1 [EditCommand](../../src/application/EditCommand.ts) 的**整文档深克隆快照**（`before.clone()` / `after.clone()`）：

| 方案 | 优点 | 代价与约束 | 结论 |
| --- | --- | --- | --- |
| **整文档快照（当前采用）** | 天生支持单次 `set` 跨多个节点、多个字段的修改；`undo`/`redo` 直接恢复快照，不再次执行任何 `AttributeHandler`；部分写入抛错时零额外补偿逻辑 | 复制耗时与历史内存随文档节点数和历史深度线性增长；要求插件自定义 `Shape` 子类的 `clone()` 完整复制全部扩展状态 | **本期采用** |
| **差量逆操作（Delta Inverse）** | 内存占用较小 | 处理器需成对返回逆操作或拦截每次写入；跨子部件耦合（如复合不变量）在部分失败和逆向重放时极易出现状态漂移 | 本期不采用 |

## 3. 兼容策略与验证证据

- 未加载自定义 `AttributeHandler` 时，所有内置属性与未知属性报错与 Phase 1 逐字节一致（见 [tests/phase1-baseline.test.ts](../../tests/phase1-baseline.test.ts)）。
- 契约与回归验证全部集中在 [tests/attribute-handler.test.ts](../../tests/attribute-handler.test.ts)：
  - 零命中回退与单命中/旁路计数验证（`zero matches preserve...`、`single matched handler runs...`）；
  - 多命中排序冲突错误与注册顺序无关性（`multi-match conflict rejects...`）；
  - `handles`/`apply` 抛错不回退默认 setter（`handler throwing immediately...`）；
  - 非空 undo/redo 栈与默认路径下，先修改多个节点后抛错，校验工作副本确已写入、失败后整树/SVG 字节/路径/undo/redo 栈与对照会话完全一致（`partial writes across multiple nodes followed by throw...`）；
  - 单次 `set` 修改多节点多字段、一次 `undo`/`redo` 恢复且不再调用处理器（`single set modifying multiple nodes/fields...`）；
  - 异步处理器拒绝与事务结束后写权限回收（`async AttributeHandler is rejected...`）；
  - `box.fill` 与 `box.label` 联调验证（`box fill and label AttributeHandlers integrate...`）。
