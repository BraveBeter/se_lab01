import { fileURLToPath } from 'node:url';
import { AppRuntime } from './AppRuntime.js';
import { loadCodePlugins, loadConfigPlugins, type CodePlugin } from './loader/PluginLoader.js';

const projectDirectory = fileURLToPath(new URL('../../', import.meta.url));

/** Select external plugins before the existing CLI sees its help, script or REPL arguments. */
export async function startCli(
  args: readonly string[],
  codePlugins: readonly CodePlugin[] = [],
  codeDirectory = projectDirectory,
): Promise<void> {
  const runtime = AppRuntime.create();
  const report = (message: string) => process.stdout.write(`${message}\n`);
  const cliArgs: string[] = [];
  let configPath: string | undefined;
  let invalidConfig = false;
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg === '--config') {
      const next = args[i + 1];
      if (next === undefined || next.startsWith('--')) {
        invalidConfig = true;
        continue;
      }
      if (configPath !== undefined) invalidConfig = true;
      configPath = next;
      i++;
      continue;
    }
    cliArgs.push(arg);
    if (arg === '--script' && i + 1 < args.length) cliArgs.push(args[++i]!);
  }
  if (invalidConfig) report('error: invalid plugin config');
  else if (configPath !== undefined) await loadConfigPlugins(runtime, configPath, report);
  else await loadCodePlugins(runtime, codePlugins, codeDirectory, report);
  await runtime.cli.start(cliArgs);
}
