import { startCli } from '../../src/assembly/startCli.js';

const box = {
  module: new URL('../../src/plugins/box/', import.meta.url).href,
  load: () => import('../../src/plugins/box/index.js'),
};
const star = {
  module: new URL('../../src/plugins/modified-star/', import.meta.url).href,
  load: () => import('../../src/plugins/modified-star/index.js'),
};
const args = process.argv.slice(2);
const withStar = args[0] === '--with-star';
await startCli(withStar ? args.slice(1) : args, withStar ? [box, star] : [box]);
