import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import { PluginRegistry, ReadonlyDocumentViewSnapshot, Rect, SvgDocument } from '../src/extension/index.js';
import boxPlugin, { boxContributes } from '../src/plugins/box/index.js';
import modifiedStarPlugin, { modifiedStarContributes } from '../src/plugins/modified-star/index.js';

function activateStar(runtime: AppRuntime): void {
  runtime.activatePlugin(modifiedStarPlugin, undefined, modifiedStarContributes);
}

async function tempDirectory(t: TestContext): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'svg-modified-star-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

test('modified-star registers independently and compares attribute values without key order', () => {
  const registry = new PluginRegistry();
  registry.activatePlugin(modifiedStarPlugin, undefined, modifiedStarContributes);
  const [decorator] = registry.listTreeDecorators();
  assert.ok(decorator?.onEditorEvent);
  const savedDocument = new SvgDocument(800, 600, { role: 'img', version: '1.1' });
  savedDocument.add(new Rect('r', 0, 0, 1, 1, undefined, { fill: 'red', stroke: 'black' }));
  decorator.onEditorEvent({ type: 'save', document: ReadonlyDocumentViewSnapshot.from(savedDocument), revision: 1 });

  const reorderedDocument = new SvgDocument(800, 600, { version: '1.1', role: 'img' });
  reorderedDocument.add(new Rect('r', 0, 0, 1, 1, undefined, { stroke: 'black', fill: 'red' }));
  const document = ReadonlyDocumentViewSnapshot.from(reorderedDocument);
  assert.equal(decorator.decorate({ kind: 'root', document, revision: 2, hasSavedBaseline: true }), undefined);
  assert.equal(decorator.decorate({
    kind: 'shape', document, shape: document.getShape('r'), revision: 2, hasSavedBaseline: true,
  }), undefined);
});

test('modified-star follows init, editing, saving, failures, undo to saved content, redo, and read', async (t) => {
  const directory = await tempDirectory(t);
  const file = join(directory, 'drawing.svg');
  const runtime = AppRuntime.create();
  activateStar(runtime);
  const { runner } = runtime;
  await runner.run('init');
  assert.deepEqual(await runner.run('tree'), ['svg (800x600) *']);
  await runner.run('create g parent');
  await runner.run('create text t 20 40 "原始" in parent');
  assert.deepEqual(await runner.run('tree'), [
    'svg (800x600) *', '└── g#parent *', '    └── text#t  (20,40) "原始" *',
  ]);
  await runner.run(`save "${file}"`);
  const savedTree = ['svg (800x600)', '└── g#parent', '    └── text#t  (20,40) "原始"'];
  assert.deepEqual(await runner.run('tree'), savedTree);
  await runner.run('set t text "原始"');
  assert.deepEqual(await runner.run('tree'), savedTree);
  await runner.run('set t text "已编辑"');
  const editedTree = ['svg (800x600) *', '└── g#parent', '    └── text#t  (20,40) "已编辑" *'];
  assert.deepEqual(await runner.run('tree'), editedTree);
  assert.deepEqual(await runner.run('tree t'), ['text#t  (20,40) "已编辑" *']);
  assert.deepEqual(await runner.run('show t'), ['text#t  parent=g#parent', '  x=20 y=40', '  text="已编辑"']);
  assert.match((await runner.run('set t label nope'))[0] ?? '', /^error:/);
  assert.match((await runner.run(`save "${join(directory, 'missing', 'bad.svg')}"`))[0] ?? '', /^error:/);
  assert.match((await runner.run(`read "${join(directory, 'missing.svg')}"`))[0] ?? '', /^error:/);
  assert.deepEqual(await runner.run('tree'), editedTree);
  await runner.run('undo');
  assert.deepEqual(await runner.run('tree'), savedTree);
  await runner.run('redo');
  assert.deepEqual(await runner.run('tree'), editedTree);
  await runner.run(`read "${file}"`);
  assert.deepEqual(await runner.run('tree'), savedTree);
  await runner.run('canvas 640 480');
  assert.deepEqual(await runner.run('tree'), ['svg (640x480) *', ...savedTree.slice(1)]);
  await runner.run('init');
  assert.deepEqual(await runner.run('tree'), ['svg (800x600) *']);
});

test('structural changes mark affected rows, and deleting a node still marks the root', async (t) => {
  const runtime = AppRuntime.create();
  activateStar(runtime);
  const { runner } = runtime;
  await runner.run('init');
  await runner.run('create g outer');
  await runner.run('create g parent in outer');
  await runner.run('create rect first 0 0 2 2 in parent');
  await runner.run('create rect second 1 1 2 2 in parent');
  await runner.run(`save "${join(await tempDirectory(t), 'tree.svg')}"`);

  await runner.run('front first');
  assert.deepEqual(await runner.run('tree'), [
    'svg (800x600) *', '└── g#outer', '    └── g#parent *',
    '        ├── rect#second  x=1 y=1 w=2 h=2', '        └── rect#first  x=0 y=0 w=2 h=2',
  ]);
  await runner.run('undo');
  await runner.run('delete first');
  assert.deepEqual(await runner.run('tree'), [
    'svg (800x600) *', '└── g#outer', '    └── g#parent *', '        └── rect#second  x=1 y=1 w=2 h=2',
  ]);
  await runner.run('undo');
  await runner.run('delete outer');
  assert.deepEqual(await runner.run('tree'), ['svg (800x600) *']);
  await runner.run('undo');
  await runner.run('addto outer first');
  assert.deepEqual(await runner.run('tree'), [
    'svg (800x600) *', '└── g#outer *', '    ├── g#parent *',
    '    │   └── rect#second  x=1 y=1 w=2 h=2', '    └── rect#first  x=0 y=0 w=2 h=2 *',
  ]);
});

test('each activation has its own state and can use a save point from before activation', async (t) => {
  const file = join(await tempDirectory(t), 'late.svg');
  const first = AppRuntime.create();
  await first.runner.run('init');
  await first.runner.run('create g shared');
  await first.runner.run(`save "${file}"`);
  await first.runner.run('set shared fill red');
  activateStar(first);
  const second = AppRuntime.create();
  activateStar(second);
  await second.runner.run(`read "${file}"`);
  assert.deepEqual(await first.runner.run('tree'), ['svg (800x600) *', '└── g#shared  fill=red *']);
  assert.deepEqual(await second.runner.run('tree'), ['svg (800x600)', '└── g#shared']);
  await first.runner.run('undo');
  assert.deepEqual(await first.runner.run('tree'), ['svg (800x600)', '└── g#shared']);
});

test('box and star labels coexist in registration order without changing show', async (t) => {
  const file = join(await tempDirectory(t), 'box.svg');
  const runtime = AppRuntime.create();
  runtime.activatePlugin(boxPlugin, undefined, boxContributes);
  activateStar(runtime);
  const { runner } = runtime;
  await runner.run('init');
  await runner.run('create box n 120 100 160 60 "开始"');
  assert.equal((await runner.run('tree n'))[0], 'g#n (box) *');
  assert.equal((await runner.run('show n'))[0], 'box#n  parent=svg');
  await runner.run(`save "${file}"`);
  assert.equal((await runner.run('tree n'))[0], 'g#n (box)');
  await runner.run('set n label "已编辑"');
  assert.deepEqual(await runner.run('tree n'), [
    'g#n (box)', '├── rect#n-rect  x=120 y=100 w=160 h=60 fill=#4a90d9', '└── text#n-label  (140,135) "已编辑" *',
  ]);

  const reversed = AppRuntime.create();
  activateStar(reversed);
  reversed.activatePlugin(boxPlugin, undefined, boxContributes);
  await reversed.runner.run('init');
  await reversed.runner.run('create box n 120 100 160 60 "开始"');
  assert.equal((await reversed.runner.run('tree n'))[0], 'g#n * (box)');
});
