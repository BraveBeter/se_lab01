import type { Group } from './Group.js';
import type { Shape } from './Shape.js';

/** Read-only context passed to a ShapeProvider when decoding an SVG element. */
export interface ShapeReadContext {
  readonly id: string;
  readonly tagName: string;
  readonly attributes: Readonly<Record<string, string>>;
  readonly textContent: string | undefined;
  readonly children: readonly Shape[];
  warn(message: string): void;
}

/** Extension point for registering a shape type (creation, SVG decoding, and help metadata). */
export interface ShapeProvider {
  readonly type: string;
  readonly svgTag: string;
  readonly isContainer: boolean;
  readonly helpSyntax?: string | undefined;
  create(id: string, params: readonly string[]): Shape;
  fromSvg(context: ShapeReadContext): Shape;
  formatCreated?(shape: Shape, parent?: Group): string;
}
