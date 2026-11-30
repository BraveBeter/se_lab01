import { AttributeDispatcher } from '../application/AttributeDispatcher.js';
import { Editor } from '../application/Editor.js';
import type { Plugin, PluginManifestContributes } from '../application/PluginContext.js';
import { PluginRegistry } from '../application/PluginRegistry.js';
import type { SvgRepository } from '../application/SvgRepository.js';
import { TreeFormatter } from '../application/TreeFormatter.js';
import { LocalSvgRepository } from '../infrastructure/LocalSvgRepository.js';
import { SvgCodec } from '../infrastructure/SvgCodec.js';
import { Cli } from '../presentation/Cli.js';
import { CommandParser } from '../presentation/CommandParser.js';
import { CommandRunner } from '../presentation/CommandRunner.js';
import { BuiltinPlugin } from './BuiltinPlugin.js';

export interface AppRuntimeOptions {
  readonly repository?: SvgRepository | undefined;
}

/** Composition root constructing an isolated per-instance CLI runtime and extension registry. */
export class AppRuntime {
  readonly registry: PluginRegistry;
  readonly codec: SvgCodec;
  readonly repository: SvgRepository;
  readonly formatter: TreeFormatter;
  readonly dispatcher: AttributeDispatcher;
  readonly editor: Editor;
  readonly parser: CommandParser;
  readonly runner: CommandRunner;
  readonly cli: Cli;

  private constructor(options: AppRuntimeOptions = {}) {
    this.registry = new PluginRegistry();
    this.codec = new SvgCodec(this.registry.shapes);
    this.repository = options.repository ?? new LocalSvgRepository(this.codec);
    this.formatter = new TreeFormatter(() => this.registry.listTreeDecorators());
    this.dispatcher = new AttributeDispatcher(() => this.registry.listAttributeHandlers());
    this.editor = new Editor(this.repository, (event) => this.registry.dispatchEditorEvent(event));
    this.parser = new CommandParser(this.registry.commands);
    this.runner = new CommandRunner(this.editor, this.parser);
    this.cli = new Cli(this.runner);

    this.registry.activatePlugin(new BuiltinPlugin({
      registry: this.registry,
      formatter: this.formatter,
      dispatcher: this.dispatcher,
    }));
  }

  static create(options: AppRuntimeOptions = {}): AppRuntime {
    return new AppRuntime(options);
  }

  activatePlugin(
    plugin: Plugin,
    options?: Readonly<Record<string, unknown>>,
    declaredContributes?: PluginManifestContributes,
  ): void {
    this.registry.activatePlugin(plugin, options, declaredContributes);
  }
}
