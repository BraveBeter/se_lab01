import type { Editor } from '../application/Editor.js';
import type { CommandParser } from './CommandParser.js';

export class CommandRunner {
  constructor(
    private readonly editor: Editor,
    private readonly parser: CommandParser,
  ) {}

  async run(line: string): Promise<readonly string[]> {
    try {
      const command = this.parser.parse(line);
      return command ? await command.execute(this.editor) : [];
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return [`error: ${message.replace(/[\r\n]+/g, ' ')}`];
    }
  }
}
