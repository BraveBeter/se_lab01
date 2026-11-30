import type { Shape } from '../domain/Shape.js';
import type { SvgDocument } from '../domain/SvgDocument.js';

/** Frozen, read-only snapshot view of a single SVG shape for plugins and decorators. */
export interface ReadonlyShapeView {
  readonly id: string;
  readonly type: string;
  readonly svgTag: string;
  readonly label: string;
  readonly treeLabel: string;
  readonly isContainer: boolean;
  readonly canUngroup: boolean;
  readonly parentId: string | null;
  readonly attributes: Readonly<Record<string, string>>;
  readonly textContent: string | undefined;
  readonly children: readonly ReadonlyShapeView[];
}

/** Frozen, read-only snapshot view of an SvgDocument. */
export interface ReadonlyDocumentView {
  readonly width: number;
  readonly height: number;
  readonly elementCount: number;
  readonly rootAttributes: Readonly<Record<string, string>>;
  readonly children: readonly ReadonlyShapeView[];
  findShape(id: string): ReadonlyShapeView | undefined;
  getShape(id: string): ReadonlyShapeView;
}

/** Creates deeply frozen read-only views over an SvgDocument without exposing mutable domain nodes. */
export class ReadonlyDocumentViewSnapshot implements ReadonlyDocumentView {
  readonly width: number;
  readonly height: number;
  readonly elementCount: number;
  readonly rootAttributes: Readonly<Record<string, string>>;
  readonly children: readonly ReadonlyShapeView[];
  private readonly byId: ReadonlyMap<string, ReadonlyShapeView>;

  private constructor(document: SvgDocument) {
    this.width = document.width;
    this.height = document.height;
    this.elementCount = document.elementCount;
    this.rootAttributes = Object.freeze({ ...document.rootAttributes });
    const index = new Map<string, ReadonlyShapeView>();
    this.children = Object.freeze(
      document.children.map((shape) => ReadonlyDocumentViewSnapshot.freezeShape(shape, index)),
    );
    this.byId = index;
    Object.freeze(this);
  }

  static from(document: SvgDocument): ReadonlyDocumentView {
    return new ReadonlyDocumentViewSnapshot(document);
  }

  findShape(id: string): ReadonlyShapeView | undefined {
    return this.byId.get(id);
  }

  getShape(id: string): ReadonlyShapeView {
    const found = this.byId.get(id);
    if (found === undefined) throw new Error(`no such shape: ${id}`);
    return found;
  }

  private static freezeShape(shape: Shape, index: Map<string, ReadonlyShapeView>): ReadonlyShapeView {
    const children = Object.freeze(
      shape.children.map((child) => ReadonlyDocumentViewSnapshot.freezeShape(child, index)),
    );
    const view: ReadonlyShapeView = Object.freeze({
      id: shape.id,
      type: shape.type,
      svgTag: shape.svgTag,
      label: shape.label,
      treeLabel: shape.treeLabel,
      isContainer: shape.isContainer,
      canUngroup: shape.canUngroup,
      parentId: shape.parent?.id ?? null,
      attributes: Object.freeze({ ...shape.attributes }),
      textContent: shape.textContent,
      children,
    });
    index.set(view.id, view);
    return view;
  }
}
