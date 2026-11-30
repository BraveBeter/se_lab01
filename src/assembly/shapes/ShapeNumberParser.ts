/** Shared numeric and parameter-count parser for built-in ShapeProvider implementations. */
export class ShapeNumberParser {
  requireParamCount(type: string, params: readonly string[], min: number, max: number): void {
    if (params.length < min || params.length > max) {
      throw new Error(`invalid parameters for ${type}`);
    }
  }

  attribute(attributes: Readonly<Record<string, string>>, name: string): number {
    return this.number(attributes[name] ?? '0', name);
  }

  number(value: string | undefined, name: string): number {
    if (
      value === undefined
      || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value)
      || !Number.isFinite(Number(value))
    ) {
      throw new Error(`invalid number for ${name}: ${String(value)}`);
    }
    return Number(value);
  }
}
