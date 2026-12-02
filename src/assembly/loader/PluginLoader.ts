import { dirname, resolve } from 'node:path';
import type { Plugin, PluginContext, PluginManifestContributes } from '../../application/PluginContext.js';
import type { AppRuntime } from '../AppRuntime.js';
import { readPluginConfig, readPluginManifest, type ConfigPlugin } from './PluginMetadata.js';
import { PluginNotFoundError, resolvePlugin } from './resolvePlugin.js';

/** A literal import in the composition root keeps code-selected plugins type checked. */
export interface CodePlugin {
  readonly module: string;
  readonly load: () => Promise<{ default: Plugin }>;
  readonly options?: Readonly<Record<string, unknown>>;
}

type Report = (message: string) => void;

class ActivationError extends Error {}

function reason(error: unknown): string {
  return (error instanceof Error ? error.message : String(error)).replace(/[\r\n]+/g, ' ');
}

function isPlugin(value: unknown): value is Plugin {
  return typeof value === 'object' && value !== null && 'activate' in value && typeof value.activate === 'function';
}

function activate(plugin: unknown, staged: PluginContext, options: ConfigPlugin['options']): void {
  if (!isPlugin(plugin)) throw new ActivationError('activate(context) is required');
  // Only the host may commit. A plugin that catches a failed registration still loses its batch.
  let registrationFailure: { error: unknown } | undefined;
  function register(operation: () => void): void {
    try {
      operation();
    } catch (error) {
      registrationFailure ??= { error };
      throw error;
    }
  }
  const context: PluginContext = {
    registerShape: provider => register(() => staged.registerShape(provider)),
    registerCommand: provider => register(() => staged.registerCommand(provider)),
    registerTreeDecorator: decorator => register(() => staged.registerTreeDecorator(decorator)),
    registerAttributeHandler: handler => register(() => staged.registerAttributeHandler(handler)),
  };
  try {
    const result: unknown = plugin.activate(context, options);
    if (result && typeof result === 'object' && 'then' in result && typeof result.then === 'function') {
      void Promise.resolve(result).catch(() => {});
      throw new Error('activate must be synchronous');
    }
  } catch (error) {
    if (!registrationFailure) throw new ActivationError(reason(error));
  }
  if (registrationFailure) throw registrationFailure.error;
}

async function loadOne(
  runtime: AppRuntime,
  entry: ConfigPlugin,
  directory: string,
  report: Report,
  codeImport?: CodePlugin['load'],
): Promise<void> {
  let name = entry.module;
  let contributes: PluginManifestContributes;
  let namespace: Record<string, unknown>;
  try {
    const location = await resolvePlugin(entry.module, directory);
    ({ name, contributes } = await readPluginManifest(location.manifestPath, entry.module));
    namespace = codeImport ? await codeImport() : await import(location.entryUrl);
  } catch (error) {
    report(error instanceof PluginNotFoundError
      ? `error: plugin not found: ${entry.module}`
      : `error: plugin failed to load: ${name} (${reason(error)})`);
    return;
  }
  if (!Object.hasOwn(namespace, 'default')) {
    report(`error: plugin has no default export: ${entry.module}`);
    return;
  }
  try {
    runtime.activatePlugin({
      name,
      activate: (staged, options) => activate(namespace.default, staged, options),
    }, entry.options, contributes);
  } catch (error) {
    const detail = reason(error);
    const registryDiagnostic = !(error instanceof ActivationError)
      && (detail.startsWith('duplicate registration: ') || detail.startsWith('plugin manifest mismatch: '));
    report(registryDiagnostic
      ? `error: ${detail}`
      : `error: plugin failed to activate: ${name} (${detail})`);
  }
}

export async function loadCodePlugins(
  runtime: AppRuntime,
  plugins: readonly CodePlugin[],
  directory: string,
  report: Report,
): Promise<void> {
  for (const entry of plugins) await loadOne(runtime, entry, directory, report, entry.load);
}

export async function loadConfigPlugins(runtime: AppRuntime, configPath: string, report: Report): Promise<void> {
  let entries: ConfigPlugin[];
  try {
    entries = await readPluginConfig(configPath);
  } catch {
    report('error: invalid plugin config');
    return;
  }
  const directory = dirname(resolve(configPath));
  for (const entry of entries) {
    if (entry.enabled !== false) await loadOne(runtime, entry, directory, report);
  }
}
