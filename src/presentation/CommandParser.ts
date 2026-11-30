import type { Command } from '../application/Command.js';
import type { CommandRegistry } from '../application/CommandRegistry.js';
import { Tokenizer } from './Tokenizer.js';

export class CommandParser {
  private readonly tokenizer = new Tokenizer();

  constructor(private readonly commands: CommandRegistry) {}

  parse(line: string): Command | undefined {
    const [name, ...args] = this.tokenizer.tokenize(line);
    if (name === undefined) return undefined;
    return this.commands.create(name, args);
  }
}
