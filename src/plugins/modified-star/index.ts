import type {
  EditorEvent,
  Plugin,
  PluginContext,
  ReadonlyDocumentView,
  ReadonlyShapeView,
  TreeDecorator,
  TreeLineContext,
} from '../../extension/index.js';
import manifest from './package.json' with { type: 'json' };

export const modifiedStarContributes = manifest.contributes;

interface DirtyMarks {
  readonly revision: number;
  readonly root: boolean;
  readonly shapeIds: ReadonlySet<string>;
}

function sameAttributes(
  current: Readonly<Record<string, string>>,
  saved: Readonly<Record<string, string>>,
): boolean {
  const entries = Object.entries(current);
  return entries.length === Object.keys(saved).length
    && entries.every(([name, value]) => saved[name] === value);
}

function sameChildOrder(current: readonly ReadonlyShapeView[], saved: readonly ReadonlyShapeView[]): boolean {
  return current.length === saved.length && current.every((child, index) => child.id === saved[index]?.id);
}

function sameShape(current: ReadonlyShapeView, saved: ReadonlyShapeView): boolean {
  return current.type === saved.type && current.svgTag === saved.svgTag
    && current.parentId === saved.parentId && current.textContent === saved.textContent
    && sameAttributes(current.attributes, saved.attributes)
    && sameChildOrder(current.children, saved.children);
}

class ModifiedStar implements TreeDecorator {
  readonly name = 'modified-star';
  private savedDocument: ReadonlyDocumentView | undefined;
  private marks: DirtyMarks | undefined;

  onEditorEvent(event: EditorEvent): void {
    this.marks = undefined;
    if (event.type === 'save' || event.type === 'read') this.savedDocument = event.document;
    if (event.type === 'init') this.savedDocument = undefined;
  }

  decorate(context: TreeLineContext): string | undefined {
    // The host provides the saved view when the decorator was activated after a save or read.
    const saved = this.savedDocument ?? context.savedDocument;
    if (saved === undefined) return '*';

    if (this.marks?.revision !== context.revision) {
      this.marks = this.compare(context.document, saved, context.revision);
    }
    const dirty = context.kind === 'root'
      ? this.marks.root
      : context.shape !== undefined && this.marks.shapeIds.has(context.shape.id);
    return dirty ? '*' : undefined;
  }

  private compare(current: ReadonlyDocumentView, saved: ReadonlyDocumentView, revision: number): DirtyMarks {
    const shapeIds = new Set<string>();
    const visit = (shape: ReadonlyShapeView): void => {
      const original = saved.findShape(shape.id);
      if (original === undefined || !sameShape(shape, original)) shapeIds.add(shape.id);
      for (const child of shape.children) visit(child);
    };
    for (const child of current.children) visit(child);

    // A removed node changes its former parent's ordered child list, even with no current line to mark.
    const root = shapeIds.size > 0 || current.width !== saved.width || current.height !== saved.height
      || !sameAttributes(current.rootAttributes, saved.rootAttributes)
      || !sameChildOrder(current.children, saved.children);
    return { revision, root, shapeIds };
  }
}

class ModifiedStarPlugin implements Plugin {
  readonly name = manifest.name;

  activate(context: PluginContext): void {
    context.registerTreeDecorator(new ModifiedStar());
  }
}

export default new ModifiedStarPlugin();
