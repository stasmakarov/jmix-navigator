import { parse } from 'java-parser';
import type { CstNode } from 'java-parser';

import type { ScanGap } from '../../model/index.js';

export interface ParseJavaSuccess {
  ok: true;
  cst: CstNode;
}

export interface ParseJavaFailure {
  ok: false;
  gaps: ScanGap[];
}

export type ParseJavaResult = ParseJavaSuccess | ParseJavaFailure;

export function parseJavaSource(source: string, repoRelativePath: string): ParseJavaResult {
  try {
    const cst = parse(source) as CstNode;
    return { ok: true, cst };
  } catch (error) {
    const message =
      error instanceof Error ? error.message.split('\n')[0] : 'Java parse failed';
    return {
      ok: false,
      gaps: [
        {
          kind: 'parse-error',
          message,
          path: repoRelativePath,
        },
      ],
    };
  }
}