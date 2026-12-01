import { Group, Rect, TextShape, type Shape } from '../../extension/index.js';

export function boxPartIds(id: string): { rect: string; label: string } {
  return { rect: `${id}-rect`, label: `${id}-label` };
}

export class Box extends Group {
  override readonly type = 'box';

  constructor(id: string, attributes: Readonly<Record<string, string>> = {}) {
    super(id, { ...attributes, 'data-kind': 'box' });
  }

  override get canUngroup(): boolean { return false; }

  override validateStructure(): void {
    const { rect, label } = boxPartIds(this.id);
    const children = this.children;
    if (!(children.find(child => child.id === rect) instanceof Rect)
      || !(children.find(child => child.id === label) instanceof TextShape)) {
      throw new Error(`box ${this.id} requires direct children ${rect} (rect) and ${label} (text)`);
    }
  }

  protected override assertCanDetach(child: Shape): void {
    const { rect, label } = boxPartIds(this.id);
    if (child.id === rect || child.id === label) {
      throw new Error(`cannot detach required child ${child.id} from box ${this.id}`);
    }
  }

  override clone(): Box {
    const copy = new Box(this.id, this.attributes);
    this.cloneChildrenInto(copy);
    return copy;
  }
}
