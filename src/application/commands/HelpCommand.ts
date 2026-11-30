import type { ShapeFactory } from '../../domain/ShapeFactory.js';
import { Arguments } from '../Arguments.js';
import { Command } from '../Command.js';
import type { CommandProvider } from '../CommandProvider.js';
import type { CommandRegistry } from '../CommandRegistry.js';
import type { Editor } from '../Editor.js';

export class HelpCommand extends Command {
  constructor(
    private readonly args: readonly string[],
    private readonly commands: CommandRegistry,
    private readonly shapes: ShapeFactory,
  ) {
    super();
  }

  override async execute(_editor: Editor): Promise<readonly string[]> {
    new Arguments(this.args).count(0, 0, 'help');
    const lines: string[] = [];
    const context = { shapes: this.shapes.list() };
    for (const provider of this.commands.list()) {
      if (provider.renderHelp !== undefined) {
        lines.push(...provider.renderHelp(context));
      } else if (provider.helpLines !== undefined) {
        lines.push(...provider.helpLines);
      } else {
        lines.push(this.formatDefaultLine(provider));
      }
    }
    lines.push('Lines beginning with # are comments. Double-quote values containing spaces.');
    lines.push('End input with Ctrl-D. Only rect/circle/ellipse/line/text/g are built in.');
    return lines;
  }

  private formatDefaultLine(provider: CommandProvider): string {
    const columnWidth = 39;
    if (provider.usage.length >= columnWidth) {
      return `${provider.usage} ${provider.description}`;
    }
    return `${provider.usage.padEnd(columnWidth)} ${provider.description}`;
  }
}
