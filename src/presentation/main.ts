import { AppRuntime } from '../assembly/AppRuntime.js';

await AppRuntime.create().cli.start(process.argv.slice(2));
