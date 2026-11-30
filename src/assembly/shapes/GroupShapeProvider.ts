import { Group } from '../../domain/Group.js';
import type { Shape } from '../../domain/Shape.js';
import type { ShapeProvider, ShapeReadContext } from '../../domain/ShapeProvider.js';
import { ShapeNumberParser } from './ShapeNumberParser.js';

export class GroupShapeProvider implements ShapeProvider {
  readonly type = 'g';
  readonly svgTag = 'g';
  readonly isContainer = true;
  readonly helpSyntax = 'g <id>';

  constructor(private readonly parser = new ShapeNumberParser()) {}

  create(id: string, params: readonly string[]): Shape {
    this.parser.requireParamCount(this.type, params, 0, 0);
    return new Group(id);
  }

  fromSvg(context: ShapeReadContext): Shape {
    const group = new Group(context.id, context.attributes);
    for (const child of context.children) {
      group.add(child);
    }
    return group;
  }
}
