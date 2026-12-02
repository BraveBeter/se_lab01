import { startCli } from '../assembly/startCli.js';
import type { CodePlugin } from '../assembly/loader/PluginLoader.js';

// Code composition root. Add one entry here to enable a plugin in the default CLI.
const plugins: readonly CodePlugin[] = [];
await startCli(process.argv.slice(2), plugins);
