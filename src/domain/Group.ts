import { Shape } from './Shape.js';

export class Group extends Shape {
  readonly type: string = 'g';
  private readonly members: Shape[] = [];

  constructor(id: string, extras: Readonly<Record<string, string>> = {}) {
    super(id, {}, [], [], extras);
  }

  override get svgTag(): string { return 'g'; }
  override get children(): readonly Shape[] { return Object.freeze([...this.members]); }
  override get isContainer(): boolean { return true; }
  override asContainer(): Group { return this; }

  /** Subclasses may override to prevent removing required composite children. */
  protected assertCanDetach(child: Shape): void {
    void child;
  }

  /** Validates whether a child may be detached from this container without mutating state. */
  checkDetach(child: Shape): void {
    this.assertCanDetach(child);
  }

  add(shape: Shape, index = this.members.length): void {
    if (!Number.isInteger(index) || index < 0 || index > this.members.length) throw new Error(`invalid child index: ${index}`);
    for (let ancestor: Shape | null = this; ancestor !== null; ancestor = ancestor.parent) {
      if (ancestor === shape) throw new Error(`cannot move a container into its own descendant: ${shape.id}`);
    }
    const previousParent = shape.parent;
    const previousIndex = previousParent === this ? this.indexOf(shape) : -1;
    if (previousParent === this) {
      // Same-parent reorder moves within members without detaching protected children.
      this.members.splice(previousIndex, 1);
      const insertion = previousIndex < index ? index - 1 : index;
      this.members.splice(insertion, 0, shape);
      return;
    }
    if (previousParent !== null) previousParent.remove(shape);
    this.members.splice(index, 0, shape);
    this.setChildParent(shape, this);
  }

  remove(shape: Shape): number {
    const index = this.indexOf(shape);
    if (index < 0) throw new Error(`no such child: ${shape.id}`);
    this.assertCanDetach(shape);
    this.members.splice(index, 1);
    this.setChildParent(shape, null);
    return index;
  }

  indexOf(shape: Shape): number { return this.members.indexOf(shape); }

  protected cloneChildrenInto(target: Group): void {
    for (const child of this.members) target.add(child.clone());
  }

  clone(): Group {
    const copy = new Group(this.id, this.attributes);
    this.cloneChildrenInto(copy);
    return copy;
  }

  summary(): string { return this.withStyle(''); }
}
