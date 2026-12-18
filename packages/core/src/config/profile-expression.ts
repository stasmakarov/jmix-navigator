export type ProfileExpressionState = 'true' | 'false' | 'unknown';

/** Evaluate a Spring profile expression against active profile names. */
export function evaluateProfileExpression(
  expression: string,
  activeProfiles: ReadonlySet<string>,
): ProfileExpressionState {
  const trimmed = expression.trim();
  if (!trimmed) {
    return 'unknown';
  }
  try {
    // Comma-separated list (e.g. `on-profile: dev,qa`): active when any element matches.
    const parts = splitTopLevelCommas(trimmed);
    if (parts.length > 1) {
      let sawUnknown = false;
      for (const part of parts) {
        const r = evalProfileExpr(part, activeProfiles);
        if (r === true) {
          return 'true';
        }
        if (r === null) {
          sawUnknown = true;
        }
      }
      return sawUnknown ? 'unknown' : 'false';
    }
    const single = evalProfileExpr(trimmed, activeProfiles);
    if (single === null) {
      return 'unknown';
    }
    return single ? 'true' : 'false';
  } catch {
    return 'unknown';
  }
}

function evalProfileExpr(expr: string, active: ReadonlySet<string>): boolean | null {
  const tokens = tokenizeProfileExpr(expr);
  let pos = 0;

  const parseOr = (): boolean | null => {
    let left = parseAnd();
    while (left !== null && pos < tokens.length && tokens[pos] === '|') {
      pos++;
      const right = parseAnd();
      if (right === null) {
        return null;
      }
      left = left || right;
    }
    return left;
  };

  const parseAnd = (): boolean | null => {
    let left = parseUnary();
    while (left !== null && pos < tokens.length && tokens[pos] === '&') {
      pos++;
      const right = parseUnary();
      if (right === null) {
        return null;
      }
      left = left && right;
    }
    return left;
  };

  const parseUnary = (): boolean | null => {
    if (pos < tokens.length && tokens[pos] === '!') {
      pos++;
      const inner = parseUnary();
      return inner === null ? null : !inner;
    }
    return parsePrimary();
  };

  const parsePrimary = (): boolean | null => {
    if (pos >= tokens.length) {
      return null;
    }
    const tok = tokens[pos]!;
    if (tok === '(') {
      pos++;
      const inner = parseOr();
      if (inner === null || pos >= tokens.length || tokens[pos] !== ')') {
        return null;
      }
      pos++;
      return inner;
    }
    if (tok === ')' || tok === '&' || tok === '|') {
      return null;
    }
    pos++;
    return active.has(tok);
  };

  const result = parseOr();
  if (result === null || pos !== tokens.length) {
    return null;
  }
  return result;
}

function tokenizeProfileExpr(expr: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < expr.length) {
    const ch = expr[i]!;
    if (ch === ' ' || ch === '\t') {
      i++;
      continue;
    }
    if (ch === '(' || ch === ')' || ch === '&' || ch === '|' || ch === '!') {
      tokens.push(ch);
      i++;
      continue;
    }
    const start = i;
    while (i < expr.length) {
      const c = expr[i]!;
      if (c === ' ' || c === '\t' || c === '(' || c === ')' || c === '&' || c === '|' || c === '!') {
        break;
      }
      i++;
    }
    tokens.push(expr.slice(start, i));
  }
  return tokens;
}

export function beanMatchesProfiles(
  expressions: string[],
  activeProfiles: ReadonlySet<string>,
): 'active' | 'inactive' | 'unknown' | 'partial' {
  if (expressions.length === 0) {
    return 'active';
  }
  let anyUnknown = false;
  for (const expr of expressions) {
    const state = evaluateProfileExpression(expr, activeProfiles);
    if (state === 'unknown') {
      anyUnknown = true;
      continue;
    }
    if (state === 'false') {
      return anyUnknown ? 'partial' : 'inactive';
    }
  }
  return anyUnknown ? 'partial' : 'active';
}
function splitTopLevelCommas(expr: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === '(') {
      depth++;
    } else if (ch === ')') {
      depth--;
    } else if (ch === ',' && depth === 0) {
      parts.push(expr.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(expr.slice(start).trim());
  return parts.filter(Boolean);
}
