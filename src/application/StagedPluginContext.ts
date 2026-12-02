import type { ShapeProvider } from '../domain/ShapeProvider.js';
import type { AttributeHandler } from './AttributeHandler.js';
import type { CommandProvider } from './CommandProvider.js';
import type { PluginContext, RegistrationCategory } from './PluginContext.js';
import type { TreeDecorator } from './TreeDecorator.js';

type RegisteredNames = Readonly<Record<RegistrationCategory, readonly string[]>>;

/** Committed lookup callbacks plus commit callback provided by PluginRegistry. */
export interface StagingCommitTarget {
  hasCommitted(category: RegistrationCategory, name: string): boolean;
  commit(staged: {
    readonly shapes: readonly ShapeProvider[];
    readonly commands: readonly CommandProvider[];
    readonly decorators: readonly TreeDecorator[];
    readonly attributes: readonly AttributeHandler[];
  }, names: RegisteredNames): void;
}

/** Transactional PluginContext that validates, buffers, and atomically commits or rolls back registrations. */
export class StagedPluginContext implements PluginContext {
  private readonly shapes: ShapeProvider[] = [];
  private readonly commands: CommandProvider[] = [];
  private readonly decorators: TreeDecorator[] = [];
  private readonly attributes: AttributeHandler[] = [];

  private readonly shapeNames = new Set<string>();
  private readonly commandNames = new Set<string>();
  private readonly decoratorNames = new Set<string>();
  private readonly attributeNames = new Set<string>();

  private closed = false;

  constructor(private readonly target: StagingCommitTarget) {}

  get isClosed(): boolean {
    return this.closed;
  }

  registerShape(provider: ShapeProvider): void {
    this.ensureOpen();
    if (typeof provider !== 'object' || provider === null) {
      throw new Error('invalid shape provider');
    }
    const name = this.requireName('shapes', provider.type);
    if (typeof provider.svgTag !== 'string' || provider.svgTag.trim().length === 0) {
      throw new Error(`invalid shape provider "${name}": svgTag is required`);
    }
    if (typeof provider.isContainer !== 'boolean') {
      throw new Error(`invalid shape provider "${name}": isContainer must be boolean`);
    }
    if (typeof provider.create !== 'function' || typeof provider.fromSvg !== 'function') {
      throw new Error(`invalid shape provider "${name}": create and fromSvg are required`);
    }
    this.ensureUnique('shapes', name, this.shapeNames);
    this.shapeNames.add(name);
    this.shapes.push(provider);
  }

  registerCommand(provider: CommandProvider): void {
    this.ensureOpen();
    if (typeof provider !== 'object' || provider === null) {
      throw new Error('invalid command provider');
    }
    const name = this.requireName('commands', provider.name);
    if (typeof provider.usage !== 'string' || typeof provider.description !== 'string') {
      throw new Error(`invalid command provider "${name}": usage and description must be strings`);
    }
    if (typeof provider.create !== 'function') {
      throw new Error(`invalid command provider "${name}": create must be a function`);
    }
    if (provider.renderHelp !== undefined && typeof provider.renderHelp !== 'function') {
      throw new Error(`invalid command provider "${name}": renderHelp must be a function`);
    }
    this.ensureUnique('commands', name, this.commandNames);
    this.commandNames.add(name);
    this.commands.push(provider);
  }

  registerTreeDecorator(decorator: TreeDecorator): void {
    this.ensureOpen();
    if (typeof decorator !== 'object' || decorator === null) {
      throw new Error('invalid tree decorator');
    }
    const name = this.requireName('decorators', decorator.name);
    if (typeof decorator.decorate !== 'function') {
      throw new Error(`invalid tree decorator "${name}": decorate must be a function`);
    }
    if (decorator.onEditorEvent !== undefined && typeof decorator.onEditorEvent !== 'function') {
      throw new Error(`invalid tree decorator "${name}": onEditorEvent must be a function`);
    }
    this.ensureUnique('decorators', name, this.decoratorNames);
    this.decoratorNames.add(name);
    this.decorators.push(decorator);
  }

  registerAttributeHandler(handler: AttributeHandler): void {
    this.ensureOpen();
    if (typeof handler !== 'object' || handler === null) {
      throw new Error('invalid attribute handler');
    }
    const name = this.requireName('attributes', handler.name);
    if (typeof handler.handles !== 'function' || typeof handler.apply !== 'function') {
      throw new Error(`invalid attribute handler "${name}": handles and apply are required`);
    }
    this.ensureUnique('attributes', name, this.attributeNames);
    this.attributeNames.add(name);
    this.attributes.push(handler);
  }

  getRegisteredContributes(): RegisteredNames {
    return {
      shapes: Object.freeze([...this.shapeNames]),
      commands: Object.freeze([...this.commandNames]),
      decorators: Object.freeze([...this.decoratorNames]),
      attributes: Object.freeze([...this.attributeNames]),
    };
  }

  commit(): void {
    this.ensureOpen();
    // Plugins retain their objects. Recheck them after activation and before publishing any category.
    const checked = new StagedPluginContext(this.target);
    for (const shape of this.shapes) checked.registerShape(shape);
    for (const command of this.commands) checked.registerCommand(command);
    for (const decorator of this.decorators) checked.registerTreeDecorator(decorator);
    for (const handler of this.attributes) checked.registerAttributeHandler(handler);
    const names = this.getRegisteredContributes();
    const current = checked.getRegisteredContributes();
    for (const category of ['shapes', 'commands', 'decorators', 'attributes'] as const) {
      for (const [index, name] of names[category].entries()) {
        if (name !== current[category][index]) {
          throw new Error(`registration name changed: ${category}/${name} -> ${current[category][index]}`);
        }
      }
    }
    this.target.commit({
      shapes: this.shapes,
      commands: this.commands,
      decorators: this.decorators,
      attributes: this.attributes,
    }, names);
    this.closed = true;
  }

  rollback(): void {
    this.shapes.length = 0;
    this.commands.length = 0;
    this.decorators.length = 0;
    this.attributes.length = 0;
    this.shapeNames.clear();
    this.commandNames.clear();
    this.decoratorNames.clear();
    this.attributeNames.clear();
    this.closed = true;
  }

  private ensureOpen(): void {
    if (this.closed) {
      throw new Error('staging session is already closed');
    }
  }

  private requireName(category: RegistrationCategory, value: unknown): string {
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new Error(`invalid registration name for ${category}: <empty>`);
    }
    return value;
  }

  private ensureUnique(category: RegistrationCategory, name: string, staged: ReadonlySet<string>): void {
    if (staged.has(name) || this.target.hasCommitted(category, name)) {
      throw new Error(`duplicate registration: ${category}/${name}`);
    }
  }
}
