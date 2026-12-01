import type { Command } from './Command.js';
import type { CommandProvider } from './CommandProvider.js';

/** Registry of CommandProvider extensions used by CommandParser and HelpCommand. */
export class CommandRegistry {
  constructor(private readonly providers = new Map<string, CommandProvider>()) {}

  register(provider: CommandProvider): void {
    this.validateProvider(provider);
    if (this.providers.has(provider.name)) {
      throw new Error(`duplicate registration: commands/${provider.name}`);
    }
    this.providers.set(provider.name, provider);
  }

  has(name: string): boolean {
    return this.providers.has(name);
  }

  get(name: string): CommandProvider | undefined {
    return this.providers.get(name);
  }

  list(): readonly CommandProvider[] {
    return Object.freeze([...this.providers.values()]);
  }

  create(name: string, args: readonly string[]): Command {
    const provider = this.providers.get(name);
    if (provider === undefined) {
      throw new Error(`unknown command: ${name}`);
    }
    return provider.create(args);
  }

  private validateProvider(provider: CommandProvider): void {
    if (typeof provider !== 'object' || provider === null) {
      throw new Error('invalid command provider');
    }
    if (typeof provider.name !== 'string' || provider.name.trim().length === 0) {
      throw new Error('invalid registration name for commands: <empty>');
    }
    if (typeof provider.usage !== 'string' || typeof provider.description !== 'string') {
      throw new Error(`invalid command provider "${provider.name}": usage and description must be strings`);
    }
    if (typeof provider.create !== 'function') {
      throw new Error(`invalid command provider "${provider.name}": create must be a function`);
    }
  }
}
