import { statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { moduleResolve } from 'import-meta-resolve';

export class PluginNotFoundError extends Error {
  constructor(module: string) {
    super(`plugin not found: ${module}`);
  }
}

interface ResolvedPlugin {
  entryUrl: string;
  manifestPath: string;
}

// NODE_OPTIONS uses spaces between arguments, double quotes for grouping, and
// a backslash escapes the next character only inside double quotes.
function environmentArguments(source: string): string[] {
  const args: string[] = [];
  let argument = '';
  let quoted = false;
  for (let index = 0; index < source.length; index++) {
    const char = source[index]!;
    if (char === '"') quoted = !quoted;
    else if (quoted && char === '\\') argument += source[++index] ?? '';
    else if (!quoted && char === ' ') {
      if (argument) args.push(argument);
      argument = '';
    } else argument += char;
  }
  if (argument) args.push(argument);
  return args;
}

function runtimeConditions(): Set<string> {
  const conditions = new Set(['node', 'import']);
  if (process.features.require_module) conditions.add('module-sync');
  const args = [...environmentArguments(process.env.NODE_OPTIONS ?? ''), ...process.execArgv];
  let addons = true;
  for (let index = 0; index < args.length; index++) {
    const option = args[index]!;
    if (option.startsWith('--conditions=')) conditions.add(option.slice('--conditions='.length));
    else if (option === '--conditions' || option === '-C') conditions.add(args[++index]!);
    else if (option === '--no-addons' || option === '--no_addons') addons = false;
    else if (option === '--addons') addons = true;
  }
  if (addons) conditions.add('node-addons');
  return conditions;
}

const conditions = runtimeConditions();

async function readEntryFields(manifestPath: string): Promise<{ name?: unknown; exports?: unknown }> {
  const manifest: unknown = JSON.parse(await readFile(manifestPath, 'utf8'));
  if (!manifest || typeof manifest !== 'object' || Array.isArray(manifest)) {
    throw new Error(`invalid package manifest: ${manifestPath}`);
  }
  return manifest;
}

function* ancestors(directory: string): Generator<string> {
  for (let current = resolve(directory); ; current = dirname(current)) {
    yield current;
    if (dirname(current) === current) return;
  }
}

function nearestManifest(directory: string): string | undefined {
  for (const current of ancestors(directory)) {
    if (basename(current) === 'node_modules') break;
    const candidate = join(current, 'package.json');
    if (statSync(candidate, { throwIfNoEntry: false })?.isFile()) return candidate;
  }
  return undefined;
}

async function resolveLocal(module: string, location: string): Promise<ResolvedPlugin> {
  const info = statSync(location, { throwIfNoEntry: false });
  if (!info) throw new PluginNotFoundError(module);
  if (info.isFile()) {
    const manifestPath = nearestManifest(dirname(location));
    if (!manifestPath) throw new Error(`no package.json for ${location}`);
    return { entryUrl: pathToFileURL(location).href, manifestPath };
  }
  if (!info.isDirectory()) throw new Error(`invalid plugin path: ${location}`);

  const manifestPath = join(location, 'package.json');
  const manifest = await readEntryFields(manifestPath);
  if (manifest.exports != null && typeof manifest.name === 'string' && manifest.name) {
    // A package can resolve its own name even when it has not been installed.
    return { entryUrl: moduleResolve(manifest.name, pathToFileURL(manifestPath), conditions).href, manifestPath };
  }
  // Node's legacy directory resolution honors "main" and the index.js fallback.
  const entry = createRequire(manifestPath).resolve(location);
  return { entryUrl: pathToFileURL(entry).href, manifestPath };
}

export async function resolvePlugin(module: string, configDirectory: string): Promise<ResolvedPlugin> {
  if (module.startsWith('file:')) return resolveLocal(module, fileURLToPath(module));
  if (isAbsolute(module) || /^(?:\.{1,2})(?:[/\\]|$)/.test(module)) {
    return resolveLocal(module, resolve(configDirectory, module));
  }

  const packageName = module.match(/^(?:@[^/]+\/)?[^/]+/)?.[0];
  if (!packageName) throw new PluginNotFoundError(module);
  const parent = pathToFileURL(resolve(configDirectory, 'plugins.config.json'));
  const scope = nearestManifest(configDirectory);
  if (scope) {
    const manifest = await readEntryFields(scope);
    if (manifest.name === packageName && manifest.exports != null) {
      return { entryUrl: moduleResolve(module, parent, conditions).href, manifestPath: scope };
    }
  }

  // Locate the package itself independently of its entry point. A present
  // package with broken exports is a load failure, and may hide its manifest
  // from consumers through "exports".
  for (const directory of ancestors(configDirectory)) {
    const packageDirectory = join(directory, 'node_modules', packageName);
    if (statSync(packageDirectory, { throwIfNoEntry: false })?.isDirectory()) {
      return {
        entryUrl: moduleResolve(module, parent, conditions).href,
        manifestPath: join(packageDirectory, 'package.json'),
      };
    }
  }
  throw new PluginNotFoundError(module);
}
