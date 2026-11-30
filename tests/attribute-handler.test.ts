import assert from 'node:assert/strict';
import test from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import {
  Group,
  Rect,
  TextShape,
  type AttributeHandler,
  type AttributeTransaction,
  type ReadonlyDocumentView,
  type Shape,
  type ShapeProvider,
  type ShapeReadContext,
  type SvgRepository,
} from '../src/extension/index.js';
import { SvgDocument } from '../src/domain/SvgDocument.js';
import { SvgCodec } from '../src/infrastructure/SvgCodec.js';

class MemoryRepo implements SvgRepository {
  readonly files = new Map<string, string>();
  codec?: SvgCodec;

  async read(path: string): Promise<{ document: SvgDocument; warnings: readonly string[] }> {
    const raw = this.files.get(path);
    if (raw === undefined) throw new Error(`cannot read file: ${path}`);
    return this.codec!.decode(raw);
  }

  async write(path: string, document: SvgDocument): Promise<void> {
    this.files.set(path, this.codec!.encode(document));
  }
}

class TestBox extends Group {
  override readonly type = 'box';

  constructor(id: string, extras: Readonly<Record<string, string>> = {}) {
    super(id, { ...extras, 'data-kind': 'box' });
  }

  override get canUngroup(): boolean { return false; }

  override validateStructure(): void {
    const rect = this.children.find((child) => child.id === `${this.id}-rect`);
    const label = this.children.find((child) => child.id === `${this.id}-label`);
    if (!(rect instanceof Rect) || !(label instanceof TextShape)) {
      throw new Error(`malformed composite box ${this.id}`);
    }
  }

  override clone(): TestBox {
    const copy = new TestBox(this.id, this.attributes);
    this.cloneChildrenInto(copy);
    return copy;
  }
}

function makeBoxShapeProvider(): ShapeProvider {
  return {
    type: 'box',
    svgTag: 'g',
    isContainer: true,
    create(id, params) {
      if (params.length !== 5) throw new Error('invalid parameters for box');
      const box = new TestBox(id);
      box.add(new Rect(`${id}-rect`, Number(params[0]), Number(params[1]), Number(params[2]), Number(params[3]), '#4a90d9'));
      box.add(new TextShape(`${id}-label`, Number(params[0]) + 20, Number(params[1]) + 35, params[4] ?? ''));
      return box;
    },
    fromSvg(context: ShapeReadContext): Shape {
      const box = new TestBox(context.id, context.attributes);
      for (const child of context.children) box.add(child);
      return box;
    },
  };
}

test('zero matches preserve built-in setter behavior and unknown attribute errors', async () => {
  const runtime = AppRuntime.create();
  await runtime.runner.run('init');
  await runtime.runner.run('create rect r 0 0 10 20');
  assert.deepEqual(await runtime.runner.run('set r fill red'), ['rect#r updated: fill="red"']);
  assert.deepEqual(await runtime.runner.run('set r label "nope"'), ['error: unknown attribute: label']);
});

test('single matched handler runs while bypass handler apply count remains 0', async () => {
  const runtime = AppRuntime.create();
  let matchedCount = 0;
  let bypassCount = 0;

  runtime.activatePlugin({
    name: 'single-and-bypass',
    activate(ctx) {
      ctx.registerAttributeHandler({
        name: 'bypass-handler',
        handles: () => false,
        apply: () => {
          bypassCount += 1;
        },
      });
      ctx.registerAttributeHandler({
        name: 'rect-theme',
        handles(shapeId, attr, view) {
          return attr === 'theme' && view.getShape(shapeId).type === 'rect';
        },
        apply(shapeId, _attr, value, tx) {
          matchedCount += 1;
          tx.setAttribute(shapeId, 'fill', value === 'warm' ? '#f5a623' : '#4a90d9');
        },
      });
    },
  });

  await runtime.runner.run('init');
  await runtime.runner.run('create rect r 0 0 10 20');
  const out = await runtime.runner.run('set r theme warm');
  assert.deepEqual(out, ['rect#r updated: theme="warm"']);
  assert.equal(matchedCount, 1);
  assert.equal(bypassCount, 0);
  assert.equal(runtime.editor.document.requireShape('r').attributes.fill, '#f5a623');
});

test('multi-match conflict rejects before any apply call regardless of registration order', async () => {
  const runOrder = async (firstFirst: boolean): Promise<{
    errorOut: readonly string[];
    applies: number;
    fill: string | undefined;
    tree: readonly string[];
  }> => {
    const runtime = AppRuntime.create();
    let applies = 0;
    const handlerAlpha: AttributeHandler = {
      name: 'alpha-fill',
      handles: (_id, attr) => attr === 'fill',
      apply: () => { applies += 1; },
    };
    const handlerBeta: AttributeHandler = {
      name: 'beta-fill',
      handles: (_id, attr) => attr === 'fill',
      apply: () => { applies += 1; },
    };

    runtime.activatePlugin({
      name: 'conflicting',
      activate(ctx) {
        if (firstFirst) {
          ctx.registerAttributeHandler(handlerBeta);
          ctx.registerAttributeHandler(handlerAlpha);
        } else {
          ctx.registerAttributeHandler(handlerAlpha);
          ctx.registerAttributeHandler(handlerBeta);
        }
      },
    });

    await runtime.runner.run('init');
    await runtime.runner.run('create rect r 0 0 10 20 blue');
    await runtime.runner.run('move r 5 5');
    await runtime.runner.run('undo');
    const errorOut = await runtime.runner.run('set r fill red');
    const fill = runtime.editor.document.requireShape('r').attributes.fill;
    const tree = await runtime.runner.run('tree');
    // Verify redo is still intact
    assert.deepEqual(await runtime.runner.run('redo'), ['rect#r moved by (5,5)']);
    return { errorOut, applies, fill, tree };
  };

  const orderBA = await runOrder(true);
  const orderAB = await runOrder(false);
  assert.deepEqual(orderBA.errorOut, ['error: conflicting attribute handlers: r.fill (alpha-fill, beta-fill)']);
  assert.deepEqual(orderBA.errorOut, orderAB.errorOut);
  assert.equal(orderBA.applies, 0);
  assert.equal(orderAB.applies, 0);
  assert.equal(orderBA.fill, 'blue');
  assert.deepEqual(orderBA.tree, orderAB.tree);
});

test('handler throwing immediately in handles or apply does not fall back to built-in setter', async () => {
  const runtime = AppRuntime.create();
  runtime.activatePlugin({
    name: 'throwing-handlers',
    activate(ctx) {
      ctx.registerAttributeHandler({
        name: 'handles-throws',
        handles(_id, attr) {
          if (attr === 'stroke') throw new Error('handles failed');
          return false;
        },
        apply() {},
      });
      ctx.registerAttributeHandler({
        name: 'apply-throws',
        handles(_id, attr) {
          return attr === 'fill';
        },
        apply() {
          throw new Error('apply failed');
        },
      });
    },
  });

  await runtime.runner.run('init');
  await runtime.runner.run('create rect r 0 0 10 20 blue');
  assert.deepEqual(await runtime.runner.run('set r stroke black'), ['error: handles failed']);
  assert.equal(runtime.editor.document.requireShape('r').attributes.stroke, undefined);

  assert.deepEqual(await runtime.runner.run('set r fill red'), ['error: apply failed']);
  assert.equal(runtime.editor.document.requireShape('r').attributes.fill, 'blue');
});

test('partial writes across multiple nodes followed by throw roll back draft and preserve undo/redo stacks and path', async () => {
  const setupSession = async (): Promise<{ runtime: AppRuntime; repo: MemoryRepo; probeSawDraftWrite: { value: boolean } }> => {
    const repo = new MemoryRepo();
    const runtime = AppRuntime.create({ repository: repo });
    repo.codec = runtime.codec;
    const probeSawDraftWrite = { value: false };

    runtime.activatePlugin({
      name: 'partial-write-plugin',
      activate(ctx) {
        ctx.registerShape(makeBoxShapeProvider());
        ctx.registerAttributeHandler({
          name: 'partial-fail',
          handles: (_id, attr) => attr === 'fill',
          apply(shapeId, _attr, _value, tx) {
            tx.setAttribute(`${shapeId}-rect`, 'fill', '#000000');
            tx.setAttribute('other', 'stroke', 'purple');
            probeSawDraftWrite.value = tx.getAttribute(`${shapeId}-rect`, 'fill') === '#000000'
              && tx.getAttribute('other', 'stroke') === 'purple';
            throw new Error('abort mid-transaction');
          },
        });
      },
    });

    await runtime.runner.run('init 500 400');
    await runtime.runner.run('create box n1 10 20 100 50 "Title"');
    await runtime.runner.run('create rect other 200 200 40 40 green');
    await runtime.runner.run('save session.svg');
    // Build non-empty undo AND redo stacks
    await runtime.runner.run('move n1 15 25');
    await runtime.runner.run('move other 10 10');
    await runtime.runner.run('undo');
    return { runtime, repo, probeSawDraftWrite };
  };

  const target = await setupSession();
  const control = await setupSession();

  const beforeTree = await target.runtime.runner.run('tree');
  const beforeSvg = target.runtime.codec.encode(target.runtime.editor.document);

  const err = await target.runtime.runner.run('set n1 fill #ff0000');
  assert.deepEqual(err, ['error: abort mid-transaction']);
  assert.equal(target.probeSawDraftWrite.value, true);

  // Full tree, serialized SVG bytes, and currentPath remain identical to pre-failure state
  assert.deepEqual(await target.runtime.runner.run('tree'), beforeTree);
  assert.equal(target.runtime.codec.encode(target.runtime.editor.document), beforeSvg);
  assert.equal(target.runtime.editor.currentPath, 'session.svg');

  // Verify both undo and redo stacks match control session identically
  assert.deepEqual(await target.runtime.runner.run('redo'), await control.runtime.runner.run('redo'));
  assert.deepEqual(await target.runtime.runner.run('tree'), await control.runtime.runner.run('tree'));
  assert.deepEqual(await target.runtime.runner.run('undo'), await control.runtime.runner.run('undo'));
  assert.deepEqual(await target.runtime.runner.run('undo'), await control.runtime.runner.run('undo'));
  assert.deepEqual(await target.runtime.runner.run('tree'), await control.runtime.runner.run('tree'));
});

test('single set modifying multiple nodes/fields forms one undo unit and never re-invokes handler on undo/redo', async () => {
  const runtime = AppRuntime.create();
  let applyCalls = 0;

  runtime.activatePlugin({
    name: 'multi-field-sync',
    activate(ctx) {
      ctx.registerAttributeHandler({
        name: 'palette-sync',
        handles: (_id, attr) => attr === 'palette',
        apply(shapeId, _attr, value, tx) {
          applyCalls += 1;
          const prev = tx.getAttribute(shapeId, 'fill');
          tx.setAttribute(shapeId, 'fill', value);
          tx.setAttribute(shapeId, 'stroke', '#111111');
          tx.setAttribute(shapeId, 'stroke-width', '3');
          tx.setAttribute('buddy', 'fill', value);
          return {
            previousValue: prev,
            nextValue: value,
            output: `rect#${shapeId} palette applied: ${value}`,
            undoOutput: `rect#${shapeId} palette reverted`,
          };
        },
      });
    },
  });

  await runtime.runner.run('init');
  await runtime.runner.run('create rect main 0 0 20 20 #aaaaaa');
  await runtime.runner.run('create rect buddy 30 0 20 20 #bbbbbb');
  await runtime.runner.run('move main 5 5');
  const afterPriorEdit = await runtime.runner.run('tree');

  assert.deepEqual(
    await runtime.runner.run('set main palette #ff5500'),
    ['rect#main palette applied: #ff5500'],
  );
  assert.equal(applyCalls, 1);
  assert.equal(runtime.editor.document.requireShape('main').attributes.fill, '#ff5500');
  assert.equal(runtime.editor.document.requireShape('main').attributes.stroke, '#111111');
  assert.equal(runtime.editor.document.requireShape('main').attributes['stroke-width'], '3');
  assert.equal(runtime.editor.document.requireShape('buddy').attributes.fill, '#ff5500');

  // Single undo reverts all fields across both shapes
  assert.deepEqual(await runtime.runner.run('undo'), ['rect#main palette reverted']);
  assert.equal(applyCalls, 1);
  assert.deepEqual(await runtime.runner.run('tree'), afterPriorEdit);
  assert.equal(runtime.editor.document.requireShape('main').attributes.stroke, undefined);

  // Single redo restores all fields without re-running handler
  assert.deepEqual(await runtime.runner.run('redo'), ['rect#main palette applied: #ff5500']);
  assert.equal(applyCalls, 1);
  assert.equal(runtime.editor.document.requireShape('buddy').attributes.fill, '#ff5500');

  // Two consecutive undos cross back before the prior move edit
  await runtime.runner.run('undo');
  await runtime.runner.run('undo');
  assert.equal(runtime.editor.document.requireShape('main').attributes.x, '0');
});

test('async AttributeHandler is rejected and revoked transaction throws after apply returns', async () => {
  const runtime = AppRuntime.create();
  let leakedTx: AttributeTransaction | undefined;

  runtime.activatePlugin({
    name: 'sync-and-leak-checks',
    activate(ctx) {
      ctx.registerAttributeHandler({
        name: 'async-handler',
        handles: (_id, attr) => attr === 'async-attr',
        apply: (() => Promise.resolve()) as unknown as AttributeHandler['apply'],
      });
      ctx.registerAttributeHandler({
        name: 'leak-tx-handler',
        handles: (_id, attr) => attr === 'leak',
        apply(shapeId, _attr, value, tx) {
          leakedTx = tx;
          tx.setAttribute(shapeId, 'fill', value);
        },
      });
    },
  });

  await runtime.runner.run('init');
  await runtime.runner.run('create rect r 0 0 10 10');

  assert.deepEqual(
    await runtime.runner.run('set r async-attr 1'),
    ['error: attribute handler "async-handler" must be synchronous'],
  );

  await runtime.runner.run('set r leak gold');
  assert.ok(leakedTx !== undefined);
  assert.throws(() => leakedTx!.setAttribute('r', 'fill', 'black'), /attribute transaction is no longer active/);
  assert.throws(() => leakedTx!.getAttribute('r', 'fill'), /attribute transaction is no longer active/);
});

test('box fill and label AttributeHandlers integrate with single-unit undo and redo', async () => {
  const runtime = AppRuntime.create();
  runtime.activatePlugin({
    name: 'box-with-handlers',
    activate(ctx) {
      ctx.registerShape(makeBoxShapeProvider());
      ctx.registerAttributeHandler({
        name: 'box-attributes',
        handles(shapeId: string, attr: string, view: ReadonlyDocumentView): boolean {
          return view.getShape(shapeId).type === 'box' && (attr === 'fill' || attr === 'label');
        },
        apply(shapeId: string, attr: string, value: string, tx: AttributeTransaction) {
          if (attr === 'fill') {
            const rectId = `${shapeId}-rect`;
            const prev = tx.getAttribute(rectId, 'fill');
            tx.setAttribute(rectId, 'fill', value);
            return {
              previousValue: prev,
              nextValue: value,
              output: `box#${shapeId} fill propagated to ${rectId}`,
              undoOutput: `box#${shapeId} fill restored to ${prev ?? '(unset)'}`,
            };
          }
          const labelId = `${shapeId}-label`;
          const prev = tx.getAttribute(labelId, 'text');
          tx.setAttribute(labelId, 'text', value);
          return {
            previousValue: prev,
            nextValue: value,
            output: `box#${shapeId} label updated: ${JSON.stringify(value)}`,
            undoOutput: `box#${shapeId} label restored: ${JSON.stringify(prev ?? '')}`,
          };
        },
      });
    },
  });

  await runtime.runner.run('init 800 600');
  await runtime.runner.run('create box n1 120 100 160 60 "处理数据"');

  assert.deepEqual(
    await runtime.runner.run('set n1 fill #f5a623'),
    ['box#n1 fill propagated to n1-rect'],
  );
  assert.equal(runtime.editor.document.requireShape('n1-rect').attributes.fill, '#f5a623');

  assert.deepEqual(
    await runtime.runner.run('set n1 label "处理数据 v2"'),
    ['box#n1 label updated: "处理数据 v2"'],
  );
  assert.equal(runtime.editor.document.requireShape('n1-label').textContent, '处理数据 v2');

  assert.deepEqual(await runtime.runner.run('undo'), ['box#n1 label restored: "处理数据"']);
  assert.equal(runtime.editor.document.requireShape('n1-label').textContent, '处理数据');

  assert.deepEqual(await runtime.runner.run('undo'), ['box#n1 fill restored to #4a90d9']);
  assert.equal(runtime.editor.document.requireShape('n1-rect').attributes.fill, '#4a90d9');

  await runtime.runner.run('redo');
  await runtime.runner.run('redo');
  assert.equal(runtime.editor.document.requireShape('n1-rect').attributes.fill, '#f5a623');
  assert.equal(runtime.editor.document.requireShape('n1-label').textContent, '处理数据 v2');
});
