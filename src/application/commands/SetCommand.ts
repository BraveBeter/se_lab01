import type { SvgDocument } from '../../domain/SvgDocument.js';
import { Arguments } from '../Arguments.js';
import type { AttributeDispatcher } from '../AttributeDispatcher.js';
import { EditCommand, type EditResult } from '../EditCommand.js';

export class SetCommand extends EditCommand {
  constructor(
    private readonly args: readonly string[],
    private readonly dispatcher: AttributeDispatcher,
  ) {
    super();
  }

  override apply(document: SvgDocument): EditResult {
    const args = new Arguments(this.args);
    args.count(3, 3, 'set <id> <attr> <value>');
    return this.dispatcher.dispatch(document, args.at(0), args.at(1), args.at(2));
  }
}
