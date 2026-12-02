import { fileURLToPath } from 'node:url';
import { startCli } from '../../../src/assembly/startCli.js';

const ping = { module: './ping', load: () => import('./ping/index.js') };
await startCli(process.argv.slice(2), [
  { ...ping, options: { command: 'shadow', reply: 'leaked command' } },
  { ...ping, options: { command: 'ping', reply: 'pong from options' } },
], fileURLToPath(new URL('.', import.meta.url)));
