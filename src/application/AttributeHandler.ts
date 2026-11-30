import type { ReadonlyDocumentView, ReadonlyShapeView } from './ReadonlyDocumentView.js';

/** Optional display overrides returned by an AttributeHandler for command/undo summaries. */
export interface AttributeEditFeedback {
  readonly previousValue?: string | undefined;
  readonly nextValue?: string | undefined;
  readonly output?: string | undefined;
  readonly undoOutput?: string | undefined;
}

/** Scoped write capability passed to AttributeHandler.apply during a single set transaction. */
export interface AttributeTransaction {
  readonly document: ReadonlyDocumentView;
  findShape(id: string): ReadonlyShapeView | undefined;
  getShape(id: string): ReadonlyShapeView;
  getAttribute(targetShapeId: string, attr: string): string | undefined;
  setAttribute(targetShapeId: string, attr: string, value: string): void;
}

/** Extension point for defining custom or propagated attribute semantics on shapes. */
export interface AttributeHandler {
  readonly name: string;
  handles(shapeId: string, attr: string, view: ReadonlyDocumentView): boolean;
  apply(shapeId: string, attr: string, value: string, tx: AttributeTransaction): AttributeEditFeedback | void;
}
