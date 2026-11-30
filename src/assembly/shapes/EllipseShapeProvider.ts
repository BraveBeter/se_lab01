import { Ellipse } from '../../domain/Ellipse.js';
import type { Shape } from '../../domain/Shape.js';
import type { ShapeProvider, ShapeReadContext } from '../../domain/ShapeProvider.js';
import { ShapeNumberParser } from './ShapeNumberParser.js';

export class EllipseShapeProvider implements ShapeProvider {
  readonly type = 'ellipse';
  readonly svgTag = 'ellipse';
  readonly isContainer = false;
  readonly helpSyntax = 'ellipse <id> <cx> <cy> <rx> <ry> [fill]';

  constructor(private readonly parser = new ShapeNumberParser()) {}

  create(id: string, params: readonly string[]): Shape {
    this.parser.requireParamCount(this.type, params, 4, 5);
    return new Ellipse(
      id,
      this.parser.number(params[0], 'cx'),
      this.parser.number(params[1], 'cy'),
      this.parser.number(params[2], 'rx'),
      this.parser.number(params[3], 'ry'),
      params[4],
    );
  }

  fromSvg(context: ShapeReadContext): Shape {
    return new Ellipse(
      context.id,
      this.parser.attribute(context.attributes, 'cx'),
      this.parser.attribute(context.attributes, 'cy'),
      this.parser.attribute(context.attributes, 'rx'),
      this.parser.attribute(context.attributes, 'ry'),
      undefined,
      context.attributes,
    );
  }
}
