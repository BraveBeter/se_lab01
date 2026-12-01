import { ShapeFactory } from '../domain/ShapeFactory.js';
import type { ShapeProvider } from '../domain/ShapeProvider.js';
import type { AttributeHandler } from './AttributeHandler.js';
import type { CommandProvider } from './CommandProvider.js';
import { CommandRegistry } from './CommandRegistry.js';
import type { Plugin, PluginManifestContributes, RegistrationCategory } from './PluginContext.js';
import { StagedPluginContext } from './StagedPluginContext.js';
import type { EditorEvent, TreeDecorator } from './TreeDecorator.js';

const CATEGORIES: readonly RegistrationCategory[] = ['shapes', 'commands', 'decorators', 'attributes'];

function publish<T>(target: Map<string, T>, names: readonly string[], providers: readonly T[]): void {
  providers.forEach((provider, index) => target.set(names[index]!, provider));
}

/** Per-instance extension registry coordinating committed extensions and transactional plugin staging. */
export class PluginRegistry {
  private readonly shapeProviders = new Map<string, ShapeProvider>();
  private readonly commandProviders = new Map<string, CommandProvider>();
  readonly shapes = new ShapeFactory(this.shapeProviders);
  readonly commands = new CommandRegistry(this.commandProviders);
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
      commit: (staged, names) => {
        for (const category of CATEGORIES) {
          for (const name of names[category]) {
            if (this.has(category, name)) throw new Error(`duplicate registration: ${category}/${name}`);
          }
        }
        // Publish by verified keys only. No plugin code can fail halfway through these writes.
        publish(this.shapeProviders, names.shapes, staged.shapes);
        publish(this.commandProviders, names.commands, staged.commands);
        publish(this.decorators, names.decorators, staged.decorators);
        publish(this.attributeHandlers, names.attributes, staged.attributes);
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
