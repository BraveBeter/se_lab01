import { Line } from '../../domain/Line.js';
import type { Shape } from '../../domain/Shape.js';
import type { ShapeProvider, ShapeReadContext } from '../../domain/ShapeProvider.js';
import { ShapeNumberParser } from './ShapeNumberParser.js';

export class LineShapeProvider implements ShapeProvider {
  readonly type = 'line';
  readonly svgTag = 'line';
  readonly isContainer = false;
  readonly helpSyntax = 'line <id> <x1> <y1> <x2> <y2> [stroke]';

  constructor(private readonly parser = new ShapeNumberParser()) {}

  create(id: string, params: readonly string[]): Shape {
    this.parser.requireParamCount(this.type, params, 4, 5);
    return new Line(
      id,
      this.parser.number(params[0], 'x1'),
      this.parser.number(params[1], 'y1'),
      this.parser.number(params[2], 'x2'),
      this.parser.number(params[3], 'y2'),
      params[4],
    );
  }

  fromSvg(context: ShapeReadContext): Shape {
    return new Line(
      context.id,
      this.parser.attribute(context.attributes, 'x1'),
      this.parser.attribute(context.attributes, 'y1'),
      this.parser.attribute(context.attributes, 'x2'),
      this.parser.attribute(context.attributes, 'y2'),
      undefined,
      context.attributes,
    );
  }
}
