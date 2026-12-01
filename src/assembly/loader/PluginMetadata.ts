import { readFile } from 'node:fs/promises';
import type { PluginManifestContributes, RegistrationCategory } from '../../application/PluginContext.js';

export interface ConfigPlugin {
  readonly module: string;
  readonly options?: Readonly<Record<string, unknown>>;
  readonly enabled?: boolean;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isName(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isConfigPlugin(value: unknown): value is ConfigPlugin {
  return isObject(value) && isName(value.module)
    && (value.enabled === undefined || typeof value.enabled === 'boolean')
    && (value.options === undefined || isObject(value.options));
}

async function readJson(path: string): Promise<unknown> {
  return JSON.parse(await readFile(path, 'utf8'));
}

export async function readPluginConfig(path: string): Promise<ConfigPlugin[]> {
  const config = await readJson(path);
  if (!isObject(config) || !Array.isArray(config.plugins) || !config.plugins.every(isConfigPlugin)) {
    throw new Error('invalid plugin config');
  }
  return config.plugins;
}

const categories: readonly RegistrationCategory[] = ['shapes', 'commands', 'decorators', 'attributes'];

function isContributes(value: unknown): value is PluginManifestContributes {
  return isObject(value) && Object.entries(value).every(([key, names]) =>
    categories.some(category => category === key) && Array.isArray(names) && names.every(isName));
}

export async function readPluginManifest(path: string, module: string) {
  const manifest = await readJson(path);
  if (!isObject(manifest)) throw new Error('invalid package.json');
  const name = isName(manifest.name) ? manifest.name : module;
  const contributes = manifest.contributes === undefined ? {} : manifest.contributes;
  if (!isContributes(contributes)) throw new Error(`invalid contributes in ${name}`);
  return { name, contributes };
}
