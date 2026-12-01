import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import { loadConfigPlugins } from '../src/assembly/loader/PluginLoader.js';

async function tempDirectory(t: TestContext): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'svg loader-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

async function writePackage(directory: string, source: string, manifest: Record<string, unknown> = {}) {
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, 'package.json'), JSON.stringify({
    name: basename(directory), type: 'module', main: './entry.mjs', ...manifest,
  }));
  await writeFile(join(directory, 'entry.mjs'), source);
}

// Each fixture is evaluated by the real module loader in its own temporary package.
function plugin(body: string): string {
  return `
    function command(ctx, name, value = name) {
      ctx.registerCommand({ name, usage: name, description: name,
        create: () => ({ execute: async () => [value] }) });
    }
    function registerAll(ctx, name) {
      ctx.registerShape({ type: name, svgTag: name, isContainer: false, create() {}, fromSvg() {} });
      command(ctx, name);
      ctx.registerTreeDecorator({ name, decorate() {} });
      ctx.registerAttributeHandler({ name, handles() { return false; }, apply() {} });
    }
    export default { activate(ctx, options) { ${body} } };
  `;
}

function allContributions(name: string) {
  return { shapes: [name], commands: [name], decorators: [name], attributes: [name] };
}

async function load(root: string, config: string) {
  const path = join(root, 'plugins.config.json');
  await writeFile(path, config);
  const runtime = AppRuntime.create();
  const errors: string[] = [];
  await loadConfigPlugins(runtime, path, (message) => errors.push(message));
  return { runtime, errors };
}

test('loads local directories and installed ESM packages in config order and passes options', async (t) => {
  const root = await tempDirectory(t);
  await writePackage(join(root, 'local'), plugin('registerAll(ctx, "shared");'), {
    main: './unavailable.cjs',
    exports: { import: './entry.mjs', require: './unavailable.cjs' },
    contributes: allContributions('shared'),
  });
  await writePackage(join(root, 'node_modules', '@fixture', 'tool'), plugin(`
    command(ctx, "tell", options.label.text);
    ctx.registerTreeDecorator({ name: "later", decorate() {} });
  `), {
    name: '@fixture/tool',
    main: './unavailable.cjs',
    exports: { import: './entry.mjs', require: './unavailable.cjs' },
    contributes: { commands: ['tell'], decorators: ['later'] },
  });
  const { runtime, errors } = await load(root, JSON.stringify({ plugins: [
    { module: './local' }, { module: '@fixture/tool', options: { label: { text: 'from config' } } },
  ] }));
  assert.deepEqual(errors, []);
  for (const category of ['shapes', 'commands', 'decorators', 'attributes'] as const) {
    assert.equal(runtime.registry.has(category, 'shared'), true, category);
  }
  assert.deepEqual(runtime.registry.listTreeDecorators().map((decorator) => decorator.name), ['shared', 'later']);
  assert.deepEqual(await runtime.runner.run('tell'), ['from config']);
});

const rollbackCases = [
  {
    cause: 'activate throws',
    tail: 'throw new Error("interrupted");',
    declared: allContributions('pending'),
    error: 'error: plugin failed to activate: broken (interrupted)',
  },
  {
    cause: 'activate returns a rejected promise',
    tail: 'return Promise.reject(new Error("asynchronous failure"));',
    declared: allContributions('pending'),
    error: 'error: plugin failed to activate: broken (activate must be synchronous)',
  },
  {
    cause: 'a category differs from the manifest',
    tail: '',
    declared: { ...allContributions('pending'), decorators: [] },
    error: 'error: plugin manifest mismatch: broken (declared: shapes=[pending] commands=[pending] attributes=[pending], registered: shapes=[pending] commands=[pending] decorators=[pending] attributes=[pending])',
  },
  {
    cause: 'a name repeats within the plugin',
    tail: 'command(ctx, "pending");',
    declared: allContributions('pending'),
    error: 'error: duplicate registration: commands/pending',
  },
  {
    cause: 'a plugin catches its own duplicate registration',
    tail: 'try { command(ctx, "pending"); } catch {}',
    declared: allContributions('pending'),
    error: 'error: duplicate registration: commands/pending',
  },
  {
    cause: 'a plugin throws an error resembling a registry diagnostic',
    tail: 'throw new Error("duplicate registration: commands/other");',
    declared: allContributions('pending'),
    error: 'error: plugin failed to activate: broken (duplicate registration: commands/other)',
  },
  {
    cause: 'a staged provider becomes invalid before the batch commits',
    tail: `
      const provider = { name: "late", usage: "late", description: "staged", create() {} };
      ctx.registerCommand(provider);
      provider.description = null;
    `,
    declared: { ...allContributions('pending'), commands: ['pending', 'late'] },
    error: 'error: plugin failed to activate: broken (invalid command provider "late": usage and description must be strings)',
  },
  {
    cause: 'a name repeats across two plugins',
    tail: 'command(ctx, "keep", "replacement");',
    declared: { ...allContributions('pending'), commands: ['pending', 'keep'] },
    error: 'error: duplicate registration: commands/keep',
  },
];

for (const { cause, tail, declared, error } of rollbackCases) {
  test(`rolls back all four categories and continues when ${cause}`, async (t) => {
    const root = await tempDirectory(t);
    await writePackage(join(root, 'first'), plugin('command(ctx, "keep", "original");'), {
      contributes: { commands: ['keep'] },
    });
    await writePackage(join(root, 'broken'), plugin(`registerAll(ctx, "pending"); ${tail}`), {
      contributes: declared,
    });
    await writePackage(join(root, 'last'), plugin('command(ctx, "later");'), {
      contributes: { commands: ['later'] },
    });
    const { runtime, errors } = await load(root, JSON.stringify({ plugins: [
      { module: './first' }, { module: './broken' }, { module: './last' },
    ] }));
    assert.deepEqual(errors, [error]);
    for (const category of ['shapes', 'commands', 'decorators', 'attributes'] as const) {
      assert.equal(runtime.registry.has(category, 'pending'), false, category);
    }
    assert.deepEqual(await runtime.runner.run('keep'), ['original']);
    assert.deepEqual(await runtime.runner.run('later'), ['later']);
  });
}

test('distinguishes absent modules, missing default exports and module evaluation failures', async (t) => {
  const root = await tempDirectory(t);
  await writePackage(join(root, 'named-only'), 'export const activate = () => {};');
  await writePackage(join(root, 'dependency'), 'import "./missing-dependency.mjs"; export default {};');
  await writePackage(join(root, 'evaluation'), 'throw new Error("at top level"); export default {};');
  await writePackage(join(root, 'valid'), plugin('command(ctx, "after");'), {
    contributes: { commands: ['after'] },
  });
  const modules = ['./absent', '@fixture/absent', './named-only', './dependency', './evaluation', './valid'];
  const { runtime, errors } = await load(root, JSON.stringify({ plugins: modules.map((module) => ({ module })) }));
  assert.equal(errors.length, 5);
  assert.deepEqual(errors.slice(0, 3), [
    'error: plugin not found: ./absent',
    'error: plugin not found: @fixture/absent',
    'error: plugin has no default export: ./named-only',
  ]);
  assert.match(errors[3]!, /^error: plugin failed to load: dependency \(.*missing-dependency\.mjs.*\)$/s);
  assert.equal(errors[4], 'error: plugin failed to load: evaluation (at top level)');
  assert.deepEqual(await runtime.runner.run('after'), ['after']);
});

test('omitted contributions are an empty set; disabled plugins are never evaluated', async (t) => {
  const root = await tempDirectory(t);
  await writePackage(join(root, 'disabled'), `
    import { writeFileSync } from 'node:fs';
    writeFileSync(new URL('../evaluated', import.meta.url), '');
    export default { activate() { throw new Error("disabled"); } };
  `);
  await writePackage(join(root, 'noop'), plugin(''));
  await writePackage(join(root, 'empty'), plugin(''), { contributes: {} });
  await writePackage(join(root, 'undeclared'), plugin('command(ctx, "stray");'));
  const { runtime, errors } = await load(root, JSON.stringify({ plugins: [
    { module: './disabled', enabled: false }, { module: './absent', enabled: false },
    { module: './noop' }, { module: './empty' }, { module: './undeclared' },
  ] }));
  assert.equal(existsSync(join(root, 'evaluated')), false);
  assert.deepEqual(errors, ['error: plugin manifest mismatch: undeclared (declared: (none), registered: commands=[stray])']);
  assert.equal(runtime.registry.has('commands', 'stray'), false);
});

test('manifest names are compared as sets while decorators retain their registration order', async (t) => {
  const root = await tempDirectory(t);
  await writePackage(join(root, 'ordered'), plugin(`
    ctx.registerTreeDecorator({ name: "first", decorate() {} });
    ctx.registerTreeDecorator({ name: "second", decorate() {} });
  `), { contributes: { decorators: ['second', 'first'] } });
  const { runtime, errors } = await load(root, JSON.stringify({ plugins: [{ module: './ordered' }] }));
  assert.deepEqual(errors, []);
  assert.deepEqual(runtime.registry.listTreeDecorators().map((item) => item.name), ['first', 'second']);
});

test('invalid syntax or structure starts with built-ins only, even if an earlier entry is valid', async (t) => {
  const root = await tempDirectory(t);
  await writePackage(join(root, 'valid'), plugin('command(ctx, "extra");'), { contributes: { commands: ['extra'] } });
  const valid = { module: './valid' };
  const invalid = [
    '{', '{}', '{"plugins":{}}',
    ...[null, {}, { module: '' }, { ...valid, enabled: 'yes' }, { ...valid, options: [] }]
      .map((entry) => JSON.stringify({ plugins: [valid, entry] })),
  ];
  for (const config of invalid) {
    const { runtime, errors } = await load(root, config);
    assert.deepEqual(errors, ['error: invalid plugin config'], config);
    assert.equal(runtime.registry.has('commands', 'extra'), false, config);
    assert.equal(runtime.registry.has('commands', 'help'), true, config);
  }
});
