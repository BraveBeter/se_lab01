import type { SvgDocument } from '../domain/SvgDocument.js';
import type { AttributeEditFeedback, AttributeHandler } from './AttributeHandler.js';
import type { EditResult } from './EditCommand.js';
import { ReadonlyDocumentViewSnapshot } from './ReadonlyDocumentView.js';
import { ScopedAttributeTransaction } from './ScopedAttributeTransaction.js';

/** Dispatches set commands to registered AttributeHandlers with conflict rejection and atomic fallback rules. */
export class AttributeDispatcher {
  constructor(private readonly getHandlers: () => readonly AttributeHandler[] = () => []) {}

  dispatch(document: SvgDocument, shapeId: string, attr: string, value: string): EditResult {
    const shape = document.requireShape(shapeId);
    const initialView = ReadonlyDocumentViewSnapshot.from(document);
    const previous = attr === 'text' ? shape.textContent : shape.attributes[attr];

    const matched = this.getHandlers().filter((handler) => handler.handles(shapeId, attr, initialView));
    if (matched.length === 0) {
      shape.setAttribute(attr, value);
      return {
        output: `${shape.label} updated: ${attr}=${JSON.stringify(value)}`,
        undoOutput: `${shape.label} updated: ${attr}=${previous === undefined ? '(unset)' : JSON.stringify(previous)}`,
      };
    }

    if (matched.length > 1) {
      const names = matched.map((handler) => handler.name).sort((left, right) => (
        left < right ? -1 : left > right ? 1 : 0
      ));
      throw new Error(`conflicting attribute handlers: ${shapeId}.${attr} (${names.join(', ')})`);
    }

    const handler = matched[0]!;
    const tx = new ScopedAttributeTransaction(document);
    let feedback: AttributeEditFeedback | void;
    try {
      const rawResult: unknown = handler.apply(shapeId, attr, value, tx);
      if (this.isPromiseLike(rawResult)) {
        throw new Error(`attribute handler "${handler.name}" must be synchronous`);
      }
      feedback = rawResult as AttributeEditFeedback | void;
    } finally {
      tx.revoke();
    }

    document.validateStructure();
    const nextDisplay = feedback?.nextValue ?? value;
    const previousDisplay = feedback?.previousValue ?? previous;
    return {
      output: feedback?.output ?? `${shape.label} updated: ${attr}=${JSON.stringify(nextDisplay)}`,
      undoOutput: feedback?.undoOutput
        ?? `${shape.label} updated: ${attr}=${previousDisplay === undefined ? '(unset)' : JSON.stringify(previousDisplay)}`,
    };
  }

  private isPromiseLike(value: unknown): boolean {
    return (typeof value === 'object' || typeof value === 'function')
      && value !== null
      && typeof (value as { then?: unknown }).then === 'function';
  }
}
