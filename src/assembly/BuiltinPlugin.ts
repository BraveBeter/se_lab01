import { AddToCommand } from '../application/commands/AddToCommand.js';
import { BackCommand } from '../application/commands/BackCommand.js';
import { CanvasCommand } from '../application/commands/CanvasCommand.js';
import { CreateCommand } from '../application/commands/CreateCommand.js';
import { DeleteCommand } from '../application/commands/DeleteCommand.js';
import { FrontCommand } from '../application/commands/FrontCommand.js';
import { GroupCommand } from '../application/commands/GroupCommand.js';
import { HelpCommand } from '../application/commands/HelpCommand.js';
import { InitCommand } from '../application/commands/InitCommand.js';
import { MoveCommand } from '../application/commands/MoveCommand.js';
import { ReadCommand } from '../application/commands/ReadCommand.js';
import { RedoCommand } from '../application/commands/RedoCommand.js';
import { SaveCommand } from '../application/commands/SaveCommand.js';
import { ScaleCommand } from '../application/commands/ScaleCommand.js';
import { SetCommand } from '../application/commands/SetCommand.js';
import { ShowCommand } from '../application/commands/ShowCommand.js';
import { TreeCommand } from '../application/commands/TreeCommand.js';
import { UndoCommand } from '../application/commands/UndoCommand.js';
import { UngroupCommand } from '../application/commands/UngroupCommand.js';
import type { AttributeDispatcher } from '../application/AttributeDispatcher.js';
import type { Plugin, PluginContext } from '../application/PluginContext.js';
import type { PluginRegistry } from '../application/PluginRegistry.js';
import type { TreeFormatter } from '../application/TreeFormatter.js';
import { CircleShapeProvider } from './shapes/CircleShapeProvider.js';
import { EllipseShapeProvider } from './shapes/EllipseShapeProvider.js';
import { GroupShapeProvider } from './shapes/GroupShapeProvider.js';
import { LineShapeProvider } from './shapes/LineShapeProvider.js';
import { RectShapeProvider } from './shapes/RectShapeProvider.js';
import { ShapeNumberParser } from './shapes/ShapeNumberParser.js';
import { TextShapeProvider } from './shapes/TextShapeProvider.js';

export interface BuiltinDependencies {
  readonly registry: PluginRegistry;
  readonly formatter: TreeFormatter;
  readonly dispatcher: AttributeDispatcher;
}

/** Default assembly plugin registering Phase 1's 6 built-in shapes and 19 built-in commands. */
export class BuiltinPlugin implements Plugin {
  readonly name = 'builtin';

  constructor(private readonly dependencies: BuiltinDependencies) {}

  activate(context: PluginContext): void {
    const parser = new ShapeNumberParser();
    context.registerShape(new RectShapeProvider(parser));
    context.registerShape(new CircleShapeProvider(parser));
    context.registerShape(new EllipseShapeProvider(parser));
    context.registerShape(new LineShapeProvider(parser));
    context.registerShape(new TextShapeProvider(parser));
    context.registerShape(new GroupShapeProvider(parser));

    const { registry, formatter, dispatcher } = this.dependencies;
    const providers = [
      {
        name: 'init',
        usage: 'init [w] [h]',
        description: 'new canvas (default 800x600)',
        helpLines: ['init [w] [h]                          new canvas (default 800x600)'],
        create: (args: readonly string[]) => new InitCommand(args),
      },
      {
        name: 'read',
        usage: 'read <file.svg>',
        description: 'load SVG',
        helpLines: ['read <file.svg>                        load SVG'],
        create: (args: readonly string[]) => new ReadCommand(args),
      },
      {
        name: 'save',
        usage: 'save [file.svg]',
        description: 'save SVG',
        helpLines: ['save [file.svg]                        save SVG'],
        create: (args: readonly string[]) => new SaveCommand(args),
      },
      {
        name: 'canvas',
        usage: 'canvas [w] [h]',
        description: 'show or resize canvas',
        helpLines: ['canvas [w] [h]                         show or resize canvas'],
        create: (args: readonly string[]) => new CanvasCommand(args),
      },
      {
        name: 'create',
        usage: 'create <type> <id> [params…] [in <gid>]',
        description: 'create a shape',
        renderHelp: ({ shapes }: { readonly shapes: readonly { readonly helpSyntax?: string | undefined }[] }) => [
          'create <type> <id> [params…] [in <gid>] create a shape',
          ...shapes
            .map((shape) => shape.helpSyntax)
            .filter((syntax): syntax is string => syntax !== undefined && syntax.trim().length > 0)
            .map((syntax) => `  ${syntax}`),
        ],
        create: (args: readonly string[]) => new CreateCommand(args, registry.shapes),
      },
      {
        name: 'delete',
        usage: 'delete <id>',
        description: 'delete shape and descendants',
        helpLines: ['delete <id>                            delete shape and descendants'],
        create: (args: readonly string[]) => new DeleteCommand(args),
      },
      {
        name: 'move',
        usage: 'move <id> <dx> <dy>',
        description: 'translate coordinates',
        helpLines: ['move <id> <dx> <dy>                     translate coordinates'],
        create: (args: readonly string[]) => new MoveCommand(args),
      },
      {
        name: 'scale',
        usage: 'scale <id> <factor>',
        description: 'scale coordinates and dimensions',
        helpLines: ['scale <id> <factor>                     scale coordinates and dimensions'],
        create: (args: readonly string[]) => new ScaleCommand(args),
      },
      {
        name: 'set',
        usage: 'set <id> <attr> <value>',
        description: 'set allowed attribute',
        helpLines: ['set <id> <attr> <value>                 set allowed attribute'],
        create: (args: readonly string[]) => new SetCommand(args, dispatcher),
      },
      {
        name: 'group',
        usage: 'group <newGid> <id1> <id2>…',
        description: 'group existing shapes',
        helpLines: ['group <newGid> <id1> <id2>…              group existing shapes'],
        create: (args: readonly string[]) => new GroupCommand(args),
      },
      {
        name: 'ungroup',
        usage: 'ungroup <gid>',
        description: 'dissolve a nested group',
        helpLines: ['ungroup <gid>                          dissolve a nested group'],
        create: (args: readonly string[]) => new UngroupCommand(args),
      },
      {
        name: 'addto',
        usage: 'addto <gid> <id>',
        description: 'reparent to group',
        helpLines: ['addto <gid> <id>                        reparent to group'],
        create: (args: readonly string[]) => new AddToCommand(args),
      },
      {
        name: 'front',
        usage: 'front <id>',
        description: 'bring sibling to front',
        helpLines: ['front <id> / back <id>                  change sibling z-order'],
        create: (args: readonly string[]) => new FrontCommand(args),
      },
      {
        name: 'back',
        usage: 'back <id>',
        description: 'send sibling to back',
        helpLines: [],
        create: (args: readonly string[]) => new BackCommand(args),
      },
      {
        name: 'tree',
        usage: 'tree [id]',
        description: 'display structure',
        helpLines: ['tree [id] / show <id>                   display structure or attributes'],
        create: (args: readonly string[]) => new TreeCommand(args, formatter),
      },
      {
        name: 'show',
        usage: 'show <id>',
        description: 'display attributes',
        helpLines: [],
        create: (args: readonly string[]) => new ShowCommand(args, formatter),
      },
      {
        name: 'undo',
        usage: 'undo',
        description: 'undo one edit',
        helpLines: ['undo / redo                            undo or redo one edit'],
        create: (args: readonly string[]) => new UndoCommand(args),
      },
      {
        name: 'redo',
        usage: 'redo',
        description: 'redo one edit',
        helpLines: [],
        create: (args: readonly string[]) => new RedoCommand(args),
      },
      {
        name: 'help',
        usage: 'help',
        description: 'show commands',
        helpLines: ['help                                   show commands'],
        create: (args: readonly string[]) => new HelpCommand(args, registry.commands, registry.shapes),
      },
    ];

    for (const provider of providers) {
      context.registerCommand(provider);
    }
  }
}
