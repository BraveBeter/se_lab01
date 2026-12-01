import type { Shape } from './Shape.js';
import type { ShapeProvider } from './ShapeProvider.js';

/** Registry-backed shape factory that dispatches strictly through registered ShapeProvider instances. */
export class ShapeFactory {
  constructor(private readonly providers = new Map<string, ShapeProvider>()) {}

  register(provider: ShapeProvider): void {
    this.validateProvider(provider);
    if (this.providers.has(provider.type)) {
      throw new Error(`duplicate registration: shapes/${provider.type}`);
    }
    this.providers.set(provider.type, provider);
  }

  has(type: string): boolean {
    return this.providers.has(type);
  }

  get(type: string): ShapeProvider | undefined {
    return this.providers.get(type);
  }

  list(): readonly ShapeProvider[] {
    return Object.freeze([...this.providers.values()]);
  }

  require(type: string): ShapeProvider {
    const provider = this.providers.get(type);
    if (provider === undefined) {
      throw new Error(`unknown shape type: ${type} (is the plugin loaded?)`);
    }
    return provider;
  }

  create(type: string, id: string, params: readonly string[]): Shape {
    return this.require(type).create(id, params);
  }

  resolveSvgProvider(tagName: string, attributes: Readonly<Record<string, string>>): ShapeProvider {
    const kind = attributes['data-kind'];
    if (kind !== undefined && kind.trim().length > 0) {
      const kindProvider = this.providers.get(kind);
      if (kindProvider !== undefined && kindProvider.svgTag === tagName) {
        return kindProvider;
      }
    }
    const tagProvider = this.providers.get(tagName);
    if (tagProvider !== undefined && tagProvider.svgTag === tagName) {
      return tagProvider;
    }
    throw new Error(`unknown shape type: ${tagName} (is the plugin loaded?)`);
  }

  fromAttributes(type: string, id: string, attributes: Readonly<Record<string, string>>, text?: string): Shape {
    const provider = this.resolveSvgProvider(type, attributes);
    return provider.fromSvg({
      id,
      tagName: type,
      attributes,
      textContent: text,
      children: [],
      warn: () => undefined,
    });
  }

  private validateProvider(provider: ShapeProvider): void {
    if (typeof provider !== 'object' || provider === null) {
      throw new Error('invalid shape provider');
    }
    if (typeof provider.type !== 'string' || provider.type.trim().length === 0) {
      throw new Error('invalid registration name for shapes: <empty>');
    }
    if (typeof provider.svgTag !== 'string' || provider.svgTag.trim().length === 0) {
      throw new Error(`invalid shape provider "${provider.type}": svgTag is required`);
    }
    if (typeof provider.isContainer !== 'boolean') {
      throw new Error(`invalid shape provider "${provider.type}": isContainer must be boolean`);
    }
    if (typeof provider.create !== 'function' || typeof provider.fromSvg !== 'function') {
      throw new Error(`invalid shape provider "${provider.type}": create and fromSvg are required`);
    }
  }
}
