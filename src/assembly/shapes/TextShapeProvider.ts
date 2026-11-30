import type { Shape } from '../../domain/Shape.js';
import type { ShapeProvider, ShapeReadContext } from '../../domain/ShapeProvider.js';
import { TextShape } from '../../domain/TextShape.js';
import { ShapeNumberParser } from './ShapeNumberParser.js';

export class TextShapeProvider implements ShapeProvider {
  readonly type = 'text';
  readonly svgTag = 'text';
  readonly isContainer = false;
  readonly helpSyntax = 'text <id> <x> <y> "content"';

  constructor(private readonly parser = new ShapeNumberParser()) {}

  create(id: string, params: readonly string[]): Shape {
    this.parser.requireParamCount(this.type, params, 3, 3);
    return new TextShape(
      id,
      this.parser.number(params[0], 'x'),
      this.parser.number(params[1], 'y'),
      params[2] ?? '',
    );
  }

  fromSvg(context: ShapeReadContext): Shape {
    return new TextShape(
      context.id,
      this.parser.attribute(context.attributes, 'x'),
      this.parser.attribute(context.attributes, 'y'),
      context.textContent ?? '',
      context.attributes,
    );
  }
}
