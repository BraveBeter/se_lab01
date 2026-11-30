import { Circle } from '../../domain/Circle.js';
import type { Shape } from '../../domain/Shape.js';
import type { ShapeProvider, ShapeReadContext } from '../../domain/ShapeProvider.js';
import { ShapeNumberParser } from './ShapeNumberParser.js';

export class CircleShapeProvider implements ShapeProvider {
  readonly type = 'circle';
  readonly svgTag = 'circle';
  readonly isContainer = false;
  readonly helpSyntax = 'circle <id> <cx> <cy> <r> [fill]';

  constructor(private readonly parser = new ShapeNumberParser()) {}

  create(id: string, params: readonly string[]): Shape {
    this.parser.requireParamCount(this.type, params, 3, 4);
    return new Circle(
      id,
      this.parser.number(params[0], 'cx'),
      this.parser.number(params[1], 'cy'),
      this.parser.number(params[2], 'r'),
      params[3],
    );
  }

  fromSvg(context: ShapeReadContext): Shape {
    return new Circle(
      context.id,
      this.parser.attribute(context.attributes, 'cx'),
      this.parser.attribute(context.attributes, 'cy'),
      this.parser.attribute(context.attributes, 'r'),
      undefined,
      context.attributes,
    );
  }
}
