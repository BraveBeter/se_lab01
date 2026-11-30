export type FileCategory = 'kernel' | 'assembly' | 'plugin' | 'vscode' | 'excluded';

export interface FileMetrics {
  readonly path: string;
  readonly category: Exclude<FileCategory, 'excluded'>;
  readonly totalLines: number;
  readonly codeLines: number;
  readonly functionCount: number;
  readonly decisionPoints: number;
  readonly cyclomaticComplexity: number;
  readonly maxFunctionComplexity: number;
  readonly responsibility: string;
}

interface Token {
  readonly kind: 'ident' | 'number' | 'punct' | 'op';
  readonly value: string;
}

interface FunctionFrame {
  readonly braceDepth: number;
  readonly isArrowExpr: boolean;
  readonly parenDepthAtStart: number;
  readonly bracketDepthAtStart: number;
  complexity: number;
}

const REGEX_PREV_KEYWORDS = new Set([
  'return', 'throw', 'case', 'typeof', 'void', 'delete', 'in', 'instanceof', 'new', 'await', 'yield', 'else', 'do',
]);
const CONTROL_KEYWORDS = new Set(['if', 'for', 'while', 'switch', 'catch', 'with']);
const BRANCH_KEYWORDS = new Set(['if', 'for', 'while', 'case', 'catch']);
const BRANCH_OPS = new Set(['&&', '||', '??', '&&=', '||=', '??=']);

/** Classifies repository paths into CLI kernel, assembly, plugin, isolated VSCode, or excluded. */
export class FileClassifier {
  classify(filePath: string): FileCategory {
    const normalized = filePath.replace(/\\/g, '/');
    if (!normalized.endsWith('.ts') || normalized.endsWith('.d.ts')) {
      return 'excluded';
    }
    if (
      normalized.startsWith('vscode-extension/')
      || normalized.startsWith('vscode/')
      || normalized.startsWith('extensions/')
    ) {
      return 'vscode';
    }
    if (
      normalized.startsWith('plugins/')
      || normalized.startsWith('src/plugins/')
      || /^packages\/plugin-[^/]+\/src\//.test(normalized)
    ) {
      return 'plugin';
    }
    if (
      normalized === 'src/presentation/main.ts'
      || normalized.startsWith('src/assembly/')
      || normalized.startsWith('src/loader/')
    ) {
      return 'assembly';
    }
    if (
      normalized.startsWith('src/domain/')
      || normalized.startsWith('src/application/')
      || normalized.startsWith('src/infrastructure/')
      || normalized.startsWith('src/presentation/')
      || normalized.startsWith('src/extension/')
    ) {
      return 'kernel';
    }
    return 'excluded';
  }
}

/** Deterministic TypeScript lexical scanner & McCabe cyclomatic complexity analyzer. */
export class CyclomaticAnalyzer {
  analyze(filePath: string, source: string, category: Exclude<FileCategory, 'excluded'>): FileMetrics {
    const normalized = source.replace(/\r\n/g, '\n');
    const trimmedTrailing = normalized.endsWith('\n') ? normalized.slice(0, -1) : normalized;
    const totalLines = trimmedTrailing.length === 0 ? 0 : trimmedTrailing.split('\n').length;

    const stripped = this.stripCommentsAndLiterals(normalized);
    const codeLines = stripped
      .split('\n')
      .filter((line) => /\S/.test(line))
      .length;

    const tokens = this.tokenize(stripped);
    const counts = this.computeComplexity(tokens);
    const responsibility = this.extractResponsibility(filePath, normalized);

    return {
      path: filePath,
      category,
      totalLines,
      codeLines,
      functionCount: counts.functionCount,
      decisionPoints: counts.decisionPoints,
      cyclomaticComplexity: counts.cyclomaticComplexity,
      maxFunctionComplexity: counts.maxFunctionComplexity,
      responsibility,
    };
  }

  private stripCommentsAndLiterals(source: string): string {
    const out: string[] = [];
    let i = 0;
    let lastNonWs = '';
    let lastWord = '';
    const templateBraceStack: number[] = [];
    let braceDepth = 0;

    const pushPlaceholder = (text: string): void => {
      out.push(text);
    };

    while (i < source.length) {
      const ch = source[i]!;
      const next = source[i + 1];

      // Line comment
      if (ch === '/' && next === '/') {
        i += 2;
        while (i < source.length && source[i] !== '\n') {
          out.push(' ');
          i += 1;
        }
        continue;
      }

      // Block comment
      if (ch === '/' && next === '*') {
        i += 2;
        out.push('  ');
        while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) {
          out.push(source[i] === '\n' ? '\n' : ' ');
          i += 1;
        }
        if (i < source.length) {
          out.push('  ');
          i += 2;
        }
        continue;
      }

      // Single or double quoted string
      if (ch === '\'' || ch === '"') {
        const quote = ch;
        i += 1;
        out.push(quote);
        while (i < source.length && source[i] !== quote) {
          if (source[i] === '\\' && i + 1 < source.length) {
            out.push(source[i + 1] === '\n' ? '\n' : ' ');
            i += 2;
          } else {
            out.push(source[i] === '\n' ? '\n' : ' ');
            i += 1;
          }
        }
        if (i < source.length) {
          out.push(quote);
          i += 1;
        }
        lastNonWs = quote;
        lastWord = '';
        continue;
      }

      // Template literal start
      if (ch === '`') {
        i += 1;
        out.push('"');
        const seg = this.scanTemplateSegment(source, i, out);
        i = seg.nextIndex;
        if (seg.enteredExpr) {
          braceDepth += 1;
          templateBraceStack.push(braceDepth);
        } else {
          out.push('"');
        }
        lastNonWs = '"';
        lastWord = '';
        continue;
      }

      // Regex literal detection
      if (ch === '/' && this.canStartRegex(lastNonWs, lastWord)) {
        i += 1;
        out.push('0');
        let inClass = false;
        while (i < source.length) {
          const rch = source[i]!;
          if (rch === '\n') break;
          if (rch === '\\' && i + 1 < source.length) {
            out.push('  ');
            i += 2;
            continue;
          }
          if (rch === '[') inClass = true;
          else if (rch === ']') inClass = false;
          else if (rch === '/' && !inClass) {
            out.push(' ');
            i += 1;
            while (i < source.length && /[a-z]/i.test(source[i]!)) {
              out.push(' ');
              i += 1;
            }
            break;
          }
          out.push(' ');
          i += 1;
        }
        lastNonWs = '0';
        lastWord = '';
        continue;
      }

      if (ch === '{') {
        braceDepth += 1;
        pushPlaceholder('{');
        lastNonWs = '{';
        lastWord = '';
        i += 1;
        continue;
      }

      if (ch === '}') {
        if (templateBraceStack.length > 0 && templateBraceStack.at(-1) === braceDepth) {
          templateBraceStack.pop();
          braceDepth -= 1;
          pushPlaceholder(')');
          i += 1;
          const seg = this.scanTemplateSegment(source, i, out);
          i = seg.nextIndex;
          if (seg.enteredExpr) {
            braceDepth += 1;
            templateBraceStack.push(braceDepth);
          } else {
            out.push('"');
          }
          lastNonWs = '"';
          lastWord = '';
          continue;
        }
        braceDepth = Math.max(0, braceDepth - 1);
        pushPlaceholder('}');
        lastNonWs = '}';
        lastWord = '';
        i += 1;
        continue;
      }

      pushPlaceholder(ch);
      if (/[a-zA-Z0-9_$]/.test(ch)) {
        let end = i + 1;
        while (end < source.length && /[a-zA-Z0-9_$]/.test(source[end]!)) {
          out.push(source[end]!);
          end += 1;
        }
        lastWord = source.slice(i, end);
        lastNonWs = lastWord;
        i = end;
        continue;
      }
      if (!/\s/.test(ch)) {
        lastNonWs = ch;
        lastWord = '';
      }
      i += 1;
    }

    return out.join('');
  }

  private scanTemplateSegment(
    source: string,
    start: number,
    out: string[],
  ): { nextIndex: number; enteredExpr: boolean } {
    let i = start;
    while (i < source.length) {
      const ch = source[i]!;
      if (ch === '\\' && i + 1 < source.length) {
        out.push(source[i + 1] === '\n' ? '\n' : ' ');
        i += 2;
        continue;
      }
      if (ch === '$' && source[i + 1] === '{') {
        out.push(' + (');
        return { nextIndex: i + 2, enteredExpr: true };
      }
      if (ch === '`') {
        out.push(' ');
        return { nextIndex: i + 1, enteredExpr: false };
      }
      out.push(ch === '\n' ? '\n' : ' ');
      i += 1;
    }
    return { nextIndex: i, enteredExpr: false };
  }

  private canStartRegex(lastNonWs: string, lastWord: string): boolean {
    if (lastNonWs === '') return true;
    if (REGEX_PREV_KEYWORDS.has(lastWord)) return true;
    return '=([,;:?!&|+-*/%~^<>{}'.includes(lastNonWs);
  }

  private tokenize(code: string): Token[] {
    const tokens: Token[] = [];
    let i = 0;
    const multiOps = ['&&=', '||=', '??=', '=>', '&&', '||', '??', '?.', '===', '!==', '==', '!=', '<=', '>='];

    while (i < code.length) {
      const ch = code[i]!;
      if (/\s/.test(ch)) {
        i += 1;
        continue;
      }
      const opMatch = multiOps.find((op) => code.startsWith(op, i));
      if (opMatch !== undefined) {
        tokens.push({ kind: 'op', value: opMatch });
        i += opMatch.length;
        continue;
      }
      if (/[a-zA-Z_$]/.test(ch)) {
        let end = i + 1;
        while (end < code.length && /[a-zA-Z0-9_$]/.test(code[end]!)) end += 1;
        tokens.push({ kind: 'ident', value: code.slice(i, end) });
        i = end;
        continue;
      }
      if (/[0-9]/.test(ch)) {
        let end = i + 1;
        while (end < code.length && /[0-9a-fA-FxXoObBn._eE+-]/.test(code[end]!)) {
          if ((code[end] === '+' || code[end] === '-') && code[end - 1] !== 'e' && code[end - 1] !== 'E') break;
          end += 1;
        }
        tokens.push({ kind: 'number', value: code.slice(i, end) });
        i = end;
        continue;
      }
      if ('(){}[];:,.?'.includes(ch)) {
        tokens.push({ kind: 'punct', value: ch });
      } else {
        tokens.push({ kind: 'op', value: ch });
      }
      i += 1;
    }
    return tokens;
  }

  private computeComplexity(tokens: readonly Token[]): {
    functionCount: number;
    decisionPoints: number;
    cyclomaticComplexity: number;
    maxFunctionComplexity: number;
  } {
    let braceDepth = 0;
    let parenDepth = 0;
    let bracketDepth = 0;
    let classBraceDepth: number | null = null;
    let typeBlockBraceDepth: number | null = null;
    let functionCount = 0;
    let decisionPoints = 0;
    let topLevelDecisions = 0;
    let hasTopLevelExecutable = false;
    const completedComplexities: number[] = [];
    const activeFrames: FunctionFrame[] = [];

    const closeArrowExprFrames = (currentToken: Token): void => {
      while (activeFrames.length > 0) {
        const top = activeFrames.at(-1)!;
        if (!top.isArrowExpr) break;
        const closedByDelimiter =
          (currentToken.value === ';' || currentToken.value === ',')
          && parenDepth <= top.parenDepthAtStart
          && bracketDepth <= top.bracketDepthAtStart
          && braceDepth <= top.braceDepth;
        const closedByClosingBracket =
          (currentToken.value === ')' && parenDepth < top.parenDepthAtStart)
          || (currentToken.value === ']' && bracketDepth < top.bracketDepthAtStart)
          || (currentToken.value === '}' && braceDepth < top.braceDepth);
        if (!closedByDelimiter && !closedByClosingBracket) break;
        completedComplexities.push(top.complexity);
        activeFrames.pop();
      }
    };

    const recordDecision = (): void => {
      decisionPoints += 1;
      const current = activeFrames.at(-1);
      if (current !== undefined) current.complexity += 1;
      else topLevelDecisions += 1;
    };

    let i = 0;
    while (i < tokens.length) {
      const token = tokens[i]!;
      const prev = i > 0 ? tokens[i - 1] : undefined;
      const next = i + 1 < tokens.length ? tokens[i + 1] : undefined;

      // Skip interface / type alias bodies so type-level syntax never inflates complexity
      if (typeBlockBraceDepth !== null) {
        if (token.value === '{') braceDepth += 1;
        else if (token.value === '}') {
          braceDepth -= 1;
          if (braceDepth < typeBlockBraceDepth) typeBlockBraceDepth = null;
        }
        i += 1;
        continue;
      }

      if (
        activeFrames.length === 0
        && classBraceDepth === null
        && braceDepth === 0
        && prev?.value !== '.'
      ) {
        if (token.value === 'import') {
          while (i < tokens.length && tokens[i]!.value !== ';') i += 1;
          i += 1;
          continue;
        }
        if (token.value === 'export' && (next?.value === '{' || next?.value === '*' || (next?.value === 'type' && tokens[i + 2]?.value === '{'))) {
          while (i < tokens.length && tokens[i]!.value !== ';') i += 1;
          i += 1;
          continue;
        }
      }

      if (
        (token.value === 'interface' || token.value === 'type')
        && activeFrames.length === 0
        && prev?.value !== '.'
      ) {
        // Scan ahead on type alias / interface header until '{' or ';'
        let j = i + 1;
        while (j < tokens.length && tokens[j]!.value !== '{' && tokens[j]!.value !== ';') {
          j += 1;
        }
        if (j < tokens.length && tokens[j]!.value === '{') {
          braceDepth += 1;
          typeBlockBraceDepth = braceDepth;
          i = j + 1;
          continue;
        }
        i = j + 1;
        continue;
      }

      if (token.value === 'class' && prev?.value !== '.') {
        let j = i + 1;
        while (j < tokens.length && tokens[j]!.value !== '{') j += 1;
        if (j < tokens.length) {
          braceDepth += 1;
          classBraceDepth = braceDepth;
          i = j + 1;
          continue;
        }
      }

      // Detect `function` declaration / expression
      if (token.value === 'function' && prev?.value !== '.') {
        let j = i + 1;
        if (tokens[j]?.value === '*') j += 1;
        if (tokens[j]?.kind === 'ident') j += 1;
        if (tokens[j]?.value === '(') {
          const closeParen = this.findMatchingParen(tokens, j);
          const bodyBrace = this.findBodyBraceAfterParen(tokens, closeParen);
          if (bodyBrace !== -1) {
            functionCount += 1;
            braceDepth += 1;
            activeFrames.push({
              braceDepth,
              isArrowExpr: false,
              parenDepthAtStart: parenDepth,
              bracketDepthAtStart: bracketDepth,
              complexity: 1,
            });
            i = bodyBrace + 1;
            continue;
          }
        }
      }

      // Detect class method / constructor / getter / setter inside class body
      if (
        classBraceDepth !== null
        && braceDepth === classBraceDepth
        && activeFrames.length === 0
        && this.isClassMemberStart(tokens, i)
      ) {
        const openParen = this.findMethodOpenParen(tokens, i);
        if (openParen !== -1) {
          const closeParen = this.findMatchingParen(tokens, openParen);
          const bodyBrace = this.findBodyBraceAfterParen(tokens, closeParen);
          if (bodyBrace !== -1) {
            functionCount += 1;
            braceDepth += 1;
            activeFrames.push({
              braceDepth,
              isArrowExpr: false,
              parenDepthAtStart: parenDepth,
              bracketDepthAtStart: bracketDepth,
              complexity: 1,
            });
            i = bodyBrace + 1;
            continue;
          }
        }
      }

      // Detect arrow function `=>`
      if (token.value === '=>') {
        functionCount += 1;
        if (next?.value === '{') {
          braceDepth += 1;
          activeFrames.push({
            braceDepth,
            isArrowExpr: false,
            parenDepthAtStart: parenDepth,
            bracketDepthAtStart: bracketDepth,
            complexity: 1,
          });
          i += 2;
          continue;
        }
        activeFrames.push({
          braceDepth,
          isArrowExpr: true,
          parenDepthAtStart: parenDepth,
          bracketDepthAtStart: bracketDepth,
          complexity: 1,
        });
        i += 1;
        continue;
      }

      if (token.value === '(') parenDepth += 1;
      else if (token.value === ')') {
        parenDepth = Math.max(0, parenDepth - 1);
        closeArrowExprFrames(token);
      } else if (token.value === '[') bracketDepth += 1;
      else if (token.value === ']') {
        bracketDepth = Math.max(0, bracketDepth - 1);
        closeArrowExprFrames(token);
      } else if (token.value === '{') {
        braceDepth += 1;
      } else if (token.value === '}') {
        braceDepth = Math.max(0, braceDepth - 1);
        if (classBraceDepth !== null && braceDepth < classBraceDepth) {
          classBraceDepth = null;
        }
        while (activeFrames.length > 0 && braceDepth < activeFrames.at(-1)!.braceDepth) {
          const frame = activeFrames.pop()!;
          completedComplexities.push(frame.complexity);
        }
        closeArrowExprFrames(token);
      } else if (token.value === ';' || token.value === ',') {
        closeArrowExprFrames(token);
      }

      // Count McCabe decision points
      if (token.kind === 'ident' && BRANCH_KEYWORDS.has(token.value)) {
        if (!(token.value === 'catch' && prev?.value === '.')) {
          recordDecision();
        }
      } else if (BRANCH_OPS.has(token.value)) {
        recordDecision();
      } else if (token.value === '?' && next !== undefined && !':,);='.includes(next.value)) {
        recordDecision();
      }

      if (
        activeFrames.length === 0
        && classBraceDepth === null
        && braceDepth === 0
        && token.kind === 'ident'
        && token.value !== 'import'
        && token.value !== 'export'
        && token.value !== 'type'
        && token.value !== 'interface'
      ) {
        hasTopLevelExecutable = true;
      }

      i += 1;
    }

    while (activeFrames.length > 0) {
      completedComplexities.push(activeFrames.pop()!.complexity);
    }

    const sumFunctions = completedComplexities.reduce((acc, val) => acc + val, 0);
    const maxFunctionComplexity = completedComplexities.length > 0 ? Math.max(...completedComplexities) : 0;
    const topLevelBase = functionCount === 0 && (hasTopLevelExecutable || topLevelDecisions > 0) ? 1 : 0;
    const cyclomaticComplexity = sumFunctions + topLevelBase + topLevelDecisions;

    return { functionCount, decisionPoints, cyclomaticComplexity, maxFunctionComplexity };
  }

  private isClassMemberStart(tokens: readonly Token[], index: number): boolean {
    const token = tokens[index]!;
    if (token.kind !== 'ident') return false;
    if (CONTROL_KEYWORDS.has(token.value)) return false;
    if (token.value === 'return' || token.value === 'throw' || token.value === 'new') return false;
    const prev = index > 0 ? tokens[index - 1] : undefined;
    if (prev !== undefined && !['{', '}', ';', 'public', 'private', 'protected', 'readonly', 'static', 'override', 'abstract', 'async', 'get', 'set'].includes(prev.value)) {
      return false;
    }
    return true;
  }

  private findMethodOpenParen(tokens: readonly Token[], index: number): number {
    let j = index;
    while (j < tokens.length && j <= index + 5) {
      const t = tokens[j]!;
      if (t.value === '(') return j;
      if (t.value === '=' || t.value === ';' || t.value === '{' || t.value === ':') return -1;
      j += 1;
    }
    return -1;
  }

  private findMatchingParen(tokens: readonly Token[], openIndex: number): number {
    let depth = 0;
    for (let i = openIndex; i < tokens.length; i += 1) {
      if (tokens[i]!.value === '(') depth += 1;
      else if (tokens[i]!.value === ')') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  private findBodyBraceAfterParen(tokens: readonly Token[], closeParen: number): number {
    if (closeParen === -1) return -1;
    let angleOrParen = 0;
    for (let i = closeParen + 1; i < tokens.length; i += 1) {
      const value = tokens[i]!.value;
      if (value === '(' || value === '<') angleOrParen += 1;
      else if ((value === ')' || value === '>') && angleOrParen > 0) angleOrParen -= 1;
      else if (value === '{' && angleOrParen === 0) {
        // Disambiguate object return type `{ a: number }` vs body `{` by checking if a `=>` or `;` follows?
        // In TypeScript methods/functions, return type annotation starts after `:`. Only if prev wasn't `:` (or after closing `}` of return type)
        if (tokens[i - 1]?.value === ':') {
          const closeType = this.findMatchingBrace(tokens, i);
          if (closeType !== -1 && tokens[closeType + 1]?.value === '{') {
            return closeType + 1;
          }
          if (closeType !== -1 && tokens[closeType + 1]?.value === ';') return -1;
        }
        return i;
      } else if (value === ';' || value === '=>') {
        return -1;
      }
    }
    return -1;
  }

  private findMatchingBrace(tokens: readonly Token[], openIndex: number): number {
    let depth = 0;
    for (let i = openIndex; i < tokens.length; i += 1) {
      if (tokens[i]!.value === '{') depth += 1;
      else if (tokens[i]!.value === '}') {
        depth -= 1;
        if (depth === 0) return i;
      }
    }
    return -1;
  }

  private extractResponsibility(filePath: string, source: string): string {
    const jsdocMatch = source.match(/\/\*\*([\s\S]*?)\*\//);
    if (jsdocMatch?.[1]) {
      const cleaned = jsdocMatch[1]
        .split('\n')
        .map((line) => line.replace(/^\s*\*\s?/, '').trim())
        .filter((line) => line.length > 0 && !line.startsWith('@'))
        .join(' ')
        .trim();
      if (cleaned.length > 0) {
        return cleaned.length > 110 ? `${cleaned.slice(0, 107)}...` : cleaned;
      }
    }
    const exports = [...source.matchAll(/export\s+(?:abstract\s+)?(?:class|interface|type|function)\s+([A-Za-z0-9_]+)/g)]
      .map((m) => m[1]!)
      .slice(0, 4);
    if (exports.length > 0) {
      return `Exports ${exports.join(', ')}`;
    }
    if (filePath === 'src/presentation/main.ts') return 'CLI process entry point wiring AppRuntime';
    return `Module ${filePath.split('/').pop() ?? filePath}`;
  }
}
