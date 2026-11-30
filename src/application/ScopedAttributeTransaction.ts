import type { SvgDocument } from '../domain/SvgDocument.js';
import type { AttributeTransaction } from './AttributeHandler.js';
import { ReadonlyDocumentViewSnapshot, type ReadonlyDocumentView, type ReadonlyShapeView } from './ReadonlyDocumentView.js';

/** Transaction-scoped write capability revoked as soon as AttributeHandler.apply completes. */
export class ScopedAttributeTransaction implements AttributeTransaction {
  private active = true;

  constructor(private readonly workingDocument: SvgDocument) {}

  get document(): ReadonlyDocumentView {
    this.assertActive();
    return ReadonlyDocumentViewSnapshot.from(this.workingDocument);
  }

  findShape(id: string): ReadonlyShapeView | undefined {
    this.assertActive();
    return ReadonlyDocumentViewSnapshot.from(this.workingDocument).findShape(id);
  }

  getShape(id: string): ReadonlyShapeView {
    this.assertActive();
    return ReadonlyDocumentViewSnapshot.from(this.workingDocument).getShape(id);
  }

  getAttribute(targetShapeId: string, attr: string): string | undefined {
    this.assertActive();
    const target = this.workingDocument.requireShape(targetShapeId);
    return attr === 'text' ? target.textContent : target.attributes[attr];
  }

  setAttribute(targetShapeId: string, attr: string, value: string): void {
    this.assertActive();
    const target = this.workingDocument.requireShape(targetShapeId);
    target.setAttribute(attr, value);
  }

  revoke(): void {
    this.active = false;
  }

  private assertActive(): void {
    if (!this.active) {
      throw new Error('attribute transaction is no longer active');
    }
  }
}
