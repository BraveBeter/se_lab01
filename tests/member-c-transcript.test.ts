import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const entryPoint = fileURLToPath(new URL('./fixtures/member-c-cli.ts', import.meta.url));
const transcriptDir = new URL('../doc/transcript/', import.meta.url);

for (const scenario of [
  { name: 'phase1-box', pluginArgs: [], savedSvg: 'flowchart-box.svg' },
  { name: 'phase2-box-star', pluginArgs: ['--with-star'] },
]) {
  test(`CLI script replays ${scenario.name} with the expected bytes`, async (t) => {
    const cwd = await mkdtemp(join(tmpdir(), 'svg-member-c-transcript-'));
    t.after(() => rm(cwd, { recursive: true, force: true }));
    const input = fileURLToPath(new URL(`${scenario.name}.commands`, transcriptDir));
    const result = spawnSync(process.execPath, [
      '--import', import.meta.resolve('tsx'), entryPoint, ...scenario.pluginArgs, '--script', input,
    ], { cwd, timeout: 15_000 });
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0);
    assert.deepEqual(result.stderr, Buffer.alloc(0));
    const stdout = await readFile(new URL(`${scenario.name}.stdout.txt`, transcriptDir));
    assert.deepEqual(result.stdout, stdout);
    if (scenario.savedSvg !== undefined) {
      const svg = await readFile(new URL(`${scenario.name}.expected.svg`, transcriptDir));
      assert.deepEqual(await readFile(join(cwd, scenario.savedSvg)), svg);
    }
  });
}
