import { startCli } from '../assembly/startCli.js';
import type { CodePlugin } from '../assembly/loader/PluginLoader.js';

const box: CodePlugin = {
  module: new URL('../plugins/box/', import.meta.url).href,
  load: () => import('../plugins/box/index.js'),
};
const star: CodePlugin = {
  module: new URL('../plugins/modified-star/', import.meta.url).href,
  load: () => import('../plugins/modified-star/index.js'),
};
const args = process.argv.slice(2);
const plugins = args[0] === '--with-box' ? [box] : args[0] === '--with-member-c' ? [box, star] : [];
await startCli(plugins.length ? args.slice(1) : args, plugins);
