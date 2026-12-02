import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { type TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';

const main = fileURLToPath(new URL('../src/presentation/main.ts', import.meta.url));
const fixtures = fileURLToPath(new URL('./fixtures/plugin-assembly/', import.meta.url));
const baseline = fileURLToPath(new URL('./fixtures/phase1-baseline/', import.meta.url));
const tsx = import.meta.resolve('tsx');

function temporaryDirectory(t: TestContext): string {
  const directory = mkdtempSync(join(tmpdir(), 'se-lab01-dual-assembly-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

function run(cwd: string, entry: string, args: readonly string[], input = Buffer.alloc(0), nodeArgs: string[] = []) {
  const result = spawnSync(process.execPath, [...nodeArgs, '--import', tsx, entry, ...args], {
    cwd, input, timeout: 20_000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return { stdout: result.stdout, stderr: result.stderr, status: result.status };
}

test('code and config roots produce the same CLI transcript, rollback and saved SVG', (t) => {
  const cwd = temporaryDirectory(t);
  const session = readFileSync(join(fixtures, 'session.txt'));
  const output = join(cwd, 'result.svg');
  const code = run(cwd, join(fixtures, 'code-main.ts'), [], session);
  assert.equal(code.status, 0, code.stderr.toString());
  const svg = readFileSync(output);
  rmSync(output);

  const config = run(cwd, main, ['--config', join(fixtures, 'plugins.config.json')], session);
  assert.deepEqual(config, code);
  assert.deepEqual(readFileSync(output), svg);
  assert.match(svg.toString(), /<rect\b[^>]*id="r1"/);
  const transcript = code.stdout.toString();
  assert.match(transcript, /error: plugin manifest mismatch: fixture-ping \(declared: commands=\[ping\], registered: commands=\[shadow\]\)/);
  assert.match(transcript, /svg> error: unknown command: shadow\nsvg> pong from options\n/);
  assert.doesNotMatch(transcript, /leaked command/);
});

test('code and config select the same conditional package export as the running Node process', (t) => {
  const cwd = temporaryDirectory(t);
  const pluginDir = join(cwd, 'node_modules', 'conditional-plugin');
  mkdirSync(pluginDir, { recursive: true });
  const manifest = {
    name: 'conditional-plugin',
    type: 'module',
    exports: {
      development: './dev.js',
      'node-addons': './addons.js',
      'module-sync': './sync.js',
      import: './plain.js',
    },
    contributes: { commands: ['selected'] },
  };
  writeFileSync(join(pluginDir, 'package.json'), JSON.stringify(manifest));
  for (const [condition, entry] of Object.entries(manifest.exports)) {
    writeFileSync(join(pluginDir, entry), `
      export default { activate(ctx) {
        ctx.registerCommand({ name: 'selected', usage: 'selected', description: 'print export condition',
          create: () => ({ execute: () => [${JSON.stringify(condition)}] }) });
      } };
    `);
  }
  const startCli = new URL('../src/assembly/startCli.ts', import.meta.url).href;
  const codeMain = join(cwd, 'code-root.mjs');
  writeFileSync(codeMain, `
    import { startCli } from ${JSON.stringify(startCli)};
    await startCli(process.argv.slice(2), [
      { module: 'conditional-plugin', load: () => import('conditional-plugin') }
    ], process.cwd());
  `);
  writeFileSync(join(cwd, 'config.json'), '{"plugins":[{"module":"conditional-plugin"}]}');
  writeFileSync(join(cwd, 'commands.txt'), 'selected\n');
  const script = ['--script', 'commands.txt'];
  for (const flags of [[], ['--conditions=development'], ['--no-addons']]) {
    const code = run(cwd, codeMain, script, Buffer.alloc(0), flags);
    const config = run(cwd, main, ['--config', 'config.json', ...script], Buffer.alloc(0), flags);
    assert.equal(code.status, 0, code.stderr.toString());
    assert.match(code.stdout.toString(), /^(development|node-addons|module-sync|import)\n$/);
    assert.deepEqual(config, code, `Node flags: ${flags.join(' ')}`);
  }
});

test('default code assembly and an empty config preserve Phase 1 help and script bytes', (t) => {
  const cwd = temporaryDirectory(t);
  const config = join(cwd, 'empty.json');
  writeFileSync(config, '{"plugins":[]}');
  for (const name of ['phase1-session.txt', 'other.svg']) {
    copyFileSync(join(baseline, 'inputs', name), join(cwd, name));
  }
  for (const assemblyArgs of [[], ['--config', config]]) {
    const help = run(cwd, main, [...assemblyArgs, '--help']);
    assert.equal(help.status, 0, help.stderr.toString());
    assert.deepEqual(help.stdout, readFileSync(join(baseline, 'expected/help/stdout.bin')));
    assert.deepEqual(help.stderr, readFileSync(join(baseline, 'expected/help/stderr.bin')));

    const script = run(cwd, main, [...assemblyArgs, '--script', 'phase1-session.txt']);
    const expected = join(baseline, 'expected', 'phase1-session');
    assert.equal(script.status, 1); // The reference session deliberately includes failing commands.
    assert.deepEqual(script.stdout, readFileSync(join(expected, 'stdout.bin')));
    assert.deepEqual(script.stderr, readFileSync(join(expected, 'stderr.bin')));
    assert.deepEqual(readFileSync(join(cwd, 'demo.svg')), readFileSync(join(expected, 'files/demo.svg')));
    rmSync(join(cwd, 'demo.svg'));
  }
});
