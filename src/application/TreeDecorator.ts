import type { ReadonlyDocumentView, ReadonlyShapeView } from './ReadonlyDocumentView.js';

/** Event kinds emitted by Editor after successful state-changing operations. */
export type EditorEventType = 'init' | 'read' | 'save' | 'canvas' | 'edit' | 'undo' | 'redo';

/** Snapshot payload delivered to TreeDecorator.onEditorEvent listeners. */
export interface EditorEvent {
  readonly type: EditorEventType;
  readonly document: ReadonlyDocumentView;
  readonly filePath?: string | undefined;
  readonly revision: number;
}

/** Read-only context passed to TreeDecorator.decorate for each formatted tree line. */
export interface TreeLineContext {
  readonly kind: 'root' | 'shape';
  readonly document: ReadonlyDocumentView;
  readonly shape?: ReadonlyShapeView | undefined;
  readonly savedDocument?: ReadonlyDocumentView | undefined;
  readonly revision: number;
  readonly hasSavedBaseline: boolean;
}

/** Extension point for appending end-of-line labels to tree output lines. */
export interface TreeDecorator {
  readonly name: string;
  decorate(context: TreeLineContext): string | undefined;
  onEditorEvent?(event: EditorEvent): void;
}
