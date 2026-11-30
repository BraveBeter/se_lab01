import type { ShapeProvider } from '../domain/ShapeProvider.js';
import type { Command } from './Command.js';

/** Context provided to CommandProvider.renderHelp when formatting dynamic help output. */
export interface HelpRenderContext {
  readonly shapes: readonly ShapeProvider[];
}

/** Extension point for registering a CLI command and its help metadata. */
export interface CommandProvider {
  readonly name: string;
  readonly usage: string;
  readonly description: string;
  readonly helpLines?: readonly string[] | undefined;
  renderHelp?(context: HelpRenderContext): readonly string[];
  create(args: readonly string[]): Command;
}
