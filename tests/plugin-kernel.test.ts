import assert from 'node:assert/strict';
import test from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import {
  Arguments,
  Command,
  PluginRegistry,
  Shape,
  type Editor,
  type Plugin,
  type ShapeProvider,
  type SvgRepository,
} from '../src/extension/index.js';
import { SvgDocument } from '../src/domain/SvgDocument.js';
import { SvgCodec } from '../src/infrastructure/SvgCodec.js';

class MemoryRepository implements SvgRepository {
  readonly files = new Map<string, string>();
  codec?: SvgCodec;

  async read(path: string): Promise<{ document: SvgDocument; warnings: readonly string[] }> {
    const raw = this.files.get(path);
    if (raw === undefined) throw new Error(`cannot read file: ${path}`);
    return this.codec!.decode(raw);
  }

  async write(path: string, document: SvgDocument): Promise<void> {
    this.files.set(path, this.codec!.encode(document));
  }
}

class SquareShape extends Shape {
  readonly type = 'square';
  override get svgTag(): string { return 'rect'; }

  constructor(id: string, x: number, y: number, size: number, extras: Readonly<Record<string, string>> = {}) {
    super(id, { x, y, width: size, height: size }, ['width', 'height'], [['x', 'y']], {
      ...extras,
      'data-kind': 'square',
    });
  }

  clone(): SquareShape {
    return new SquareShape(this.id, this.numeric('x'), this.numeric('y'), this.numeric('width'), this.attributes);
  }

  summary(): string {
    return this.withStyle(`x=${this.numeric('x')} y=${this.numeric('y')} size=${this.numeric('width')}`);
  }
}

class SquareShapeProvider implements ShapeProvider {
  readonly type = 'square';
  readonly svgTag = 'rect';
  readonly isContainer = false;
  readonly helpSyntax = 'square <id> <x> <y> <size>';

  create(id: string, params: readonly string[]): Shape {
    if (params.length !== 3) throw new Error('invalid parameters for square');
    return new SquareShape(id, Number(params[0]), Number(params[1]), Number(params[2]));
  }

  fromSvg(context: {
    readonly id: string;
    readonly attributes: Readonly<Record<string, string>>;
  }): Shape {
    return new SquareShape(
      context.id,
      Number(context.attributes.x ?? '0'),
      Number(context.attributes.y ?? '0'),
      Number(context.attributes.width ?? '0'),
      context.attributes,
    );
  }
}

class PingCommand extends Command {
  constructor(private readonly args: readonly string[]) { super(); }
  override async execute(_editor: Editor): Promise<readonly string[]> {
    new Arguments(this.args).count(0, 1, 'ping [msg]');
    return [this.args[0] ? `pong:${this.args[0]}` : 'pong'];
  }
}

test('two AppRuntime instances have isolated registries and do not leak extensions', async () => {
  const first = AppRuntime.create();
  const second = AppRuntime.create();

  const plugin: Plugin = {
    name: 'test-ext',
    activate(ctx) {
      ctx.registerShape(new SquareShapeProvider());
      ctx.registerCommand({
        name: 'ping',
        usage: 'ping [msg]',
        description: 'test no-doc command',
        create: (args) => new PingCommand(args),
      });
    },
  };

  first.activatePlugin(plugin);

  assert.deepEqual(await first.runner.run('ping ok'), ['pong:ok']);
  assert.deepEqual(await second.runner.run('ping ok'), ['error: unknown command: ping']);

  await first.runner.run('init');
  await second.runner.run('init');
  assert.deepEqual(await first.runner.run('create square sq1 10 20 30'), ['square#sq1 created']);
  assert.deepEqual(
    await second.runner.run('create square sq1 10 20 30'),
    ['error: unknown shape type: square (is the plugin loaded?)'],
  );
});

test('custom ShapeProvider integrates create, save, SVG round-trip read, and dynamic help', async () => {
  const repo = new MemoryRepository();
  const isolated = AppRuntime.create({ repository: repo });
  repo.codec = isolated.codec;

  isolated.activatePlugin({
    name: 'square-plugin',
    activate(ctx) {
      ctx.registerShape(new SquareShapeProvider());
      ctx.registerCommand({
        name: 'ping',
        usage: 'ping [msg]',
        description: 'ping without document',
        create: (args) => new PingCommand(args),
      });
    },
  });

  // No-document command works before init/read
  assert.deepEqual(await isolated.runner.run('ping'), ['pong']);

  await isolated.runner.run('init 300 200');
  assert.deepEqual(await isolated.runner.run('create square s1 5 10 25'), ['square#s1 created']);
  assert.deepEqual(await isolated.runner.run('save test.svg'), ['saved to test.svg (1 elements)']);

  const savedXml = repo.files.get('test.svg');
  assert.ok(savedXml !== undefined);
  assert.match(savedXml, /<rect id="s1"[^>]*data-kind="square"/);

  // Re-reading in same runtime restores SquareShape via data-kind
  await isolated.runner.run('init');
  const readOut = await isolated.runner.run('read test.svg');
  assert.deepEqual(readOut, ['read test.svg (1 elements)']);
  assert.equal(isolated.editor.document.requireShape('s1').type, 'square');

  // Help dynamically lists registered shape syntax and command usage
  const helpOut = (await isolated.runner.run('help')).join('\n');
  assert.match(helpOut, /square <id> <x> <y> <size>/);
  assert.match(helpOut, /ping \[msg\]\s+ping without document/);
});

test('PluginRegistry rejects duplicate registrations and rolls back partial activations', () => {
  const runtime = AppRuntime.create();

  // Duplicate against built-in command
  assert.throws(
    () => runtime.activatePlugin({
      name: 'dup-cmd',
      activate(ctx) {
        ctx.registerShape(new SquareShapeProvider());
        ctx.registerCommand({
          name: 'help',
          usage: 'help',
          description: 'dup',
          create: () => new PingCommand([]),
        });
      },
    }),
    /duplicate registration: commands\/help/,
  );

  // Partial registration (square) must have been rolled back
  assert.equal(runtime.registry.has('shapes', 'square'), false);

  // Duplicate against built-in shape
  assert.throws(
    () => runtime.activatePlugin({
      name: 'dup-shape',
      activate(ctx) {
        ctx.registerShape({
          type: 'rect',
          svgTag: 'rect',
          isContainer: false,
          create: () => { throw new Error('unused'); },
          fromSvg: () => { throw new Error('unused'); },
        });
      },
    }),
    /duplicate registration: shapes\/rect/,
  );

  // Throw mid-activate rolls back all prior registrations
  assert.throws(
    () => runtime.activatePlugin({
      name: 'failing-plugin',
      activate(ctx) {
        ctx.registerShape(new SquareShapeProvider());
        ctx.registerCommand({
          name: 'ping',
          usage: 'ping',
          description: 'ping',
          create: (args) => new PingCommand(args),
        });
        throw new Error('boom');
      },
    }),
    /boom/,
  );
  assert.equal(runtime.registry.has('shapes', 'square'), false);
  assert.equal(runtime.registry.has('commands', 'ping'), false);
});

test('PluginRegistry verifies declared contributes and rolls back on manifest mismatch', () => {
  const runtime = AppRuntime.create();

  assert.throws(
    () => runtime.activatePlugin(
      {
        name: 'mismatch-plugin',
        activate(ctx) {
          ctx.registerShape(new SquareShapeProvider());
        },
      },
      undefined,
      { shapes: ['square', 'diamond'], commands: ['ping'] },
    ),
    /plugin manifest mismatch: mismatch-plugin \(declared: .*, registered: shapes=\[square\]\)/,
  );
  assert.equal(runtime.registry.has('shapes', 'square'), false);

  // Exact match commits cleanly
  runtime.activatePlugin(
    {
      name: 'valid-plugin',
      activate(ctx) {
        ctx.registerShape(new SquareShapeProvider());
      },
    },
    undefined,
    { shapes: ['square'] },
  );
  assert.equal(runtime.registry.has('shapes', 'square'), true);
});

test('registered names must still match the original manifest in every category at commit', () => {
  for (const category of ['shapes', 'commands', 'decorators', 'attributes'] as const) {
    const registry = new PluginRegistry();
    let name = 'original';
    const names = { [category]: ['original'] };
    assert.throws(() => registry.activatePlugin({
      activate(ctx) {
        switch (category) {
          case 'shapes':
            ctx.registerShape({
              get type() { return name; }, svgTag: 'rect', isContainer: false,
              create: () => { throw new Error('unused'); }, fromSvg: () => { throw new Error('unused'); },
            });
            break;
          case 'commands':
            ctx.registerCommand({
              get name() { return name; }, usage: 'original', description: 'test',
              create: () => new PingCommand([]),
            });
            break;
          case 'decorators':
            ctx.registerTreeDecorator({ get name() { return name; }, decorate: () => undefined });
            break;
          case 'attributes':
            ctx.registerAttributeHandler({ get name() { return name; }, handles: () => false, apply: () => {} });
            break;
        }
        name = 'renamed';
      },
    }, undefined, names), /registration name changed/);
    assert.equal(registry.has(category, 'original'), false);
    assert.equal(registry.has(category, 'renamed'), false);
  }
});

test('a provider that becomes invalid before commit leaves no earlier registrations behind', async () => {
  const runtime = AppRuntime.create();
  const provider = { name: 'ping', usage: 'ping', description: 'test', create: () => new PingCommand([]) };
  assert.throws(() => runtime.activatePlugin({
    activate(ctx) {
      ctx.registerShape(new SquareShapeProvider());
      ctx.registerCommand(provider);
      Reflect.deleteProperty(provider, 'description');
    },
  }), /invalid command provider "ping"/);
  assert.equal(runtime.registry.has('shapes', 'square'), false);
  assert.equal(runtime.registry.has('commands', 'ping'), false);
  assert.equal(runtime.registry.has('commands', 'help'), true);
  runtime.activatePlugin({
    activate(ctx) {
      ctx.registerShape(new SquareShapeProvider());
      ctx.registerCommand({ ...provider, description: 'valid on retry' });
    },
  });
  assert.deepEqual(await runtime.runner.run('ping'), ['pong']);
  assert.equal(runtime.registry.has('shapes', 'square'), true);
});

test('empty PluginRegistry and invalid contract inputs fail with expected diagnostic errors', () => {
  const empty = new PluginRegistry();
  assert.throws(
    () => empty.shapes.create('rect', 'r1', ['0', '0', '10', '10']),
    /unknown shape type: rect \(is the plugin loaded\?\)/,
  );
  assert.throws(
    () => empty.commands.create('init', []),
    /unknown command: init/,
  );

  const staged = empty.beginStaging();
  assert.throws(
    () => staged.registerCommand({
      name: '   ',
      usage: 'u',
      description: 'd',
      create: (args) => new PingCommand(args),
    }),
    /invalid registration name for commands/,
  );
  staged.rollback();
  assert.equal(staged.isClosed, true);
  assert.throws(
    () => staged.registerShape(new SquareShapeProvider()),
    /staging session is already closed/,
  );
});
