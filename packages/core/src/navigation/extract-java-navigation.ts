import type { JavaCompilationUnitContext } from '../scanner/java/imports.js';
import { buildCompilationUnitContext } from '../scanner/java/imports.js';
import { parseJavaSource } from '../scanner/java/parse-java-file.js';
import { resolveJavaTypeName } from '../scanner/java/imports.js';
import { maskJavaSourceForNavigationScan } from './mask-java-source.js';
import type { UiNavigationEdge, UiNavigationEvidence } from './types.js';
import { extractBalancedCall, lineNumberAt, lineSnippet } from './snippet.js';
import type { ViewIndex } from './view-index.js';

const VIEW_NAVIGATORS_RE =
  /\bviewNavigators\s*\.\s*(view|listView|detailView)\s*\(/g;
const DIALOG_WINDOWS_RE =
  /\bdialogWindows\s*\.\s*(view|detail|lookup)\s*\(/g;
const DIALOGS_RE = /\bDialogs\s*\.\s*(\w+)\s*\(/g;
const UI_NAVIGATE_RE = /\bUI\s*\.\s*getCurrent\s*\(\s*\)\s*\.\s*navigate\s*\(/g;

const NON_VIEW_DIALOGS_METHODS = new Set([
  'createMessageDialog',
  'createOptionDialog',
  'createInputDialog',
  'createBackgroundTaskDialog',
]);

export interface JavaNavigationExtractOptions {
  source: string;
  file: string;
  fromViewId: string;
  index: ViewIndex;
}

function edgeId(parts: string[]): string {
  return parts.join('|');
}

function makeEvidence(
  file: string,
  source: string,
  index: number,
  snippetText?: string,
): UiNavigationEvidence {
  const line = lineNumberAt(source, index);
  return {
    file,
    line,
    snippet: snippetText ?? lineSnippet(source, line),
  };
}

function parseClassArg(expr: string, ctx: JavaCompilationUnitContext): string | undefined {
  const m = expr.match(/(?:^|[,(]\s*)([A-Za-z_][\w.]*)\s*\.class/);
  if (!m?.[1]) {
    return undefined;
  }
  return resolveJavaTypeName(m[1], ctx);
}

function parseViewIdArg(chain: string): string | undefined {
  const m = chain.match(/\.withViewId\s*\(\s*"([^"]+)"\s*\)/s);
  return m?.[1];
}

function parseViewClassArg(chain: string, ctx: JavaCompilationUnitContext): string | undefined {
  const m = chain.match(/\.withViewClass\s*\(\s*([A-Za-z_][\w.]*)\s*\.class\s*\)/s);
  if (!m?.[1]) {
    return undefined;
  }
  return resolveJavaTypeName(m[1], ctx);
}

function isDynamicTarget(expr: string): boolean {
  return /[+\-*/?:]|\w+\s*\(/.test(expr) && !/\w+\s*\.class\s*$/.test(expr.trim());
}

function resolveTarget(
  chain: string,
  navMethod: string,
  ctx: JavaCompilationUnitContext,
  index: ViewIndex,
  packageName: string,
): {
  toViewId?: string;
  targetClassFqn?: string;
  targetEntityFqn?: string;
  targetExpression?: string;
  confidence: 'explicit' | 'derived' | 'unknown';
} {
  const firstCall = chain.match(/\(([^)]*)\)/);
  const firstArg = firstCall?.[1]?.trim() ?? '';

  const viewIdFromChain = parseViewIdArg(chain);
  if (viewIdFromChain) {
    return { toViewId: viewIdFromChain, confidence: 'explicit' };
  }

  const viewClassFromChain = parseViewClassArg(chain, ctx);
  if (viewClassFromChain) {
    const view = index.resolveViewClass(viewClassFromChain);
    if (view) {
      return { toViewId: view.viewId, targetClassFqn: viewClassFromChain, confidence: 'explicit' };
    }
    return { targetClassFqn: viewClassFromChain, confidence: 'explicit' };
  }

  const classInFirst = parseClassArg(firstArg, ctx);
  if (classInFirst && navMethod === 'view') {
    const view = index.resolveViewClass(classInFirst, packageName);
    if (view) {
      return { toViewId: view.viewId, targetClassFqn: classInFirst, confidence: 'explicit' };
    }
    return { targetClassFqn: classInFirst, confidence: 'explicit' };
  }

  if (classInFirst && navMethod === 'lookup') {
    const lookup = index.lookupViewForEntity(classInFirst);
    if (lookup) {
      return { toViewId: lookup.viewId, targetEntityFqn: classInFirst, confidence: 'derived' };
    }
    const list = index.listViewForEntity(classInFirst);
    if (list) {
      return { toViewId: list.viewId, targetEntityFqn: classInFirst, confidence: 'derived' };
    }
    return { targetEntityFqn: classInFirst, confidence: 'derived' };
  }

  if (classInFirst && (navMethod === 'listView' || navMethod === 'detailView')) {
    const detail = index.detailViewForEntity(classInFirst);
    if (navMethod === 'detailView' && detail) {
      return { toViewId: detail.viewId, targetEntityFqn: classInFirst, confidence: 'derived' };
    }
    const list = index.listViewForEntity(classInFirst);
    if (navMethod === 'listView' && list) {
      return { toViewId: list.viewId, targetEntityFqn: classInFirst, confidence: 'derived' };
    }
    return { targetEntityFqn: classInFirst, confidence: 'derived' };
  }

  if (firstArg && isDynamicTarget(firstArg)) {
    return { targetExpression: firstArg, confidence: 'unknown' };
  }

  if (firstArg.includes(',') && !classInFirst) {
    const tail = firstArg
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && s !== 'this')
      .pop();
    if (tail && !tail.endsWith('.class')) {
      return { targetExpression: tail, confidence: 'unknown' };
    }
  }

  if (firstArg && !classInFirst) {
    const simpleView = index.resolveViewClass(firstArg, packageName);
    if (simpleView) {
      return { toViewId: simpleView.viewId, confidence: 'explicit' };
    }
    if (/^"[^"]+"$/.test(firstArg)) {
      const vid = firstArg.replace(/^"|"$/g, '');
      return { toViewId: vid, confidence: 'explicit' };
    }
  }

  return { confidence: 'unknown' };
}

function pushEdge(
  edges: UiNavigationEdge[],
  draft: Omit<UiNavigationEdge, 'id'>,
): void {
  const id = edgeId([
    draft.kind,
    draft.fromViewId,
    draft.toViewId ?? draft.targetClassFqn ?? draft.targetEntityFqn ?? draft.targetExpression ?? '',
    draft.evidence[0]?.file ?? '',
    String(draft.evidence[0]?.line ?? 0),
  ]);
  edges.push({ ...draft, id });
}

export function extractJavaNavigationEdges(opts: JavaNavigationExtractOptions): UiNavigationEdge[] {
  const { source, file, fromViewId, index } = opts;
  const parse = parseJavaSource(source, file);
  if (!parse.ok) {
    return [];
  }
  const ctx = buildCompilationUnitContext(parse.cst);
  const packageName = ctx.packageName;
  const edges: UiNavigationEdge[] = [];
  const masked = maskJavaSourceForNavigationScan(source);

  const scanRe = (
    re: RegExp,
    handler: (match: RegExpExecArray, chain: string) => void,
  ) => {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(masked)) !== null) {
      const chain = extractBalancedCall(source, m.index, m[0].length);
      handler(m, chain);
    }
  };

  scanRe(VIEW_NAVIGATORS_RE, (m, chain) => {
    const method = m[1]!;
    const target = resolveTarget(chain, method, ctx, index, packageName);
    pushEdge(edges, {
      kind: 'navigatesTo',
      fromViewId,
      ...target,
      sourceKind: 'java',
      evidence: [makeEvidence(file, source, m.index, chain.trim().slice(0, 240))],
    });
  });

  scanRe(DIALOG_WINDOWS_RE, (m, chain) => {
    const method = m[1]!;
    const resolverMethod =
      method === 'view' ? 'view' : method === 'lookup' ? 'lookup' : 'detailView';
    const target = resolveTarget(chain, resolverMethod, ctx, index, packageName);
    pushEdge(edges, {
      kind: 'opensDialog',
      fromViewId,
      ...target,
      sourceKind: 'java',
      evidence: [makeEvidence(file, source, m.index, chain.trim().slice(0, 240))],
    });
  });

  scanRe(DIALOGS_RE, (m, chain) => {
    const method = m[1]!;
    if (NON_VIEW_DIALOGS_METHODS.has(method)) {
      return;
    }
    pushEdge(edges, {
      kind: 'opensDialog',
      fromViewId,
      targetExpression: chain.replace(/\s+/g, ' ').trim().slice(0, 120),
      confidence: 'unknown',
      sourceKind: 'java',
      evidence: [makeEvidence(file, source, m.index, chain.trim().slice(0, 240))],
    });
  });

  scanRe(UI_NAVIGATE_RE, (m, chain) => {
    const routeLiteral = chain.match(/navigate\s*\(\s*"([^"]+)"/s)?.[1];
    const navClass = chain.match(/navigate\s*\(\s*([A-Za-z_][\w.]*)\s*\.class/s);
    const routeMatch = chain.match(/RouteParameter\s*\(\s*"[^"]+"\s*,\s*([^)]+)\)/);
    let target: ReturnType<typeof resolveTarget> = { confidence: 'unknown' };
    if (navClass?.[1]) {
      const fqn = resolveJavaTypeName(navClass[1], ctx);
      const view = index.resolveViewClass(fqn, packageName);
      if (view) {
        target = { toViewId: view.viewId, targetClassFqn: fqn, confidence: 'explicit' };
      } else {
        target = { targetClassFqn: fqn, confidence: 'explicit' };
      }
    } else if (routeLiteral) {
      const view = index.viewForRoute(routeLiteral);
      if (view) {
        target = { toViewId: view.viewId, confidence: 'explicit' };
      } else {
        target = { targetExpression: routeLiteral, confidence: 'unknown' };
      }
    } else if (routeMatch) {
      target = { targetExpression: routeMatch[1]?.trim(), confidence: 'unknown' };
    }
    pushEdge(edges, {
      kind: 'navigatesTo',
      fromViewId,
      ...target,
      sourceKind: 'java',
      evidence: [makeEvidence(file, source, m.index, chain.trim().slice(0, 240))],
    });
  });

  return edges;
}