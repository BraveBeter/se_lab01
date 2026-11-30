import { Rect } from '../../domain/Rect.js';
import type { Shape } from '../../domain/Shape.js';
import type { ShapeProvider, ShapeReadContext } from '../../domain/ShapeProvider.js';
import { ShapeNumberParser } from './ShapeNumberParser.js';

export class RectShapeProvider implements ShapeProvider {
  readonly type = 'rect';
  readonly svgTag = 'rect';
  readonly isContainer = false;
  readonly helpSyntax = 'rect <id> <x> <y> <w> <h> [fill]';

  constructor(private readonly parser = new ShapeNumberParser()) {}

  create(id: string, params: readonly string[]): Shape {
    this.parser.requireParamCount(this.type, params, 4, 5);
    return new Rect(
      id,
      this.parser.number(params[0], 'x'),
      this.parser.number(params[1], 'y'),
      this.parser.number(params[2], 'width'),
      this.parser.number(params[3], 'height'),
      params[4],
    );
  }

  fromSvg(context: ShapeReadContext): Shape {
    return new Rect(
      context.id,
      this.parser.attribute(context.attributes, 'x'),
      this.parser.attribute(context.attributes, 'y'),
      this.parser.attribute(context.attributes, 'width'),
      this.parser.attribute(context.attributes, 'height'),
      undefined,
      context.attributes,
    );
  }
}
