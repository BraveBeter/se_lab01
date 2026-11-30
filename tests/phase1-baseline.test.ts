import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

interface ScenarioMeta {
  readonly name: string;
  readonly args: readonly string[];
  readonly stdinFile: string | null;
  readonly copyInputs: readonly string[];
  readonly expectedFiles: readonly string[];
  readonly exitCode: number;
}

interface BaselineMetadata {
  readonly baselineCommit: string;
  readonly baselineTag: string;
  readonly nodeVersion: string;
  readonly lockfileSha256: string;
  readonly scenarios: readonly ScenarioMeta[];
}

const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const fixtureRoot = join(projectRoot, 'tests', 'fixtures', 'phase1-baseline');
const inputsDir = join(fixtureRoot, 'inputs');
const expectedRoot = join(fixtureRoot, 'expected');
const tsxLoader = pathToFileURL(join(projectRoot, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href;
const cliEntryPoint = join(projectRoot, 'src', 'presentation', 'main.ts');
const demoEntryPoint = join(projectRoot, 'scripts', 'DemoBuilder.ts');

function assertBufferEqual(scenario: string, artifact: string, actual: Buffer, expected: Buffer): void {
  if (actual.equals(expected)) return;
  const limit = Math.min(actual.length, expected.length);
  let offset = 0;
  while (offset < limit && actual[offset] === expected[offset]) {
    offset += 1;
  }
  const actualByte = offset < actual.length ? `0x${actual[offset]!.toString(16).padStart(2, '0')}` : 'EOF';
  const expectedByte = offset < expected.length ? `0x${expected[offset]!.toString(16).padStart(2, '0')}` : 'EOF';
  const start = Math.max(0, offset - 24);
  const actualSlice = actual.subarray(start, Math.min(actual.length, offset + 24)).toString('utf8');
  const expectedSlice = expected.subarray(start, Math.min(expected.length, offset + 24)).toString('utf8');
  assert.fail(
    `Byte mismatch in scenario "${scenario}" (${artifact}) at byte offset ${offset}: `
    + `expected ${expectedByte} (len=${expected.length}), actual ${actualByte} (len=${actual.length}).\n`
    + `Expected context: ${JSON.stringify(expectedSlice)}\n`
    + `Actual context:   ${JSON.stringify(actualSlice)}`,
  );
}

const metadata = JSON.parse(readFileSync(join(fixtureRoot, 'metadata.json'), 'utf8')) as BaselineMetadata;

for (const scenario of metadata.scenarios) {
  test(`Phase 1 byte-level compatibility: ${scenario.name}`, () => {
    const workDir = mkdtempSync(join(tmpdir(), `se-lab01-p1-compat-${scenario.name}-`));
    try {
      for (const inputFile of scenario.copyInputs) {
        copyFileSync(join(inputsDir, inputFile), join(workDir, inputFile));
      }
      const stdin = scenario.stdinFile
        ? readFileSync(join(inputsDir, scenario.stdinFile))
        : Buffer.alloc(0);

      const result = spawnSync(
        process.execPath,
        ['--import', tsxLoader, cliEntryPoint, ...scenario.args],
        {
          cwd: workDir,
          input: stdin,
          timeout: 20_000,
        },
      );

      assert.equal(result.error, undefined, String(result.error));
      const expectedDir = join(expectedRoot, scenario.name);
      const expectedExit = (JSON.parse(readFileSync(join(expectedDir, 'exit-code.json'), 'utf8')) as { exitCode: number }).exitCode;
      assert.equal(result.status, expectedExit, `Exit code mismatch in scenario "${scenario.name}"`);

      assertBufferEqual(
        scenario.name,
        'stdout',
        result.stdout ?? Buffer.alloc(0),
        readFileSync(join(expectedDir, 'stdout.bin')),
      );
      assertBufferEqual(
        scenario.name,
        'stderr',
        result.stderr ?? Buffer.alloc(0),
        readFileSync(join(expectedDir, 'stderr.bin')),
      );

      for (const file of scenario.expectedFiles) {
        const actualFile = readFileSync(join(workDir, file));
        const expectedFile = readFileSync(join(expectedDir, 'files', file));
        assertBufferEqual(scenario.name, `file:${file}`, actualFile, expectedFile);
      }
    } finally {
      rmSync(workDir, { recursive: true, force: true });
    }
  });
}

test('Phase 1 DemoBuilder parity: flowchart-polished.svg and timeline.json match Phase 1 artifacts byte-for-byte', () => {
  const workDir = mkdtempSync(join(tmpdir(), 'se-lab01-demo-parity-'));
  try {
    mkdirSync(join(workDir, 'examples'), { recursive: true });
    copyFileSync(
      join(projectRoot, 'examples', 'flowchart-template.svg'),
      join(workDir, 'examples', 'flowchart-template.svg'),
    );

    const result = spawnSync(
      process.execPath,
      ['--import', tsxLoader, demoEntryPoint],
      {
        cwd: workDir,
        encoding: 'utf8',
        timeout: 20_000,
      },
    );

    assert.equal(result.error, undefined, String(result.error));
    assert.equal(result.status, 0, `DemoBuilder failed: ${String(result.stderr)}`);

    assertBufferEqual(
      'demo-builder',
      'examples/flowchart-polished.svg',
      readFileSync(join(workDir, 'examples', 'flowchart-polished.svg')),
      readFileSync(join(projectRoot, 'examples', 'flowchart-polished.svg')),
    );
    assertBufferEqual(
      'demo-builder',
      'opendesign/mockups/cli-showcase/timeline.json',
      readFileSync(join(workDir, 'opendesign', 'mockups', 'cli-showcase', 'timeline.json')),
      readFileSync(join(projectRoot, 'opendesign', 'mockups', 'cli-showcase', 'timeline.json')),
    );
  } finally {
    rmSync(workDir, { recursive: true, force: true });
  }
});
