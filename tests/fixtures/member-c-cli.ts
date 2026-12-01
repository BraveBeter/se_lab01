import { AppRuntime } from '../../src/assembly/AppRuntime.js';
import box, { boxContributes } from '../../src/plugins/box/index.js';
import modifiedStar, { modifiedStarContributes } from '../../src/plugins/modified-star/index.js';

const runtime = AppRuntime.create();
runtime.activatePlugin(box, undefined, boxContributes);
const args = process.argv.slice(2);
if (args[0] === '--with-star') {
  runtime.activatePlugin(modifiedStar, undefined, modifiedStarContributes);
  args.shift();
}
await runtime.cli.start(args);
