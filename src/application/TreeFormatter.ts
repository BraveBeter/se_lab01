import type { Shape } from '../domain/Shape.js';
import type { SvgDocument } from '../domain/SvgDocument.js';
import { ReadonlyDocumentViewSnapshot, type ReadonlyDocumentView } from './ReadonlyDocumentView.js';
import type { TreeDecorator, TreeLineContext } from './TreeDecorator.js';

/** Save-point and revision metadata passed to TreeFormatter and TreeDecorator contexts. */
export interface TreeRenderState {
  readonly savedDocument?: ReadonlyDocumentView | undefined;
  readonly revision: number;
  readonly hasSavedBaseline: boolean;
}

export class TreeFormatter {
  constructor(private readonly getDecorators: () => readonly TreeDecorator[] = () => []) {}

  tree(document: SvgDocument, id?: string, state?: TreeRenderState): readonly string[] {
    const docView = ReadonlyDocumentViewSnapshot.from(document);
    const renderState: TreeRenderState = state ?? { revision: 0, hasSavedBaseline: false };
    if (id !== undefined) {
      const shape = document.requireShape(id);
      return [
        this.formatShapeLine(shape, docView, renderState),
        ...this.branches(shape.children, '', docView, renderState),
      ];
    }
    const rootLine = this.applyDecorators(`svg (${document.width}x${document.height})`, {
      kind: 'root',
      document: docView,
      savedDocument: renderState.savedDocument,
      revision: renderState.revision,
      hasSavedBaseline: renderState.hasSavedBaseline,
    });
    return [rootLine, ...this.branches(document.children, '', docView, renderState)];
  }

  show(document: SvgDocument, id: string): readonly string[] {
    const shape = document.requireShape(id);
    const styles = new Set(['fill', 'stroke', 'stroke-width']);
    const attributes = Object.entries(shape.attributes);
    const geometry = attributes.filter(([key]) => !styles.has(key)).map(([key, value]) => `${key}=${value}`);
    const presentation = attributes.filter(([key]) => styles.has(key)).map(([key, value]) => `${key}=${value}`);
    const lines = [geometry.join(' '), presentation.join(' ')].filter(Boolean);
    if (shape.textContent !== undefined) lines.push(`text=${JSON.stringify(shape.textContent)}`);
    return [`${shape.label}  parent=${shape.parent?.label ?? 'svg'}`, ...lines.map(value => `  ${value}`)];
  }

  private formatShapeLine(shape: Shape, docView: ReadonlyDocumentView, state: TreeRenderState): string {
    const summary = shape.summary();
    const base = summary ? `${shape.treeLabel}  ${summary}` : shape.treeLabel;
    return this.applyDecorators(base, {
      kind: 'shape',
      document: docView,
      shape: docView.getShape(shape.id),
      savedDocument: state.savedDocument,
      revision: state.revision,
      hasSavedBaseline: state.hasSavedBaseline,
    });
  }

  private applyDecorators(baseLine: string, context: TreeLineContext): string {
    const tags: string[] = [];
    for (const decorator of this.getDecorators()) {
      let tag: string | undefined;
      try {
        tag = decorator.decorate(context);
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);
        throw new Error(`tree decorator "${decorator.name}" failed: ${reason}`, { cause: error });
      }
      if (tag !== undefined) {
        const trimmed = tag.trim();
        if (trimmed.length > 0) tags.push(trimmed);
      }
    }
    return tags.length > 0 ? `${baseLine} ${tags.join(' ')}` : baseLine;
  }

  private branches(
    children: readonly Shape[],
    prefix: string,
    docView: ReadonlyDocumentView,
    state: TreeRenderState,
  ): string[] {
    return children.flatMap((shape, index) => {
      const last = index === children.length - 1;
      return [
        `${prefix}${last ? '└── ' : '├── '}${this.formatShapeLine(shape, docView, state)}`,
        ...this.branches(shape.children, `${prefix}${last ? '    ' : '│   '}`, docView, state),
      ];
    });
  }
}
