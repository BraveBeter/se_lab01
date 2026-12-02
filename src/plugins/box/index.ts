import {
  Arguments,
  Rect,
  TextShape,
  type AttributeEditFeedback,
  type AttributeHandler,
  type AttributeTransaction,
  type Group,
  type Plugin,
  type PluginContext,
  type ReadonlyDocumentView,
  type Shape,
  type ShapeProvider,
  type ShapeReadContext,
  type TreeDecorator,
  type TreeLineContext,
} from '../../extension/index.js';
import { Box, boxPartIds } from './Box.js';
import manifest from './package.json' with { type: 'json' };

export const boxContributes = manifest.contributes;

class BoxShapeProvider implements ShapeProvider {
  readonly type = 'box';
  readonly svgTag = 'g';
  readonly isContainer = true;
  readonly helpSyntax = 'box <id> <x> <y> <w> <h> "<title>"';

  create(id: string, params: readonly string[]): Box {
    const args = new Arguments(params);
    args.count(5, 5, `create ${this.helpSyntax} [in <containerId>]`);
    const x = args.number(0);
    const y = args.number(1);
    const width = args.number(2);
    const height = args.number(3);
    const { rect, label } = boxPartIds(id);
    const box = new Box(id);
    box.add(new Rect(rect, x, y, width, height, '#4a90d9'));
    box.add(new TextShape(label, x + 20, y + height / 2 + 5, args.at(4)));
    return box;
  }

  fromSvg(context: ShapeReadContext): Box {
    const box = new Box(context.id, context.attributes);
    for (const child of context.children) box.add(child);
    box.validateStructure();
    return box;
  }

  formatCreated(shape: Shape, parent?: Group): string {
    const { rect, label } = boxPartIds(shape.id);
    const location = parent === undefined ? '' : ` in ${parent.treeLabel}`;
    return `${shape.label} created (${shape.treeLabel} + rect#${rect} + text#${label})${location}`;
  }
}

class BoxAttributeHandler implements AttributeHandler {
  readonly name = 'box-attributes';

  handles(shapeId: string, attr: string, view: ReadonlyDocumentView): boolean {
    return (attr === 'fill' || attr === 'label') && view.findShape(shapeId)?.type === 'box';
  }

  apply(shapeId: string, attr: string, value: string, tx: AttributeTransaction): AttributeEditFeedback {
    const { rect, label } = boxPartIds(shapeId);
    if (attr === 'fill') {
      const previous = tx.getAttribute(rect, 'fill');
      tx.setAttribute(rect, 'fill', value);
      return {
        output: `box#${shapeId} fill propagated to ${rect}`,
        undoOutput: `box#${shapeId} fill restored on ${rect}: ${previous ?? '(unset)'}`,
      };
    }
    const previous = tx.getAttribute(label, 'text');
    tx.setAttribute(label, 'text', value);
    return {
      output: `box#${shapeId} label updated: ${JSON.stringify(value)}`,
      undoOutput: `box#${shapeId} label restored: ${JSON.stringify(previous)}`,
    };
  }
}

class BoxTypeLabel implements TreeDecorator {
  readonly name = 'box-type-label';

  decorate(context: TreeLineContext): string | undefined {
    return context.shape?.type === 'box' && context.shape.isContainer ? '(box)' : undefined;
  }
}

class BoxPlugin implements Plugin {
  readonly name = manifest.name;

  activate(context: PluginContext): void {
    context.registerShape(new BoxShapeProvider());
    context.registerAttributeHandler(new BoxAttributeHandler());
    context.registerTreeDecorator(new BoxTypeLabel());
  }
}

export default new BoxPlugin();
