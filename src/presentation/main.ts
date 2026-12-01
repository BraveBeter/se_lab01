import { AppRuntime } from '../assembly/AppRuntime.js';
import box, { boxContributes } from '../plugins/box/index.js';

const args = process.argv.slice(2);
const runtime = AppRuntime.create();
if (args[0] === '--with-box') {
  runtime.activatePlugin(box, undefined, boxContributes);
  args.shift();
}
await runtime.cli.start(args);
