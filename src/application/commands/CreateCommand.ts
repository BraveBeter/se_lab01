import type { ShapeFactory } from '../../domain/ShapeFactory.js';
import type { SvgDocument } from '../../domain/SvgDocument.js';
import { Arguments } from '../Arguments.js';
import { EditCommand, type EditResult } from '../EditCommand.js';

export class CreateCommand extends EditCommand {
  constructor(
    private readonly args: readonly string[],
    private readonly shapeFactory: ShapeFactory,
  ) {
    super();
  }

  override apply(document: SvgDocument): EditResult {
    let values = this.args;
    new Arguments(values).count(2, Infinity, 'create <type> <id> [params…] [in <containerId>]');
    let parentId: string | undefined;
    if (values.length >= 4 && values.at(-2) === 'in') {
      parentId = values.at(-1)!;
      values = values.slice(0, -2);
    }
    const args = new Arguments(values);
    const type = args.at(0);
    const id = args.at(1);
    const provider = this.shapeFactory.require(type);
    const shape = this.shapeFactory.create(type, id, args.slice(2));
    const parent = parentId === undefined ? undefined : document.requireContainer(parentId);
    document.add(shape, parentId);
    return {
      output: provider.formatCreated
        ? provider.formatCreated(shape, parent)
        : `${shape.label} created${parent ? ` in ${parent.treeLabel}` : ''}`,
      undoOutput: `${shape.label} creation undone`,
    };
  }
}
