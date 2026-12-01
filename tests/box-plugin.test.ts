import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import { Group, PluginRegistry, ReadonlyDocumentViewSnapshot, SvgDocument } from '../src/extension/index.js';
import boxPlugin, { boxContributes } from '../src/plugins/box/index.js';

function runtimeWithBox(): AppRuntime {
  const runtime = AppRuntime.create();
  runtime.activatePlugin(boxPlugin, undefined, boxContributes);
  return runtime;
}

test('box registers its declared extensions and validates parameters without other plugins', () => {
  const registry = new PluginRegistry();
  registry.activatePlugin(boxPlugin, undefined, boxContributes);
  const provider = registry.shapes.require('box');
  assert.throws(() => provider.create('n', ['0', '0', '10', '20']), /usage: create box/);
  assert.throws(() => provider.create('n', ['0x10', '0', '10', '20', 'A']), /invalid number/);
  assert.throws(() => provider.create('n', ['0', '0', '1e999', '20', 'A']), /invalid number/);
  assert.throws(() => provider.create('n', ['0', '0', '10', '-1', 'A']), /height must be non-negative/);
  const doc = new SvgDocument();
  doc.add(provider.create('n', ['1.2e2', '100', '160', '60', '开始']));
  doc.add(new Group('plain', { 'data-kind': 'box' }));
  const document = ReadonlyDocumentViewSnapshot.from(doc);
  const [decorator] = registry.listTreeDecorators();
  assert.ok(decorator);
  assert.equal(decorator.decorate({ kind: 'root', document, revision: 0, hasSavedBaseline: false }), undefined);
  for (const [id, expected] of [['n', '(box)'], ['n-rect', undefined], ['plain', undefined]] as const) {
    assert.equal(decorator.decorate({
      kind: 'shape', document, shape: document.getShape(id), revision: 0, hasSavedBaseline: false,
    }), expected);
  }
  assert.equal(document.getShape('n-rect').attributes.fill, '#4a90d9');
  assert.equal(document.getShape('n-label').attributes.x, '140');
  assert.equal(document.getShape('n-label').attributes.y, '135');
});

test('nested boxes use normal Composite commands and whole-box undo restores the subtree', async () => {
  const { runner, editor } = runtimeWithBox();
  assert.match((await runner.run('help')).join('\n'), /box <id> <x> <y> <w> <h> "<title>"/);
  await runner.run('init');
  await runner.run('create g scene');
  assert.deepEqual(await runner.run('create box n 120 100 160 60 "开始 in 这里" in scene'), [
    'box#n created (g#n + rect#n-rect + text#n-label) in g#scene',
  ]);
  await runner.run('create box inner 140 110 80 30 "子节点" in n');
  assert.equal((await runner.run('tree n'))[0], 'g#n (box)');
  assert.equal((await runner.run('tree scene'))[0], 'g#scene');
  assert.match((await runner.run('show n'))[0] ?? '', /^box#n  parent=g#scene$/);
  assert.equal(editor.viewDocument().getShape('inner').parentId, 'n');

  assert.deepEqual(await runner.run('move n 5 10'), ['box#n moved by (5,10)']);
  assert.equal(editor.viewDocument().getShape('n-label').textContent, '开始 in 这里');
  assert.equal(editor.viewDocument().getShape('n-label').attributes.x, '145');
  assert.equal(editor.viewDocument().getShape('inner-rect').attributes.y, '120');
  assert.deepEqual(await runner.run('undo'), ['box#n moved back by (-5,-10)']);
  assert.equal(editor.viewDocument().getShape('inner-rect').attributes.y, '110');

  await runner.run('create circle outside 1 2 3');
  await runner.run('group cluster n outside');
  assert.equal(editor.viewDocument().getShape('n').parentId, 'cluster');
  const grouped = await runner.run('tree');
  await runner.run('delete n');
  for (const id of ['n', 'n-rect', 'n-label', 'inner', 'inner-rect', 'inner-label']) {
    assert.equal(editor.viewDocument().findShape(id), undefined);
  }
  await runner.run('undo');
  assert.deepEqual(await runner.run('tree'), grouped);
});

test('conflicts on any box subtree id leave the document and pending redo intact', async () => {
  for (const id of ['n', 'n-rect', 'n-label']) {
    const { runner } = runtimeWithBox();
    await runner.run('init');
    await runner.run('create g parent');
    await runner.run(`create rect ${id} 0 0 1 1 in parent`);
    await runner.run('create circle probe 0 0 1');
    await runner.run('undo');
    const before = await runner.run('tree');
    assert.deepEqual(await runner.run('create box n 0 0 100 40 "blocked"'), [`error: id already exists: ${id}`]);
    assert.deepEqual(await runner.run('tree'), before);
    assert.deepEqual(await runner.run('redo'), ['circle#probe created']);
  }
});

test('required box parts cannot be removed or moved out, but can be reordered in place', async () => {
  const { runner, editor } = runtimeWithBox();
  await runner.run('init');
  await runner.run('create g parent');
  await runner.run('create box n 0 0 100 40 "title" in parent');
  await runner.run('create circle spare 1 2 3 in n');
  await runner.run('move n 10 20');
  await runner.run('undo');
  const before = await runner.run('tree');
  assert.deepEqual(await runner.run('ungroup n'), ['error: cannot ungroup composite shape: n']);
  for (const cmd of ['delete n-rect', 'addto parent n-rect', 'group picked spare n-rect']) {
    assert.deepEqual(await runner.run(cmd), ['error: cannot detach required child n-rect from box n']);
    assert.deepEqual(await runner.run('tree'), before);
  }
  assert.deepEqual(await runner.run('delete n-label'), ['error: cannot detach required child n-label from box n']);
  assert.deepEqual(await runner.run('redo'), ['box#n moved by (10,20)']);
  await runner.run('front n-rect');
  await runner.run('back n-label');
  assert.deepEqual(editor.viewDocument().getShape('n').children.map(child => child.id), ['n-label', 'spare', 'n-rect']);
  await runner.run('addto parent spare');
  assert.equal(editor.viewDocument().getShape('spare').parentId, 'parent');
});

test('fill and label each use one reversible edit, while built-in attributes still dispatch normally', async () => {
  const { runner, editor } = runtimeWithBox();
  await runner.run('init');
  await runner.run('create box n 120 100 160 60 "开始"');
  assert.deepEqual(await runner.run('set n fill #f5a623'), ['box#n fill propagated to n-rect']);
  assert.deepEqual(await runner.run('set n label "处理数据 v2"'), ['box#n label updated: "处理数据 v2"']);
  assert.equal(editor.viewDocument().getShape('n').attributes.fill, undefined);
  assert.equal(editor.viewDocument().getShape('n-label').textContent, '处理数据 v2');
  assert.deepEqual(await runner.run('undo'), ['box#n label restored: "开始"']);
  assert.equal(editor.viewDocument().getShape('n-label').textContent, '开始');
  assert.equal(editor.viewDocument().getShape('n-rect').attributes.fill, '#f5a623');
  await runner.run('undo');
  assert.equal(editor.viewDocument().getShape('n-rect').attributes.fill, '#4a90d9');
  assert.deepEqual(await runner.run('redo'), ['box#n fill propagated to n-rect']);
  assert.equal(editor.viewDocument().getShape('n-rect').attributes.fill, '#f5a623');
  assert.deepEqual(await runner.run('redo'), ['box#n label updated: "处理数据 v2"']);
  assert.equal(editor.viewDocument().getShape('n-label').textContent, '处理数据 v2');
  assert.deepEqual(await runner.run('set n-rect fill red'), ['rect#n-rect updated: fill="red"']);
  assert.deepEqual(await runner.run('set n-rect label "invalid"'), ['error: unknown attribute: label']);
});

test('SVG round trip keeps nested boxes and supports lossless plain-group fallback', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'svg-box-round-trip-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'round trip.svg');
  const { runner, editor } = runtimeWithBox();
  await runner.run('init');
  await runner.run('create box n 120 100 160 60 "A & B"');
  await runner.run('create box inner 130 102 20 20 "嵌套" in n');
  await runner.run('set n fill red');
  const expected = await runner.run('tree');
  assert.deepEqual(await runner.run(`save "${file}"`), [`saved to ${file} (6 elements)`]);
  const svg = await readFile(file, 'utf8');
  assert.match(svg, /<g id="n" data-kind="box">/);
  assert.match(svg, /A &amp; B/);
  await runner.run(`read "${file}"`);
  assert.deepEqual(await runner.run('tree'), expected);
  assert.equal(editor.viewDocument().getShape('inner').type, 'box');

  const fallback = AppRuntime.create();
  await fallback.runner.run(`read "${file}"`);
  for (const id of ['n', 'inner']) {
    const shape = fallback.editor.viewDocument().getShape(id);
    assert.equal(shape.type, 'g');
    assert.equal(shape.attributes['data-kind'], 'box');
  }
  assert.deepEqual(await fallback.runner.run('tree'), expected.map(line => line.replace(' (box)', '')));
  assert.deepEqual(await fallback.runner.run('set n label "invalid"'), ['error: unknown attribute: label']);
});

test('malformed box read and duplicate IDs preserve document, file path, and both history stacks', async (t) => {
  const directory = await mkdtemp(join(tmpdir(), 'svg-box-invalid-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const original = join(directory, 'original.svg');
  const invalid = join(directory, 'bad.svg');
  const { runner, editor } = runtimeWithBox();
  await runner.run('init');
  await runner.run('create box n 0 0 100 40 "title"');
  await runner.run(`save "${original}"`);
  await runner.run('set n fill red');
  await runner.run('set n label "later"');
  await runner.run('undo');
  const before = await runner.run('tree');
  const rect = '<rect id="n-rect" width="100" height="40"/>';
  const label = '<text id="n-label">title</text>';
  const cases: Array<[string, RegExp]> = [
    [rect, /box n requires direct children/],
    [`<circle id="n-rect"/>${label}`, /box n requires direct children/],
    [`${rect}<g id="sub">${label}</g>`, /box n requires direct children/],
    [`${rect}${label}${rect}`, /duplicate id: n-rect/],
  ];
  for (const [children, diagnostic] of cases) {
    await writeFile(invalid, `<svg xmlns="http://www.w3.org/2000/svg"><g id="n" data-kind="box">${children}</g></svg>`);
    const [message] = await runner.run(`read "${invalid}"`);
    assert.match(message ?? '', /^error: invalid SVG:/);
    assert.match(message ?? '', diagnostic);
    assert.deepEqual(await runner.run('tree'), before);
    assert.equal(editor.currentPath, original);
  }
  assert.deepEqual(await runner.run('redo'), ['box#n label updated: "later"']);
  await runner.run('undo');
  await runner.run('undo');
  assert.equal(editor.viewDocument().getShape('n-rect').attributes.fill, '#4a90d9');
});
