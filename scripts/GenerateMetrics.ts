import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CyclomaticAnalyzer, FileClassifier, type FileCategory, type FileMetrics } from './MetricsAnalyzer.js';

export type CliCategory = 'kernel' | 'assembly' | 'plugin';

export interface CategorySummary {
  readonly files: number;
  readonly totalLines: number;
  readonly codeLines: number;
  readonly functionCount: number;
  readonly decisionPoints: number;
  readonly cyclomaticComplexity: number;
  readonly maxFunctionComplexity: number;
}

export interface FileDelta {
  readonly path: string;
  readonly category: CliCategory;
  readonly status: 'added' | 'removed' | 'modified' | 'unchanged';
  readonly baseLines: number;
  readonly targetLines: number;
  readonly deltaLines: number;
  readonly baseCodeLines: number;
  readonly targetCodeLines: number;
  readonly deltaCodeLines: number;
  readonly baseComplexity: number;
  readonly targetComplexity: number;
  readonly deltaComplexity: number;
  readonly baseMaxFnComplexity: number;
  readonly targetMaxFnComplexity: number;
  readonly targetFunctionCount: number;
  readonly responsibility: string;
}

export interface MetricsReport {
  readonly generatedAt: string;
  readonly baseRef: string;
  readonly baseCommit: string;
  readonly targetRef: string;
  readonly targetCommit: string;
  readonly categories: Record<CliCategory, {
    readonly base: CategorySummary;
    readonly target: CategorySummary;
    readonly delta: CategorySummary;
  }>;
  readonly cliTotals: {
    readonly base: CategorySummary;
    readonly target: CategorySummary;
    readonly delta: CategorySummary;
  };
  readonly vscodeIsolated: {
    readonly baseFiles: number;
    readonly targetFiles: number;
    readonly baseLines: number;
    readonly targetLines: number;
    readonly baseComplexity: number;
    readonly targetComplexity: number;
  };
  readonly deltas: readonly FileDelta[];
}

const CLI_CATEGORIES: readonly CliCategory[] = ['kernel', 'assembly', 'plugin'];
const CATEGORY_LABELS: Record<CliCategory, string> = {
  kernel: '内核 (Kernel)',
  assembly: '装配处 (Assembly)',
  plugin: '插件 (Plugins)',
};

/** Generates CLI codebase metrics and complexity deltas strictly from Git commit history. */
export class MetricsGenerator {
  private readonly classifier = new FileClassifier();
  private readonly analyzer = new CyclomaticAnalyzer();

  constructor(private readonly repoRoot: string = resolve('.')) {}

  resolveDefaultTargetRef(): string {
    try {
      execFileSync('git', ['rev-parse', '--verify', 'refs/tags/p2'], {
        cwd: this.repoRoot,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
      return 'p2';
    } catch {
      return 'HEAD';
    }
  }

  collect(baseRef = 'final', targetRef = this.resolveDefaultTargetRef()): MetricsReport {
    const baseCommit = this.resolveCommit(baseRef);
    const targetCommit = this.resolveCommit(targetRef);

    const baseFiles = this.analyzeCommit(baseCommit);
    const targetFiles = this.analyzeCommit(targetCommit);

    const baseCli = baseFiles.filter((file): file is FileMetrics & { category: CliCategory } => file.category !== 'vscode');
    const targetCli = targetFiles.filter((file): file is FileMetrics & { category: CliCategory } => file.category !== 'vscode');
    const baseVscode = baseFiles.filter((file) => file.category === 'vscode');
    const targetVscode = targetFiles.filter((file) => file.category === 'vscode');

    const categories = {
      kernel: this.compareCategory(baseCli, targetCli, 'kernel'),
      assembly: this.compareCategory(baseCli, targetCli, 'assembly'),
      plugin: this.compareCategory(baseCli, targetCli, 'plugin'),
    };

    const baseTotal = this.summarize(baseCli);
    const targetTotal = this.summarize(targetCli);
    const cliTotals = {
      base: baseTotal,
      target: targetTotal,
      delta: this.diffSummary(baseTotal, targetTotal),
    };

    const deltas = this.buildDeltas(baseCli, targetCli);

    return {
      generatedAt: new Date().toISOString(),
      baseRef,
      baseCommit,
      targetRef,
      targetCommit,
      categories,
      cliTotals,
      vscodeIsolated: {
        baseFiles: baseVscode.length,
        targetFiles: targetVscode.length,
        baseLines: baseVscode.reduce((s, f) => s + f.totalLines, 0),
        targetLines: targetVscode.reduce((s, f) => s + f.totalLines, 0),
        baseComplexity: baseVscode.reduce((s, f) => s + f.cyclomaticComplexity, 0),
        targetComplexity: targetVscode.reduce((s, f) => s + f.cyclomaticComplexity, 0),
      },
      deltas,
    };
  }

  async writeReport(report: MetricsReport, outputDir = join(this.repoRoot, 'docs', 'metrics')): Promise<void> {
    await mkdir(outputDir, { recursive: true });
    await writeFile(join(outputDir, 'metrics.json'), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    await writeFile(join(outputDir, 'README.md'), this.renderSummaryMarkdown(report), 'utf8');
    await writeFile(join(outputDir, 'file-inventory.md'), this.renderInventoryMarkdown(report), 'utf8');
  }

  private resolveCommit(ref: string): string {
    return this.git(['rev-parse', `${ref}^{commit}`]).trim();
  }

  private analyzeCommit(commitSha: string): FileMetrics[] {
    const rawTree = this.git(['ls-tree', '-r', '--name-only', '-z', commitSha]);
    const paths = rawTree.split('\0').filter((entry) => entry.length > 0);
    const metrics: FileMetrics[] = [];

    for (const filePath of paths) {
      const category: FileCategory = this.classifier.classify(filePath);
      if (category === 'excluded') continue;
      const content = this.git(['show', `${commitSha}:${filePath}`]);
      metrics.push(this.analyzer.analyze(filePath, content, category));
    }

    return metrics.sort((left, right) => left.path.localeCompare(right.path));
  }

  private compareCategory(
    baseFiles: ReadonlyArray<FileMetrics & { category: CliCategory }>,
    targetFiles: ReadonlyArray<FileMetrics & { category: CliCategory }>,
    category: CliCategory,
  ): { readonly base: CategorySummary; readonly target: CategorySummary; readonly delta: CategorySummary } {
    const base = this.summarize(baseFiles.filter((file) => file.category === category));
    const target = this.summarize(targetFiles.filter((file) => file.category === category));
    return { base, target, delta: this.diffSummary(base, target) };
  }

  private summarize(files: readonly FileMetrics[]): CategorySummary {
    return {
      files: files.length,
      totalLines: files.reduce((sum, f) => sum + f.totalLines, 0),
      codeLines: files.reduce((sum, f) => sum + f.codeLines, 0),
      functionCount: files.reduce((sum, f) => sum + f.functionCount, 0),
      decisionPoints: files.reduce((sum, f) => sum + f.decisionPoints, 0),
      cyclomaticComplexity: files.reduce((sum, f) => sum + f.cyclomaticComplexity, 0),
      maxFunctionComplexity: files.reduce((max, f) => Math.max(max, f.maxFunctionComplexity), 0),
    };
  }

  private diffSummary(base: CategorySummary, target: CategorySummary): CategorySummary {
    return {
      files: target.files - base.files,
      totalLines: target.totalLines - base.totalLines,
      codeLines: target.codeLines - base.codeLines,
      functionCount: target.functionCount - base.functionCount,
      decisionPoints: target.decisionPoints - base.decisionPoints,
      cyclomaticComplexity: target.cyclomaticComplexity - base.cyclomaticComplexity,
      maxFunctionComplexity: target.maxFunctionComplexity - base.maxFunctionComplexity,
    };
  }

  private buildDeltas(
    baseFiles: ReadonlyArray<FileMetrics & { category: CliCategory }>,
    targetFiles: ReadonlyArray<FileMetrics & { category: CliCategory }>,
  ): FileDelta[] {
    const baseMap = new Map(baseFiles.map((file) => [file.path, file]));
    const targetMap = new Map(targetFiles.map((file) => [file.path, file]));
    const allPaths = [...new Set([...baseMap.keys(), ...targetMap.keys()])].sort();

    return allPaths.map((filePath) => {
      const base = baseMap.get(filePath);
      const target = targetMap.get(filePath);
      const category = (target ?? base)!.category;
      const baseLines = base?.totalLines ?? 0;
      const targetLines = target?.totalLines ?? 0;
      const baseCodeLines = base?.codeLines ?? 0;
      const targetCodeLines = target?.codeLines ?? 0;
      const baseComplexity = base?.cyclomaticComplexity ?? 0;
      const targetComplexity = target?.cyclomaticComplexity ?? 0;
      const status: FileDelta['status'] =
        base === undefined ? 'added'
          : target === undefined ? 'removed'
            : baseLines !== targetLines || baseComplexity !== targetComplexity || baseCodeLines !== targetCodeLines
              ? 'modified'
              : 'unchanged';

      return {
        path: filePath,
        category,
        status,
        baseLines,
        targetLines,
        deltaLines: targetLines - baseLines,
        baseCodeLines,
        targetCodeLines,
        deltaCodeLines: targetCodeLines - baseCodeLines,
        baseComplexity,
        targetComplexity,
        deltaComplexity: targetComplexity - baseComplexity,
        baseMaxFnComplexity: base?.maxFunctionComplexity ?? 0,
        targetMaxFnComplexity: target?.maxFunctionComplexity ?? 0,
        targetFunctionCount: target?.functionCount ?? 0,
        responsibility: (target ?? base)!.responsibility,
      };
    });
  }

  private renderSummaryMarkdown(report: MetricsReport): string {
    const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
    const lines: string[] = [
      '# CLI 重构度量报告（`docs/metrics/`）',
      '',
      '> 本目录全部数据由 [scripts/GenerateMetrics.ts](../../scripts/GenerateMetrics.ts) 与 [scripts/MetricsAnalyzer.ts](../../scripts/MetricsAnalyzer.ts) 从 Git 历史自动生成，禁止手填。',
      '',
      `- **基线提交（base）**：\`${report.baseRef}\` → \`${report.baseCommit}\``,
      `- **目标提交（target）**：\`${report.targetRef}\` → \`${report.targetCommit}\``,
      `- **复现命令**：\`npm run metrics\`（打 \`p2\` 标签后自动对比 \`final\` 与 \`p2\`；也可显式执行 \`node --import tsx scripts/GenerateMetrics.ts --base final --target p2\`）`,
      `- **统计范围**：仅计入 CLI 源码（\`内核 / 装配处 / 插件\`）；排除 \`node_modules/\`、\`dist/\`、\`tests/\`、\`scripts/\`、\`examples/\`、\`opendesign/\`、文档及独立统计的 VSCode 扩展目录。`,
      '',
      '## 1. 三类拆分汇总与增量对比',
      '',
      '| 类别 | 基线文件数 | 目标文件数 | 文件变化 | 基线行数 | 目标行数 | 行数增量 | 基线有效代码行 | 目标有效代码行 | 基线圈复杂度 | 目标圈复杂度 | 圈复杂度增量 |',
      '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |',
    ];

    for (const category of CLI_CATEGORIES) {
      const entry = report.categories[category];
      lines.push(
        `| ${CATEGORY_LABELS[category]} | ${entry.base.files} | ${entry.target.files} | ${signed(entry.delta.files)} `
        + `| ${entry.base.totalLines} | ${entry.target.totalLines} | ${signed(entry.delta.totalLines)} `
        + `| ${entry.base.codeLines} | ${entry.target.codeLines} `
        + `| ${entry.base.cyclomaticComplexity} | ${entry.target.cyclomaticComplexity} | ${signed(entry.delta.cyclomaticComplexity)} |`,
      );
    }

    const total = report.cliTotals;
    lines.push(
      `| **CLI 合计** | **${total.base.files}** | **${total.target.files}** | **${signed(total.delta.files)}** `
      + `| **${total.base.totalLines}** | **${total.target.totalLines}** | **${signed(total.delta.totalLines)}** `
      + `| **${total.base.codeLines}** | **${total.target.codeLines}** `
      + `| **${total.base.cyclomaticComplexity}** | **${total.target.cyclomaticComplexity}** | **${signed(total.delta.cyclomaticComplexity)}** |`,
    );

    lines.push(
      '',
      '## 2. 变更文件圈复杂度增量明细（按绝对增量降序）',
      '',
      '完整文件清单与职责见 [file-inventory.md](file-inventory.md)。',
      '',
      '| 文件路径 | 归属 | 状态 | 基线行 → 目标行 | 行数变化 | 基线 CC → 目标 CC | CC 变化 | 目标单函数最大 CC |',
      '| --- | --- | --- | --- | ---: | --- | ---: | ---: |',
    );

    const changed = report.deltas
      .filter((item) => item.status !== 'unchanged')
      .sort((left, right) => (
        Math.abs(right.deltaComplexity) - Math.abs(left.deltaComplexity)
        || Math.abs(right.deltaLines) - Math.abs(left.deltaLines)
        || left.path.localeCompare(right.path)
      ));

    for (const item of changed) {
      lines.push(
        `| \`${item.path}\` | ${item.category} | ${item.status} | ${item.baseLines} → ${item.targetLines} | ${signed(item.deltaLines)} `
        + `| ${item.baseComplexity} → ${item.targetComplexity} | ${signed(item.deltaComplexity)} | ${item.targetMaxFnComplexity} |`,
      );
    }

    lines.push(
      '',
      '## 3. VSCode 扩展独立统计（不混入 CLI 重构增量）',
      '',
      '| 统计项 | 基线（`final`） | 目标（`' + report.targetRef + '`） |',
      '| --- | ---: | ---: |',
      `| VSCode 扩展源文件数 | ${report.vscodeIsolated.baseFiles} | ${report.vscodeIsolated.targetFiles} |`,
      `| VSCode 扩展总行数 | ${report.vscodeIsolated.baseLines} | ${report.vscodeIsolated.targetLines} |`,
      `| VSCode 扩展总圈复杂度 | ${report.vscodeIsolated.baseComplexity} | ${report.vscodeIsolated.targetComplexity} |`,
      '',
      '## 4. 度量口径说明',
      '',
      '- **行数（Total Lines / Code Lines）**：`Total Lines` 为物理行数（去除末尾单个换行符），`Code Lines` 为剔除注释与空行后的有效代码行。',
      '- **圈复杂度（McCabe Cyclomatic Complexity）**：每个可执行函数/方法/箭头函数基础值为 `1`（纯接口/类型声明文件无可执行体记为 `0`，无函数包装的顶层脚本模块基础值为 `1`），遇到分支决策点（`if`、`for`、`while`、`case`、`catch`（排除 `.catch(...)`）、`&&`、`||`、`??`、`&&=`、`||=`、`??=` 与三元 `?:`（排除可选链 `?.` 与 TS 可选标记 `?:`））各加 `1`。',
      '- **分类口径**：',
      '  - **内核**：`src/domain/**`、`src/application/**`、`src/infrastructure/**`、`src/presentation/**`（不含 `main.ts`）、`src/extension/**`。',
      '  - **装配处**：`src/assembly/**`、`src/loader/**`、`src/presentation/main.ts`。',
      '  - **插件**：`plugins/**`、`src/plugins/**`、`packages/plugin-*/src/**`。',
      '',
    );

    return lines.join('\n');
  }

  private renderInventoryMarkdown(report: MetricsReport): string {
    const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
    const lines: string[] = [
      '# CLI 文件清单与职责（按「内核 / 装配处 / 插件」拆分）',
      '',
      `> 基线 \`${report.baseRef}\`（\`${report.baseCommit.slice(0, 7)}\`）→ 目标 \`${report.targetRef}\`（\`${report.targetCommit.slice(0, 7)}\`），由 \`npm run metrics\` 从 Git 历史自动生成。`,
      '',
    ];

    for (const category of CLI_CATEGORIES) {
      const items = report.deltas.filter((item) => item.category === category);
      lines.push(`## ${CATEGORY_LABELS[category]}（${items.length} 项）`, '');
      if (items.length === 0) {
        lines.push('当前提交范围内暂无该类别文件（外置独立插件包待后续节点接入）。', '');
        continue;
      }
      lines.push(
        '| 文件路径 | 状态 | 行数 (增量) | 有效代码行 | 函数数 | 圈复杂度 (增量) | 单函数最大 CC | 职责 |',
        '| --- | --- | --- | ---: | ---: | --- | ---: | --- |',
      );
      for (const item of items) {
        lines.push(
          `| \`${item.path}\` | ${item.status} | ${item.targetLines} (${signed(item.deltaLines)}) `
          + `| ${item.targetCodeLines} | ${item.targetFunctionCount} `
          + `| ${item.targetComplexity} (${signed(item.deltaComplexity)}) | ${item.targetMaxFnComplexity} | ${item.responsibility} |`,
        );
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  private git(args: readonly string[]): string {
    return execFileSync('git', args, { cwd: this.repoRoot, encoding: 'utf8' });
  }
}

function parseCliArgs(argv: readonly string[]): { base?: string; target?: string; out?: string } {
  const result: { base?: string; target?: string; out?: string } = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--base' && argv[i + 1] !== undefined) {
      result.base = argv[++i]!;
    } else if (arg === '--target' && argv[i + 1] !== undefined) {
      result.target = argv[++i]!;
    } else if (arg === '--out' && argv[i + 1] !== undefined) {
      result.out = argv[++i]!;
    }
  }
  return result;
}

const entry = process.argv[1];
if (entry !== undefined && resolve(entry) === fileURLToPath(import.meta.url)) {
  const options = parseCliArgs(process.argv.slice(2));
  const generator = new MetricsGenerator();
  const report = generator.collect(options.base, options.target);
  await generator.writeReport(report, options.out);
  console.log(
    `Generated metrics (${report.baseRef}..${report.targetRef}): `
    + `${report.cliTotals.base.files} -> ${report.cliTotals.target.files} CLI files, `
    + `lines ${report.cliTotals.base.totalLines} -> ${report.cliTotals.target.totalLines}, `
    + `CC ${report.cliTotals.base.cyclomaticComplexity} -> ${report.cliTotals.target.cyclomaticComplexity}`,
  );
}
