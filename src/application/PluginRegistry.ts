import { ShapeFactory } from '../domain/ShapeFactory.js';
import type { AttributeHandler } from './AttributeHandler.js';
import { CommandRegistry } from './CommandRegistry.js';
import type { Plugin, PluginManifestContributes, RegistrationCategory } from './PluginContext.js';
import { StagedPluginContext } from './StagedPluginContext.js';
import type { EditorEvent, TreeDecorator } from './TreeDecorator.js';

const CATEGORIES: readonly RegistrationCategory[] = ['shapes', 'commands', 'decorators', 'attributes'];

/** Per-instance extension registry coordinating committed extensions and transactional plugin staging. */
export class PluginRegistry {
  readonly shapes = new ShapeFactory();
  readonly commands = new CommandRegistry();
  private readonly decorators = new Map<string, TreeDecorator>();
  private readonly attributeHandlers = new Map<string, AttributeHandler>();

  has(category: RegistrationCategory, name: string): boolean {
    switch (category) {
      case 'shapes': return this.shapes.has(name);
      case 'commands': return this.commands.has(name);
      case 'decorators': return this.decorators.has(name);
      case 'attributes': return this.attributeHandlers.has(name);
    }
  }

  listTreeDecorators(): readonly TreeDecorator[] {
    return Object.freeze([...this.decorators.values()]);
  }

  listAttributeHandlers(): readonly AttributeHandler[] {
    return Object.freeze([...this.attributeHandlers.values()]);
  }

  beginStaging(): StagedPluginContext {
    return new StagedPluginContext({
      hasCommitted: (category, name) => this.has(category, name),
      commit: (staged) => {
        for (const shape of staged.shapes) {
          if (this.has('shapes', shape.type)) throw new Error(`duplicate registration: shapes/${shape.type}`);
        }
        for (const command of staged.commands) {
          if (this.has('commands', command.name)) throw new Error(`duplicate registration: commands/${command.name}`);
        }
        for (const decorator of staged.decorators) {
          if (this.has('decorators', decorator.name)) throw new Error(`duplicate registration: decorators/${decorator.name}`);
        }
        for (const handler of staged.attributes) {
          if (this.has('attributes', handler.name)) throw new Error(`duplicate registration: attributes/${handler.name}`);
        }
        for (const shape of staged.shapes) this.shapes.register(shape);
        for (const command of staged.commands) this.commands.register(command);
        for (const decorator of staged.decorators) this.decorators.set(decorator.name, decorator);
        for (const handler of staged.attributes) this.attributeHandlers.set(handler.name, handler);
      },
    });
  }

  verifyContributes(
    pluginName: string,
    declared: PluginManifestContributes,
    registered: PluginManifestContributes,
  ): void {
    for (const category of CATEGORIES) {
      const declaredSet = this.normalizeList(declared[category]);
      const registeredSet = this.normalizeList(registered[category]);
      if (!this.setsEqual(declaredSet, registeredSet)) {
        throw new Error(
          `plugin manifest mismatch: ${pluginName} (`
          + `declared: ${this.formatContributes(declared)}, `
          + `registered: ${this.formatContributes(registered)})`,
        );
      }
    }
  }

  activatePlugin(
    plugin: Plugin,
    options?: Readonly<Record<string, unknown>>,
    declaredContributes?: PluginManifestContributes,
  ): void {
    if (typeof plugin !== 'object' || plugin === null || typeof plugin.activate !== 'function') {
      throw new Error('invalid plugin: activate(context) is required');
    }
    const pluginName = plugin.name ?? '<anonymous>';
    const staged = this.beginStaging();
    try {
      plugin.activate(staged, options);
      if (declaredContributes !== undefined) {
        this.verifyContributes(pluginName, declaredContributes, staged.getRegisteredContributes());
      }
      staged.commit();
    } catch (error) {
      staged.rollback();
      throw error;
    }
  }

  dispatchEditorEvent(event: EditorEvent): void {
    for (const decorator of this.decorators.values()) {
      decorator.onEditorEvent?.(event);
    }
  }

  private normalizeList(values: readonly string[] | undefined): Set<string> {
    return new Set(values ?? []);
  }

  private setsEqual(left: ReadonlySet<string>, right: ReadonlySet<string>): boolean {
    if (left.size !== right.size) return false;
    for (const item of left) {
      if (!right.has(item)) return false;
    }
    return true;
  }

  private formatContributes(contributes: PluginManifestContributes): string {
    const parts: string[] = [];
    for (const category of CATEGORIES) {
      const items = [...new Set(contributes[category] ?? [])].sort();
      if (items.length > 0) parts.push(`${category}=[${items.join(', ')}]`);
    }
    return parts.length > 0 ? parts.join(' ') : '(none)';
  }
}
