import assert from 'node:assert/strict';
import test from 'node:test';
import { AppRuntime } from '../src/assembly/AppRuntime.js';
import {
  Arguments,
  Command,
  Group,
  Rect,
  TextShape,
  type AttributeTransaction,
  type Editor,
  type Plugin,
  type ReadonlyDocumentView,
  type ReadonlyShapeView,
  type Shape,
  type ShapeReadContext,
  type SvgRepository,
} from '../src/extension/index.js';
import { SvgDocument } from '../src/domain/SvgDocument.js';
import { SvgCodec } from '../src/infrastructure/SvgCodec.js';

class MemoryRepo implements SvgRepository {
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

class BadgeCard extends Group {
  override readonly type = 'card';

  constructor(id: string, extras: Readonly<Record<string, string>> = {}) {
    super(id, { ...extras, 'data-kind': 'card' });
  }

  override get canUngroup(): boolean { return false; }

  override validateStructure(): void {
    const bg = this.children.find((child) => child.id === `${this.id}-bg`);
    const title = this.children.find((child) => child.id === `${this.id}-title`);
    if (!(bg instanceof Rect) || !(title instanceof TextShape)) {
      throw new Error(`invalid card structure: ${this.id}`);
    }
  }

  protected override assertCanDetach(child: Shape): void {
    if (child.id === `${this.id}-bg` || child.id === `${this.id}-title`) {
      throw new Error(`cannot remove required child ${child.id} from card ${this.id}`);
    }
  }

  override clone(): BadgeCard {
    const copy = new BadgeCard(this.id, this.attributes);
    this.cloneChildrenInto(copy);
    return copy;
  }
}

class CountLeafCommand extends Command {
  constructor(private readonly args: readonly string[]) { super(); }

  override async execute(editor: Editor): Promise<readonly string[]> {
    new Arguments(this.args).count(0, 0, 'leaf-count');
    const view = editor.viewDocument();
    let leaves = 0;
    let containers = 0;
    const visit = (nodes: readonly ReadonlyShapeView[]): void => {
      for (const node of nodes) {
        if (node.isContainer) {
          containers += 1;
          visit(node.children);
        } else {
          leaves += 1;
        }
      }
    };
    visit(view.children);
    return [`leaves=${leaves} containers=${containers}`];
  }
}

class NoDocEnvCommand extends Command {
  constructor(private readonly args: readonly string[]) { super(); }

  override async execute(editor: Editor): Promise<readonly string[]> {
    new Arguments(this.args).count(0, 0, 'has-doc');
    return [`hasDocument=${String(editor.hasDocument)}`];
  }
}

function createAllFourExtensionPlugin(): Plugin {
  return {
    name: 'minimal-four-point-plugin',
    activate(ctx) {
      ctx.registerShape({
        type: 'card',
        svgTag: 'g',
        isContainer: true,
        helpSyntax: 'card <id> <x> <y> "<title>"',
        create(id: string, params: readonly string[]): Shape {
          if (params.length !== 3) throw new Error('invalid parameters for card');
          const x = Number(params[0]);
          const y = Number(params[1]);
          const title = params[2] ?? '';
          const card = new BadgeCard(id);
          card.add(new Rect(`${id}-bg`, x, y, 120, 48, '#edf3fc'));
          card.add(new TextShape(`${id}-title`, x + 12, y + 28, title));
          return card;
        },
        fromSvg(context: ShapeReadContext): Shape {
          const card = new BadgeCard(context.id, context.attributes);
          for (const child of context.children) card.add(child);
          card.validateStructure();
          return card;
        },
      });

      ctx.registerCommand({
        name: 'leaf-count',
        usage: 'leaf-count',
        description: 'count leaves via ReadonlyDocumentView',
        create: (args) => new CountLeafCommand(args),
      });

      ctx.registerCommand({
        name: 'has-doc',
        usage: 'has-doc',
        description: 'check editor document readiness without requiring a document',
        create: (args) => new NoDocEnvCommand(args),
      });

      ctx.registerTreeDecorator({
        name: 'card-tag',
        decorate(context) {
          if (context.kind === 'shape' && context.shape?.type === 'card') {
            return '(card)';
          }
          return undefined;
        },
      });

      ctx.registerAttributeHandler({
        name: 'card-attributes',
        handles(shapeId: string, attr: string, view: ReadonlyDocumentView): boolean {
          return view.getShape(shapeId).type === 'card' && (attr === 'fill' || attr === 'title');
        },
        apply(shapeId: string, attr: string, value: string, tx: AttributeTransaction) {
          if (attr === 'fill') {
            const bgId = `${shapeId}-bg`;
            const prev = tx.getAttribute(bgId, 'fill');
            tx.setAttribute(bgId, 'fill', value);
            return { previousValue: prev, nextValue: value };
          }
          const titleId = `${shapeId}-title`;
          const prev = tx.getAttribute(titleId, 'text');
          tx.setAttribute(titleId, 'text', value);
          return { previousValue: prev, nextValue: value };
        },
      });
    },
  };
}

test('single plugin activates all four extension points end-to-end and disables cleanly', async () => {
  const repo = new MemoryRepo();
  const withPlugin = AppRuntime.create({ repository: repo });
  repo.codec = withPlugin.codec;

  withPlugin.activatePlugin(
    createAllFourExtensionPlugin(),
    undefined,
    {
      shapes: ['card'],
      commands: ['leaf-count', 'has-doc'],
      decorators: ['card-tag'],
      attributes: ['card-attributes'],
    },
  );

  // Command usable before init/read
  assert.deepEqual(await withPlugin.runner.run('has-doc'), ['hasDocument=false']);
  await withPlugin.runner.run('init 600 400');
  assert.deepEqual(await withPlugin.runner.run('has-doc'), ['hasDocument=true']);

  // Create composite shape, run read-only command, decorate tree, dispatch attributes, undo/redo, save/read
  assert.deepEqual(await withPlugin.runner.run('create card c1 20 30 "Alpha"'), ['card#c1 created']);
  assert.deepEqual(await withPlugin.runner.run('leaf-count'), ['leaves=2 containers=1']);
  assert.deepEqual(await withPlugin.runner.run('tree'), [
    'svg (600x400)',
    '└── g#c1 (card)',
    '    ├── rect#c1-bg  x=20 y=30 w=120 h=48 fill=#edf3fc',
    '    └── text#c1-title  (32,58) "Alpha"',
  ]);

  await withPlugin.runner.run('set c1 fill #f5a623');
  await withPlugin.runner.run('set c1 title "Beta"');
  assert.equal(withPlugin.editor.document.requireShape('c1-bg').attributes.fill, '#f5a623');
  assert.equal(withPlugin.editor.document.requireShape('c1-title').textContent, 'Beta');

  await withPlugin.runner.run('undo');
  assert.equal(withPlugin.editor.document.requireShape('c1-title').textContent, 'Alpha');
  await withPlugin.runner.run('redo');
  assert.equal(withPlugin.editor.document.requireShape('c1-title').textContent, 'Beta');

  await withPlugin.runner.run('save card.svg');
  await withPlugin.runner.run('read card.svg');
  assert.ok(withPlugin.editor.document.requireShape('c1') instanceof BadgeCard);

  // Help includes new shape syntax and new commands
  const helpText = (await withPlugin.runner.run('help')).join('\n');
  assert.match(helpText, /card <id> <x> <y> "<title>"/);
  assert.match(helpText, /leaf-count\s+count leaves via ReadonlyDocumentView/);

  // Without plugin: unknown command, unknown shape type, and SVG data-kind degrades to g
  const withoutPlugin = AppRuntime.create({ repository: repo });
  repo.codec = withoutPlugin.codec;
  await withoutPlugin.runner.run('init 600 400');
  assert.deepEqual(await withoutPlugin.runner.run('has-doc'), ['error: unknown command: has-doc']);
  assert.deepEqual(
    await withoutPlugin.runner.run('create card c2 0 0 "X"'),
    ['error: unknown shape type: card (is the plugin loaded?)'],
  );
  await withoutPlugin.runner.run('read card.svg');
  assert.equal(withoutPlugin.editor.document.requireShape('c1').type, 'g');
  assert.equal(withoutPlugin.editor.document.requireShape('c1').attributes['data-kind'], 'card');
  assert.deepEqual(await withoutPlugin.runner.run('tree'), [
    'svg (600x400)',
    '└── g#c1',
    '    ├── rect#c1-bg  x=20 y=30 w=120 h=48 fill=#f5a623',
    '    └── text#c1-title  (32,58) "Beta"',
  ]);
});

test('overlapping staging sessions commit atomically without partial state on duplicate conflict', () => {
  const runtime = AppRuntime.create();
  runtime.activatePlugin(createAllFourExtensionPlugin());

  const first = runtime.registry.beginStaging();
  const second = runtime.registry.beginStaging();

  first.registerShape({
    type: 'diamond',
    svgTag: 'polygon',
    isContainer: false,
    create: (id) => new Rect(id, 0, 0, 10, 10),
    fromSvg: (ctx) => new Rect(ctx.id, 0, 0, 10, 10),
  });
  first.registerTreeDecorator({
    name: 'shared-decorator',
    decorate: () => undefined,
  });

  second.registerCommand({
    name: 'extra-cmd',
    usage: 'extra-cmd',
    description: 'extra',
    create: (args) => new NoDocEnvCommand(args),
  });
  second.registerTreeDecorator({
    name: 'shared-decorator',
    decorate: () => undefined,
  });

  first.commit();
  assert.equal(runtime.registry.has('shapes', 'diamond'), true);
  assert.equal(runtime.registry.has('decorators', 'shared-decorator'), true);

  // Second commit hits duplicate on decorators/shared-decorator and must NOT leave commands/extra-cmd committed
  assert.throws(() => second.commit(), /duplicate registration: decorators\/shared-decorator/);
  assert.equal(runtime.registry.has('commands', 'extra-cmd'), false);
});
