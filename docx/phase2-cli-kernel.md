# Lab1 Phase 2 实施计划书 · 成员 A · CLI 内核与扩展点

- **仓库**：[MAK1MAAaa/se_lab01](https://github.com/MAK1MAAaa/se_lab01)，克隆地址 `https://github.com/MAK1MAAaa/se_lab01.git`。
- **基线**：Phase 1 的 `final` 指向 [e422167](https://github.com/MAK1MAAaa/se_lab01/commit/e42216708a9362f8fa2f50491267eebe04db5c88)。从该提交建立 `phase2/cli-kernel` 开发分支，保留 `final` 供兼容性与统计比较。该基线已通过 `npm run check`，含类型检查、34 项测试和构建。
- **任务依据**：[Phase 2 作业原文](</Users/makima/Downloads/phase_cli_2-研-1.md>)，重点为 L52–73、L77–129、L133–201、L205–258、L262–365、L369–391。本文中“原文要求”是验收约束，“方案”是本计划选定的实现决策。接口方法名为提案，首个接口提交时与 B/C/D 对齐。

## 一、成员 A 的交付范围

| 交付 | 原文依据 | 完成条件 |
| --- | --- | --- |
| 四个扩展点与 `PluginContext` | L52–73、L266–274、L317–320 | 提供 `ShapeProvider`、`Command`、`TreeDecorator`、`AttributeHandler`。插件以类或实例实现，只使用内核公开抽象。内核调用扩展点时依赖接口。每一类均有注册、调用和禁用行为的测试证据。 |
| 默认注册与内核迁移 | L69–71、L79、L209、L238、L304、L325–347 | Phase 1 的 6 种图形和 19 条命令通过注册装配。内核以通用注册表查找实现，内置名单位于默认装配。扩展测试用新名称可接通创建、命令、标签和属性，实际 `box` 接入提交的内核与既有插件差异为空。 |
| 属性分发、原子编辑与历史 | L160–201 | `set` 根据匹配数量选择处理路径。一次成功 `set` 只记一条历史，部分修改后抛错恢复整份文档，undo/redo 两栈和路径保持原状。与 C 验证 `box.fill` 和 `box.label`。 |
| Phase 1 全量回归 | L71、L257、L357、L387 | 禁用 Phase 2 新增插件后运行全部 Phase 1 行为测试。固定 transcript 与 `final` 比较原始 stdout、stderr、退出码及 SVG 产物，无字节差异。 |
| 扩展点清单与 ADR 1 | L73、L186–193、L375–377 | 在 `doc/README.md` 提交四项扩展点清单及 ADR 1 正文或仓库内链接，确保评阅者能从表中定位真实调用文件、函数、实现与错误契约。记录 AI 建议中被验证和修正的决策（L11）。 |

## 二、扩展点设计与迁移位置

统一在启动装配处建立每实例注册表。默认装配登记内置实现后向内核注入查询接口，生产 CLI、演示脚本和测试沿用同一装配流程。领域对象封装图形行为和不变量，装配层依赖领域及公开接口。接入插件所需的通用能力须在冻结内核前完成。

| 扩展点 | 当前入口 | 方案与行为约束 |
| --- | --- | --- |
| `PluginContext` | `main.ts` 初始化 CLI，`DemoBuilder` 单独构造依赖 | 提供按类别和稳定注册名登记的窄接口，类别对应 `shapes`、`commands`、`decorators`、`attributes`。向 B 提供暂存上下文、实际注册名集合及整批校验发布所需的注册表接口。同类重名包括与内置项冲突，核对 `duplicate registration: <category>/<name>` 诊断。 |
| `ShapeProvider` | `ShapeFactory.create()`、`fromAttributes()`，`CreateCommand.apply()`、`SvgCodec.readShape()` | 迁移六种内置图形为 provider。以同一当次运行注册表处理 `create` 和 SVG 读回，保存使用标准 SVG 标签并保留属性字节顺序。为可选 `data-kind` 提供通用识别，已注册 provider 按需要读取完整子树，缺少对应 provider 时使用原生标签的 provider。运行时类型以实际实例为准，导入的 `data-kind` 可作为元数据保留。未知创建类型、缺 id 警告及重复 id 拒绝保留。 |
| `Command` | `CommandParser.parse()` → `CommandRunner.run()` → `Command.execute()`，`HelpCommand.execute()` | 注册项提供命令名、用法和 help 文案，以及每次调用创建新命令实例的能力。保留 Phase 1 帮助的顺序、空格、组合行及默认错误。新命令可以声明或自行检查文档前置条件，因此 `dir` 在 `init/read` 前可运行。查询命令用只读文档视图，编辑命令走既有事务。 |
| `TreeDecorator` | `TreeCommand.execute()` → `TreeFormatter.tree()`、`line()`、`branches()` | 全树根行、后代行及 `tree <id>` 子树根行共用标签追加流程。`show` 保留独立格式。装饰器只读节点和文档状态，返回行尾标签。暂定以注册顺序拼接非空标签，和 C 的 ADR 4 统一。零装饰器时每行原样输出。 |
| `AttributeHandler` | `SetCommand.apply()` → `Shape.setAttribute()` 或 `TextShape.setAttribute()` | 在 `SetCommand.apply()` 引入统一分发，命中则进入第三节的处理器规则，零命中由现有 setter 校验与修改。保留默认命令回显与撤销提示。 |

当前代码锚点：[启动入口](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/presentation/main.ts#L6) · [图形工厂](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/domain/ShapeFactory.ts#L17) · [SVG 读回](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/infrastructure/SvgCodec.ts#L114) · [命令解析](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/presentation/CommandParser.ts#L25) · [默认帮助](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/application/commands/HelpCommand.ts#L8) · [树输出](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/application/TreeFormatter.ts#L5) · [set 入口](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/application/commands/SetCommand.ts#L8)。

### 跨成员接缝与负责人

| 对接人 | A 提供和验证的能力 | 组员负责的成果 |
| --- | --- | --- |
| B · 装配与加载 | 提供 `activate(ctx)` 使用的类型和四类注册接口，定义注册名、同类重名错误及暂存表的检查/发布边界。基础测试用进程内装配和隔离注册表跑通。提前把内核、装配、内置实现的路径清单交给 B 供度量与差异核验使用。 | B 在外层实现代码与配置两种正式装配、模块解析、清单比对、加载失败输出、整插件暂存回滚与继续启动，负责双装配 transcript、度量和最终 `p2`。两条装配路径都调用相同注册入口（L262–365、L373–391）。 |
| C · box | 提供可扩展容器的逻辑类型与 SVG 标签区分、完整子树读回、保留具体类型的深克隆，以及通用的解组许可、子部件脱离与结构检查。检查 `delete`、`addto`、`group` 及公开容器修改路径，区分跨父移走与同父重排。沿用新增子树全量 id 校验，结构校验在挂接或事务提交前执行。 | C 决定受保护的必要子部件、残缺 box 的拒绝或降级策略，实现 `box` provider、`fill/label` handler、`(box)` 标签，负责 ADR 3 和两种零内核改动的接入演示（L205–230、L325–347）。 |
| C · modified-star | 行尾标签接口提供根行与具体图形行视图，以及当前已提交文档和最近保存点所需的只读资料。和 C 确定以轻量快照比较还是装饰器的可选成功事件回调交接。验证成功保存、编辑、undo/redo 能让插件识别保存点，失败操作的信息不当作提交。现有质检覆盖保存清空旧历史与保存后首次编辑可撤回。 | C 在装饰器实例字段中封装状态机，确定新建标记、祖先传播及标签拼接顺序，完成和 `(box)` 并存测试与 ADR 4（L234–258）。 |
| D · 命令插件 | 提供保持子节点顺序、逻辑类型及容器标识的只读文档遍历。提供命令注册、帮助追加、未初始化可执行的接入测试。 | D 提供独立的 `stats` 和 `dir` 包、目录访问适配器，以及 VSCode 扩展和验证材料。目录适配器由插件注入，命令注册路径同时支持两种装配（L13–40、L77–129）。 |

容器改造重点核对 `SvgDocument` 的结构入口、`Group` 的子节点变更与克隆，以及 `SvgCodec` 的子树组装顺序。保存点联调应走 `save → 新编辑 → undo`，与 Phase 1 的 IO 历史限制一致。[结构入口](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/domain/SvgDocument.ts#L36) · [Group.clone](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/domain/Group.ts#L39) · [Editor.save](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/application/Editor.ts#L36)。

## 三、ADR 1 拟定决策 · 属性分发与事务回滚

原文 L177–193 提供的是初始接口，选择多命中裁决和事务方案由小组自行完成。采用同步处理、**多命中拒绝**和整文档快照。对一项属性出现多个解释时要求显式解决职责重叠，避免注册顺序改变编辑结果。

1. **访问契约**。保留 `handles` 和 `apply` 两阶段。方案为 `handles(shapeId, attr, view): boolean`，只能通过只读事务视图获取逻辑类型、属性和子部件。`apply(shapeId, attr, value, tx): AttributeEditFeedback | void` 使用受限事务接口查找并修改相关对象。修改接口调用对象公开的已校验方法，支持把 `box.fill` 写到内部矩形、把 `box.label` 写到内部文本。可选的 `AttributeEditFeedback` 只提供虚拟属性修改前后的显示值，供命令生成成功与撤销摘要。
2. **分发规则**。先查目标，再对同一初始视图执行所有 `handles`。零命中走 Phase 1 setter，未知属性保留 `error: unknown attribute: <attr>`。单命中只调用该处理器一次。多命中在调用任何 `apply` 前拒绝，建议固定诊断为 `error: conflicting attribute handlers: <id>.<attr> (<注册名列表>)`，注册名按稳定字典序排序。此错误属于一次 `set` 的运行期冲突，即使两个处理器注册名不同也可能触发。处理器报错沿 CLI 错误通道返回，不尝试默认 setter。
3. **提交点**。一次 `set` 进入一次 `Editor.executeEdit()`。在文档工作副本上执行匹配和修改，完成结构校验后才捕获快照、替换当前文档并记录一次历史。匹配、应用、校验或捕获快照抛错时，工作副本不发布，路径、当前文档及两栈保持原状。事务写能力仅在同步调用期间有效，回收写入口后禁止延后写入。文件、注册表与其他外部副作用不属于文档事务接口。
4. **恢复**。`undo` 恢复前快照，`redo` 恢复后快照，均不再次运行处理器。插件图形和子部件深克隆须保留数据与语义类型。相比差量逆操作，沿用快照可直接覆盖跨图形修改，代价是复制时间与历史内存随文档大小增长。本期记录该取舍，用测试验证完整恢复。

实现依据：[Editor.executeEdit](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/application/Editor.ts#L58) · [EditCommand 快照](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/application/EditCommand.ts#L21) · [History](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/src/application/History.ts#L15)。

## 四、实施顺序与交付节点

| 阶段 | 工作与提交 | 通过条件 |
| --- | --- | --- |
| M0 基线与接口对齐 | 在独立检出目录从 `final` 录制 Phase 1 输出和 SVG。整理公开类型、注册名、help 元数据、容器与保存点能力。把接口草案交给 B/C/D。 | 原版本回放能逐字节复现。各组能据接口草案写测试替身和最小插件，明确每项接缝的负责人。 |
| M1 注册内核与内置迁移 | 提交四类接口和 `PluginContext`，实现每实例注册表与默认装配。逐步迁移六个 provider 和十九条命令，统一 CLI、Codec、帮助与演示入口。 | 现有语义回归和基线字节比较通过。两个运行实例注册隔离，自定义 provider 可 create/read，命令能追加 help。 |
| M2 树与容器能力 | 接入 `TreeDecorator`，实现根行、后代行与子树根的统一追加，补齐 C 所需的公开结构检查与保存点接缝。 | 注册两个测试装饰器可稳定共存，禁用时树输出相同。用测试容器证明解组、跨父移动、删除保护及快照克隆可扩展。 |
| M3 属性分发与事务 | 先补零命中、单命中、多命中和部分写入后抛错测试，再实现分发与受限事务入口。将决策、错误与回滚边界写入 ADR 1。 | 同一 `set` 成功只产生一条历史，undo/redo 一次恢复多字段。失败保留既有 undo/redo 和默认保存路径。 |
| M4 联调、冻结与交付 | 装配 B 用的暂存接口，与 C 验证 box 和双标签，与 D 验证 help 与无文档 `dir`。核验内核清单，将测试、路径与验收依据交给 B。 | `npm run check`、无新增插件的全量字节回归、A 的契约用例通过。插件接入提交满足原文零内核差异判据。扩展点清单与实际调用点一致。 |

M0 后 B/C/D 可按接口并行开发，M1 后树和容器、属性两部分可并行测试。先提交基线，再提交框架迁移、树/容器能力、属性事务和文档。过程节点用普通提交记录，B 统筹在同一远程仓库打 `p2`，Phase 1 的 `final` 继续作为比较基准（L373–391）。

## 五、测试与验收矩阵

**Phase 1 字节回归**。输入 transcript 只保存命令和注释，预期输出与 SVG 夹具单独保存，捕获过程记录基线 SHA、Node 版本、锁文件和命令。同一 Node 与锁文件、相同相对路径、隔离的工作目录下，以原始 `Buffer` 比较 stdout/stderr 与 SVG，并单独比较退出码。保留空格、提示符、空行、行尾和 XML 属性顺序。常规测试读取冻结基线，差异定位到场景和首个不同字节。覆盖原文指定的 Phase 1 §6 基础会话、全部 19 条命令及 6 种图形、无参 REPL、`--help`、成功及失败脚本、引号与中文、缺 id 警告、失败后保留 redo、IO 历史限制和默认保存路径。禁用树标签等所有新增插件后再对照 `final`（L71、L257、L357）。[CLI 现有测试](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/tests/cli.test.ts#L11) · [历史回归](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/tests/editor.test.ts#L265) · [SVG 往返](https://github.com/MAK1MAAaa/se_lab01/blob/e42216708a9362f8fa2f50491267eebe04db5c88/tests/svg-codec.test.ts#L54)。

| 用例 | 预期断言 |
| --- | --- |
| 零命中与单命中 | 普通矩形的 `fill` 正常修改，`label` 保留原错误。单命中只调用该处理器，其他处理器的 `apply` 计数为 0。 |
| 两个不同注册名均命中 | 无任何 `apply` 被调用。调换注册顺序仍得到同一条冲突错误，文档、路径和历史保持不变。 |
| 处理器部分写入后失败 | 先成功编辑至少两次再撤销一次，让两栈均非空。构造一个处理器先改目标与子部件再抛错，用探针确认写入已在副本发生。失败后比对完整树、SVG 字节和路径，再与未执行失败命令的对照会话比较后续 undo/redo，确认失败未入栈、未清 redo、未触发默认 setter。 |
| 单次 set 修改多个字段 | 成功后一次 undo 恢复全部字段，一次 redo 恢复修改结果，处理器调用次数不增加。再次撤销该 `set` 后再撤销一次，跨到上一条编辑。 |
| 与 C 的 box 联调 | `set n1 fill #f5a623` 只改内部矩形，`set n1 label "处理数据 v2"` 改内部文字。两条命令各占一个历史单元，分别验证 undo/redo。无 box provider 读回为普通 `g`，重复 id 拒绝读取。 |
| 四类扩展的启用与禁用 | 测试插件通过一个公开注册入口被加载和调用。移除扩展后，未知命令与类型按旧格式报错、树无标签、属性执行原规则。同类重名拒绝，另一个会话注册不受影响。 |
| 团队交接证据 | A 提供基线夹具、四扩展点契约测试及路径清单。B 按相同插件集合、顺序、options、文件及运行目录执行 A/B 字节对比。C 提供 box A/B 接入提交的路径差异证据，核验路径真实存在（L323–365）。 |

## 六、文档与风险

- **扩展点清单**。正文放在 `doc/README.md`。四项分别列出接口名、职责、注册入口、实际调用的文件名与函数名、已有实现、禁用行为以及违反契约时的报错。写明同类重名、未知名称、装饰器或处理器异常的输出归属，逐条链接对应测试。验收使用实现完成后的路径与函数名。原文 L73、L375。
- **ADR 1**。拟置于 `doc/adr/0001-attribute-handler-transaction.md`，由 `doc/README.md` 链接。记录背景、访问能力、拒绝多命中的理由、输出契约、事务提交和回滚边界、undo/redo 及兼容结果。用测试名称或 transcript 连接决策与证据。B/C 分别维护本组的其他 ADR。原文 L186–201、L377。
- **防止后续接入改动内核**。M2 用测试容器和两个标签验证能力，再冻结接口并交给 C。尚需一致的事项集中到接口评审，包括残缺图形策略、保存点交接和标签顺序。
- **防止默认行为漂移**。每迁一类注册就跑对应字节基线，重点核对帮助顺序、错误优先级、根行空格和 SVG 属性顺序。禁止直接用候选输出刷新基线。
- **防止混淆两种回滚**。A 的属性事务测试验证文档和历史，B 的加载测试验证已成功插件及注册表。两套测试分别验证各自的状态变化，统计与接入提交以共享路径清单为准。
