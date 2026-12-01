# ADR 0003 — box 的 SVG 读回与复合结构

状态：已采纳。依据 Phase 2 §3–4 和 Phase 1 §4.4。

## 决策

- `box` 继承公开的 `Group`。创建时按 `<id>-rect` 和 `<id>-label` 派生必要直接子部件的 ID，默认矩形填充为 `#4a90d9`，文本基线为 `(x + 20, y + h / 2 + 5)`。允许附加子元素和嵌套 `box`。`SvgDocument.add` 统一检查新增子树的所有 ID，再将整个子树挂入文档。
- 保存采用标准 SVG `<g data-kind="box">`。启用插件时，`BoxShapeProvider.fromSvg` 保留原有属性和子项顺序，按派生 ID 和类型验证必要子部件。缺件、错型或子部件位于更深层时，拒绝整个读入并由 CLI 输出 `error: invalid SVG: …`。明确报错可以在读入时发现损坏，避免后续 `set` 修改错误的元素。
- 插件禁用时，内置 `g` 提供者保留标记、属性和子树。普通 SVG 工具仍能打开文件，再用插件读取可恢复完整的 `box` 语义。重复 ID 由 SVG 编解码器在派发提供者之前拒绝。
- `canUngroup` 和 `assertCanDetach` 保护必要子部件。禁止解组 `box`，禁止通过 `delete`、`addto` 或 `group` 将必要子部件从其容器移走。同父级 `front` / `back`、子部件几何编辑、整个 `box` 的移动、收编和删除遵循通用 Composite 命令。
- `box-attributes` 仅处理 `box.fill` 和 `box.label`，分别通过 `AttributeTransaction` 修改矩形的 `fill` 和文本的 `text`。编辑器快照负责原子提交和单次撤销、重做；`Box.clone` 保留具体类型和全体子项。

## 验证

`box-plugin.test.ts` 校验注册、子树冲突、结构保护、属性撤销重做、SVG 往返、禁用后的降级及失败读入后的文档、路径和历史。 [box 测试](../../tests/box-plugin.test.ts) · [属性事务 ADR](0001-attribute-handler-transaction.md)
