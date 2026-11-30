import assert from 'node:assert/strict';
import test from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import {
  Group,
  Rect,
  TextShape,
  type EditorEvent,
  type ReadonlyDocumentView,
  type ReadonlyShapeView,
  type Shape,
  type ShapeProvider,
  type ShapeReadContext,
  type SvgRepository,
  type TreeDecorator,
  type TreeLineContext,
} from '../src/extension/index.js';
import { SvgDocument } from '../src/domain/SvgDocument.js';
import { SvgCodec } from '../src/infrastructure/SvgCodec.js';

class MemoryRepo implements SvgRepository {
  readonly files = new Map<string, string>();
  rejectWrite = false;
  codec?: SvgCodec;

  async read(path: string): Promise<{ document: SvgDocument; warnings: readonly string[] }> {
    const raw = this.files.get(path);
    if (raw === undefined) throw new Error(`cannot read file: ${path}`);
    return this.codec!.decode(raw);
  }

  async write(path: string, document: SvgDocument): Promise<void> {
    if (this.rejectWrite) throw new Error(`cannot write file: ${path}`);
    this.files.set(path, this.codec!.encode(document));
  }
}

class TestCompositeBox extends Group {
  override readonly type = 'box';

  constructor(id: string, extras: Readonly<Record<string, string>> = {}) {
    super(id, { ...extras, 'data-kind': 'box' });
  }

  override get canUngroup(): boolean {
    return false;
  }

  override validateStructure(): void {
    const rectId = `${this.id}-rect`;
    const labelId = `${this.id}-label`;
    const rect = this.children.find((child) => child.id === rectId);
    const label = this.children.find((child) => child.id === labelId);
    if (!(rect instanceof Rect) || !(label instanceof TextShape)) {
      throw new Error(`composite box ${this.id} requires ${rectId} (rect) and ${labelId} (text)`);
    }
  }

  protected override assertCanDetach(child: Shape): void {
    if (child.id === `${this.id}-rect` || child.id === `${this.id}-label`) {
      throw new Error(`cannot remove required child ${child.id} from composite box ${this.id}`);
    }
  }

  override clone(): TestCompositeBox {
    const copy = new TestCompositeBox(this.id, this.attributes);
    this.cloneChildrenInto(copy);
    return copy;
  }
}

function makeBoxProvider(degradeMalformedWithWarning = false): ShapeProvider {
  return {
    type: 'box',
    svgTag: 'g',
    isContainer: true,
    helpSyntax: 'box <id> <x> <y> <w> <h> "<title>"',
    create(id: string, params: readonly string[]): Shape {
      if (params.length !== 5) throw new Error('invalid parameters for box');
      const [x, y, w, h, title] = [
        Number(params[0]),
        Number(params[1]),
        Number(params[2]),
        Number(params[3]),
        params[4] ?? '',
      ];
      const box = new TestCompositeBox(id);
      box.add(new Rect(`${id}-rect`, x, y, w, h, '#4a90d9'));
      box.add(new TextShape(`${id}-label`, x + 20, y + 35, title));
      return box;
    },
    fromSvg(context: ShapeReadContext): Shape {
      const rect = context.children.find((child) => child.id === `${context.id}-rect`);
      const label = context.children.find((child) => child.id === `${context.id}-label`);
      if (!(rect instanceof Rect) || !(label instanceof TextShape)) {
        if (degradeMalformedWithWarning) {
          context.warn(`warning: degraded malformed box ${context.id} to plain group`);
          const fallback = new Group(context.id, context.attributes);
          for (const child of context.children) fallback.add(child);
          return fallback;
        }
        throw new Error(`malformed composite box ${context.id}`);
      }
      const box = new TestCompositeBox(context.id, context.attributes);
      for (const child of context.children) box.add(child);
      return box;
    },
    formatCreated(shape: Shape, parent?: Group): string {
      const suffix = parent ? ` in ${parent.treeLabel}` : '';
      return `${shape.label} created (${shape.svgTag}#${shape.id} + rect#${shape.id}-rect + text#${shape.id}-label)${suffix}`;
    },
  };
}

class TypeLabelDecorator implements TreeDecorator {
  readonly name = 'type-label';
  decorate(context: TreeLineContext): string | undefined {
    if (context.kind === 'shape' && context.shape && context.shape.type !== context.shape.svgTag) {
      return `(${context.shape.type})`;
    }
    return undefined;
  }
}

class DirtyStarDecorator implements TreeDecorator {
  readonly name = 'dirty-star';
  readonly events: EditorEvent[] = [];
  private savedSnapshot: ReadonlyDocumentView | undefined;
  private hasSave = false;

  onEditorEvent(event: EditorEvent): void {
    this.events.push(event);
    if (event.type === 'save' || event.type === 'read') {
      this.savedSnapshot = event.document;
      this.hasSave = true;
    } else if (event.type === 'init') {
      this.savedSnapshot = undefined;
      this.hasSave = false;
    }
  }

  decorate(context: TreeLineContext): string | undefined {
    if (!this.hasSave || this.savedSnapshot === undefined) {
      return context.kind === 'root' ? '*' : undefined;
    }
    if (context.kind === 'root') {
      return this.sameDocument(context.document, this.savedSnapshot) ? undefined : '*';
    }
    const shape = context.shape!;
    const saved = this.savedSnapshot.findShape(shape.id);
    return saved && this.sameShape(shape, saved) ? undefined : '*';
  }

  private sameDocument(left: ReadonlyDocumentView, right: ReadonlyDocumentView): boolean {
    if (left.width !== right.width || left.height !== right.height || left.elementCount !== right.elementCount) {
      return false;
    }
    if (left.children.length !== right.children.length) return false;
    return left.children.every((child, index) => this.sameShapeSubtree(child, right.children[index]!));
  }

  private sameShapeSubtree(left: ReadonlyShapeView, right: ReadonlyShapeView): boolean {
    if (!this.sameShape(left, right) || left.children.length !== right.children.length) return false;
    return left.children.every((child, index) => this.sameShapeSubtree(child, right.children[index]!));
  }

  private sameShape(left: ReadonlyShapeView, right: ReadonlyShapeView): boolean {
    if (left.id !== right.id || left.type !== right.type || left.parentId !== right.parentId) return false;
    if (left.textContent !== right.textContent) return false;
    const leftEntries = Object.entries(left.attributes);
    const rightEntries = Object.entries(right.attributes);
    if (leftEntries.length !== rightEntries.length) return false;
    return leftEntries.every(([key, value]) => right.attributes[key] === value);
  }
}

test('zero decorators preserves exact Phase 1 tree and tree <id> output', async () => {
  const runtime = AppRuntime.create();
  await runtime.runner.run('init 800 600');
  await runtime.runner.run('create g markers');
  await runtime.runner.run('create rect r1 10 20 30 40 #fff in markers');
  assert.deepEqual(await runtime.runner.run('tree'), [
    'svg (800x600)',
    '└── g#markers',
    '    └── rect#r1  x=10 y=20 w=30 h=40 fill=#fff',
  ]);
  assert.deepEqual(await runtime.runner.run('tree markers'), [
    'g#markers',
    '└── rect#r1  x=10 y=20 w=30 h=40 fill=#fff',
  ]);
});

test('multiple TreeDecorators coexist in order on root, subtree root, and leaves while show stays untouched', async () => {
  const repo = new MemoryRepo();
  const runtime = AppRuntime.create({ repository: repo });
  repo.codec = runtime.codec;

  const dirtyStar = new DirtyStarDecorator();
  runtime.activatePlugin({
    name: 'tree-decorators-test',
    activate(ctx) {
      ctx.registerShape(makeBoxProvider());
      ctx.registerTreeDecorator(new TypeLabelDecorator());
      ctx.registerTreeDecorator(dirtyStar);
    },
  });

  await runtime.runner.run('init 800 600');
  await runtime.runner.run('create box n1 120 100 160 60 "开始"');
  await runtime.runner.run('save demo.svg');
  assert.deepEqual(await runtime.runner.run('tree'), [
    'svg (800x600)',
    '└── g#n1 (box)',
    '    ├── rect#n1-rect  x=120 y=100 w=160 h=60 fill=#4a90d9',
    '    └── text#n1-label  (140,135) "开始"',
  ]);

  await runtime.runner.run('set n1-rect fill #f5a623');
  assert.deepEqual(await runtime.runner.run('tree'), [
    'svg (800x600) *',
    '└── g#n1 (box)',
    '    ├── rect#n1-rect  x=120 y=100 w=160 h=60 fill=#f5a623 *',
    '    └── text#n1-label  (140,135) "开始"',
  ]);

  // Subtree root also gets both decorators in registration order: "(box) *" if dirty
  await runtime.runner.run('move n1 10 0');
  const subtree = await runtime.runner.run('tree n1');
  assert.equal(subtree[0], 'g#n1 (box)');
  assert.match(subtree[1]!, /^├── rect#n1-rect .* \*$/);
  assert.match(subtree[2]!, /^└── text#n1-label .* \*$/);

  // `show` must NOT receive tree decorators
  const showOut = await runtime.runner.run('show n1');
  assert.equal(showOut[0], 'box#n1  parent=svg');
});

test('save-point state machine tracks edit -> save -> edit -> undo back to save -> redo and ignores failures', async () => {
  const repo = new MemoryRepo();
  const runtime = AppRuntime.create({ repository: repo });
  repo.codec = runtime.codec;

  const dirtyStar = new DirtyStarDecorator();
  runtime.activatePlugin({
    name: 'star-only',
    activate(ctx) {
      ctx.registerTreeDecorator(dirtyStar);
    },
  });

  await runtime.runner.run('init 400 300');
  assert.match((await runtime.runner.run('tree'))[0]!, /\*$/);

  await runtime.runner.run('create rect r1 0 0 10 10');
  await runtime.runner.run('save out.svg');
  assert.equal((await runtime.runner.run('tree'))[0], 'svg (400x300)');

  await runtime.runner.run('move r1 5 5');
  assert.equal((await runtime.runner.run('tree'))[0], 'svg (400x300) *');
  assert.match((await runtime.runner.run('tree'))[1]!, /\*$/);

  // Undo back to save point clears *
  await runtime.runner.run('undo');
  assert.deepEqual(await runtime.runner.run('tree'), [
    'svg (400x300)',
    '└── rect#r1  x=0 y=0 w=10 h=10',
  ]);

  // Redo makes it dirty again
  await runtime.runner.run('redo');
  assert.equal((await runtime.runner.run('tree'))[0], 'svg (400x300) *');

  // Failed edit & failed save must NOT emit events or mutate save baseline
  const eventCountBefore = dirtyStar.events.length;
  assert.match((await runtime.runner.run('move missing 1 1'))[0]!, /^error:/);
  repo.rejectWrite = true;
  assert.match((await runtime.runner.run('save out.svg'))[0]!, /^error:/);
  assert.equal(dirtyStar.events.length, eventCountBefore);
});

test('throwing TreeDecorator reports error without altering document or history', async () => {
  const runtime = AppRuntime.create();
  runtime.activatePlugin({
    name: 'bad-decorator',
    activate(ctx) {
      ctx.registerTreeDecorator({
        name: 'exploding',
        decorate() {
          throw new Error('decorator crashed');
        },
      });
    },
  });

  await runtime.runner.run('init');
  await runtime.runner.run('create rect r1 0 0 10 10');
  await runtime.runner.run('move r1 2 3');
  await runtime.runner.run('undo');

  const out = await runtime.runner.run('tree');
  assert.deepEqual(out, ['error: tree decorator "exploding" failed: decorator crashed']);

  // History & redo intact
  await runtime.runner.run('redo');
  assert.match((await runtime.runner.run('show r1')).join('\n'), /x=2 y=3/);
});

test('extensible composite container enforces invariants, same-parent reorder, atomic id checks, and SVG round-trip/degrade', async () => {
  const repo = new MemoryRepo();
  const withBox = AppRuntime.create({ repository: repo });
  repo.codec = withBox.codec;
  withBox.activatePlugin({
    name: 'box-test-plugin',
    activate(ctx) {
      ctx.registerShape(makeBoxProvider(false));
    },
  });

  await withBox.runner.run('init 800 600');
  assert.deepEqual(
    await withBox.runner.run('create box n1 120 100 160 60 "开始"'),
    ['box#n1 created (g#n1 + rect#n1-rect + text#n1-label)'],
  );

  // Duplicate subtree id check prevents leaving partial container behind
  assert.deepEqual(
    await withBox.runner.run('create box dup 0 0 10 10 "x"'),
    ['box#dup created (g#dup + rect#dup-rect + text#dup-label)'],
  );
  await withBox.runner.run('create rect clash-label 0 0 1 1');
  assert.deepEqual(
    await withBox.runner.run('create box clash 0 0 10 10 "y"'),
    ['error: id already exists: clash-label'],
  );
  assert.equal(withBox.editor.viewDocument().findShape('clash'), undefined);
  assert.equal(withBox.editor.viewDocument().findShape('clash-rect'), undefined);

  // Composite supports nested box, move, scale, group
  await withBox.runner.run('create box inner 10 20 40 30 "内层" in n1');
  assert.match((await withBox.runner.run('move n1 10 20'))[0]!, /moved by \(10,20\)/);
  assert.match((await withBox.runner.run('show n1-rect')).join('\n'), /x=130 y=120/);
  assert.match((await withBox.runner.run('show inner-rect')).join('\n'), /x=20 y=40/);
  await withBox.runner.run('scale n1 2');
  assert.match((await withBox.runner.run('show n1-rect')).join('\n'), /x=260 y=240 width=320 height=120/);

  // Ungroup rejected
  assert.deepEqual(
    await withBox.runner.run('ungroup n1'),
    ['error: cannot ungroup composite shape: n1'],
  );

  // Deleting or detaching required children rejected
  assert.deepEqual(
    await withBox.runner.run('delete n1-rect'),
    ['error: cannot remove required child n1-rect from composite box n1'],
  );
  assert.deepEqual(
    await withBox.runner.run('addto dup n1-label'),
    ['error: cannot remove required child n1-label from composite box n1'],
  );
  assert.deepEqual(
    await withBox.runner.run('group bad n1-rect'),
    ['error: cannot remove required child n1-rect from composite box n1'],
  );

  // Same-parent z-order reorder of required child IS allowed
  assert.deepEqual(await withBox.runner.run('front n1-rect'), ['rect#n1-rect brought to front']);
  assert.deepEqual(await withBox.runner.run('back n1-rect'), ['rect#n1-rect sent to back']);

  // Save & read back in runtime WITH box plugin restores TestCompositeBox
  await withBox.runner.run('save box.svg');
  await withBox.runner.run('read box.svg');
  assert.ok(withBox.editor.document.requireShape('n1') instanceof TestCompositeBox);

  // Read same SVG in runtime WITHOUT box plugin degrades cleanly to plain Group
  const withoutBox = AppRuntime.create({ repository: repo });
  repo.codec = withoutBox.codec;
  await withoutBox.runner.run('read box.svg');
  const degraded = withoutBox.editor.document.requireShape('n1');
  assert.equal(degraded.type, 'g');
  assert.equal(degraded.attributes['data-kind'], 'box');

  // Malformed box decode: reject strategy vs warning-degrade strategy, and duplicate id always rejected
  repo.files.set('malformed-box.svg', '<svg xmlns="http://www.w3.org/2000/svg"><g id="b1" data-kind="box"><rect id="b1-rect" x="0" y="0" width="10" height="10"/></g></svg>');
  repo.codec = withBox.codec;
  await assert.rejects(withBox.runner.run('read malformed-box.svg').then((out) => {
    if (out[0]?.startsWith('error:')) throw new Error(out[0]);
  }), /malformed composite box b1/);

  const warnDegrade = AppRuntime.create({ repository: repo });
  repo.codec = warnDegrade.codec;
  warnDegrade.activatePlugin({
    name: 'box-warn-degrade',
    activate(ctx) {
      ctx.registerShape(makeBoxProvider(true));
    },
  });
  const warnOut = await warnDegrade.runner.run('read malformed-box.svg');
  assert.equal(warnOut[0], 'warning: degraded malformed box b1 to plain group');
  assert.equal(warnDegrade.editor.document.requireShape('b1').type, 'g');

  repo.files.set('dup-box.svg', '<svg xmlns="http://www.w3.org/2000/svg"><g id="b1" data-kind="box"><rect id="b1" x="0" y="0" width="10" height="10"/></g></svg>');
  const dupOut = await warnDegrade.runner.run('read dup-box.svg');
  assert.match(dupOut[0]!, /^error: invalid SVG: duplicate id: b1/);
});
