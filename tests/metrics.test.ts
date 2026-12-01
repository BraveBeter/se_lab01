import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { MetricsGenerator } from '../scripts/GenerateMetrics.js';
import { CyclomaticAnalyzer, FileClassifier } from '../scripts/MetricsAnalyzer.js';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

test('FileClassifier separates kernel, assembly, plugin, vscode, and excluded paths', () => {
  const classifier = new FileClassifier();
  assert.equal(classifier.classify('src/domain/Shape.ts'), 'kernel');
  assert.equal(classifier.classify('src/application/commands/SetCommand.ts'), 'kernel');
  assert.equal(classifier.classify('src/infrastructure/SvgCodec.ts'), 'kernel');
  assert.equal(classifier.classify('src/presentation/CommandParser.ts'), 'kernel');
  assert.equal(classifier.classify('src/extension/index.ts'), 'kernel');

  assert.equal(classifier.classify('src/presentation/main.ts'), 'assembly');
  assert.equal(classifier.classify('src/assembly/AppRuntime.ts'), 'assembly');
  assert.equal(classifier.classify('src/assembly/shapes/RectShapeProvider.ts'), 'assembly');
  assert.equal(classifier.classify('src/loader/ConfigLoader.ts'), 'assembly');

  assert.equal(classifier.classify('plugins/box/index.ts'), 'plugin');
  assert.equal(classifier.classify('packages/plugin-stats/src/index.ts'), 'plugin');

  assert.equal(classifier.classify('vscode-extension/src/extension.ts'), 'vscode');
  assert.equal(classifier.classify('extensions/svg-outline/src/main.ts'), 'vscode');

  assert.equal(classifier.classify('tests/editor.test.ts'), 'excluded');
  assert.equal(classifier.classify('scripts/GenerateMetrics.ts'), 'excluded');
  assert.equal(classifier.classify('dist/presentation/main.js'), 'excluded');
  assert.equal(classifier.classify('node_modules/foo/index.ts'), 'excluded');
  assert.equal(classifier.classify('doc/README.md'), 'excluded');
  assert.equal(classifier.classify('types/global.d.ts'), 'excluded');
});

test('CyclomaticAnalyzer ignores comments, strings, optional chaining, and TS optional markers', () => {
  const analyzer = new CyclomaticAnalyzer();

  const pureInterface = [
    '/** Pure interface contract. */',
    'export interface SampleContract {',
    '  readonly label?: string | undefined;',
    '  run?(a?: number): void;',
    '}',
  ].join('\n');
  const ifaceMetrics = analyzer.analyze('src/application/Sample.ts', pureInterface, 'kernel');
  assert.equal(ifaceMetrics.totalLines, 5);
  assert.equal(ifaceMetrics.codeLines, 4);
  assert.equal(ifaceMetrics.functionCount, 0);
  assert.equal(ifaceMetrics.decisionPoints, 0);
  assert.equal(ifaceMetrics.cyclomaticComplexity, 0);
  assert.equal(ifaceMetrics.responsibility, 'Pure interface contract.');

  const code = [
    '// if (fake) && || ?? catch',
    '/* while (false) ? a : b */',
    'export class Worker {',
    '  run(x?: number, obj?: { a?: string }): string {',
    '    const note = "if (a && b) ? 1 : 2";',
    '    const val = obj?.a ?? "default";',
    '    void Promise.resolve().catch(() => undefined);',
    '    if (x !== undefined && x > 0) {',
    '      return x > 10 ? "big" : note + val;',
    '    }',
    '    return `value=${x ? "y" : "n"}`;',
    '  }',
    '}',
  ].join('\n');
  const codeMetrics = analyzer.analyze('src/application/Worker.ts', code, 'kernel');
  // Functions: run + arrow () => undefined = 2
  assert.equal(codeMetrics.functionCount, 2);
  // Branches: `??` (1) + `if` (1) + `&&` (1) + `x > 10 ?` (1) + template `${x ? ...}` (1) = 5
  assert.equal(codeMetrics.decisionPoints, 5);
  assert.equal(codeMetrics.cyclomaticComplexity, 7);
  assert.equal(codeMetrics.maxFunctionComplexity, 6);

  const multiMethod = [
    'export class Multi {',
    '  first(a: number): string { return `val=${a > 0 ? a : 0}`; }',
    '  second(b?: string): string { return b ?? "x"; }',
    '}',
  ].join('\n');
  const multiMetrics = analyzer.analyze('src/application/Multi.ts', multiMethod, 'kernel');
  assert.equal(multiMetrics.functionCount, 2);
  assert.equal(multiMetrics.decisionPoints, 2);
  assert.equal(multiMetrics.cyclomaticComplexity, 4);
  assert.equal(multiMetrics.maxFunctionComplexity, 2);
});

test('MetricsGenerator reproduces the initial Phase 2 kernel snapshot and isolates VSCode files', () => {
  const generator = new MetricsGenerator(projectRoot);
  const report = generator.collect('final', '6adb54e591ec4e485192c32114779e039c4904c7');

  assert.equal(report.categories.kernel.base.files, 41);
  assert.equal(report.categories.assembly.base.files, 1);
  assert.equal(report.categories.plugin.base.files, 0);
  assert.equal(report.cliTotals.base.files, 42);

  assert.equal(report.categories.kernel.target.files, 53);
  assert.equal(report.categories.assembly.target.files, 10);
  assert.equal(report.categories.plugin.target.files, 0);
  assert.equal(report.cliTotals.target.files, 63);

  assert.equal(
    report.cliTotals.target.totalLines - report.cliTotals.base.totalLines,
    report.cliTotals.delta.totalLines,
  );
  assert.equal(
    report.cliTotals.target.cyclomaticComplexity - report.cliTotals.base.cyclomaticComplexity,
    report.cliTotals.delta.cyclomaticComplexity,
  );
  assert.equal(report.vscodeIsolated.baseFiles, 0);
  assert.equal(report.vscodeIsolated.targetFiles, 0);
  assert.equal(report.deltas.length, 63);
});
