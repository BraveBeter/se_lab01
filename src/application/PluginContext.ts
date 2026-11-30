import type { ShapeProvider } from '../domain/ShapeProvider.js';
import type { AttributeHandler } from './AttributeHandler.js';
import type { CommandProvider } from './CommandProvider.js';
import type { TreeDecorator } from './TreeDecorator.js';

/** Extension categories supported by PluginContext and PluginManifestContributes. */
export type RegistrationCategory = 'shapes' | 'commands' | 'decorators' | 'attributes';

/** Declared extension names matching package.json contributes metadata. */
export interface PluginManifestContributes {
  readonly shapes?: readonly string[] | undefined;
  readonly commands?: readonly string[] | undefined;
  readonly decorators?: readonly string[] | undefined;
  readonly attributes?: readonly string[] | undefined;
}

/** Narrow registration context exposed to plugins during activation. */
export interface PluginContext {
  registerShape(provider: ShapeProvider): void;
  registerCommand(provider: CommandProvider): void;
  registerTreeDecorator(decorator: TreeDecorator): void;
  registerAttributeHandler(handler: AttributeHandler): void;
}

/** Standard plugin contract consumed by both code assembly and config loader. */
export interface Plugin {
  readonly name?: string | undefined;
  activate(context: PluginContext, options?: Readonly<Record<string, unknown>>): void;
}
