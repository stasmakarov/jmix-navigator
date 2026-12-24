import { searchBusinessTerms, type ProjectScanResult, type ThingFinderHit } from '@jmix-navigator/core';
import * as vscode from 'vscode';

import { openAtLocation } from '../commands/open-at-location.js';

function kindLabel(hit: ThingFinderHit): string {
  const parts: string[] = [hit.kind];
  if (hit.matchedIn.length) {
    parts.push(hit.matchedIn.join(','));
  }
  if (hit.module) {
    parts.push(hit.module);
  }
  return parts.join(' · ');
}

function sourceDescription(hit: ThingFinderHit): string {
  if (hit.kind === 'message') {
    return hit.file ? `messages: ${hit.file}` : 'messages';
  }
  if (hit.kind === 'entity' || hit.kind === 'attribute' || hit.kind === 'table') {
    return `entity: ${hit.label}`;
  }
  if (hit.kind === 'view') {
    return `view: ${hit.label}`;
  }
  if (hit.kind === 'role') {
    return `role: ${hit.label}`;
  }
  if (hit.kind === 'menu') {
    return `menu: ${hit.label}`;
  }
  return hit.kind;
}

export async function runSearchBusinessTermsCommand(
  scan: ProjectScanResult | undefined,
  queryArg?: unknown,
): Promise<void> {
  if (!scan) {
    void vscode.window.showWarningMessage('Jmix Navigator: scan not ready.');
    return;
  }
  let query = typeof queryArg === 'string' ? queryArg.trim() : '';
  if (!query) {
    const input = await vscode.window.showInputBox({
      placeHolder: 'Business term (messages, entity, view, role, menu…)',
      prompt: 'ThingFinder — searchBusinessTerms',
    });
    query = input?.trim() ?? '';
  }
  if (!query) {
    return;
  }
  const result = searchBusinessTerms(scan, query, { limit: 80 });
  if (result.hits.length === 0) {
    void vscode.window.showInformationMessage(`No matches for "${query}".`);
    return;
  }
  const picked = await vscode.window.showQuickPick(
    result.hits.map((hit) => ({
      label: hit.label,
      description: kindLabel(hit),
      detail: `${sourceDescription(hit)} — matched: ${hit.matchedText}`,
      hit,
    })),
    {
      placeHolder: `${result.totalHits} hit(s)${result.truncated ? ' (truncated)' : ''}`,
      matchOnDescription: true,
      matchOnDetail: true,
    },
  );
  if (!picked?.hit.file) {
    if (picked?.hit) {
      void vscode.window.showInformationMessage('No file location for this hit.');
    }
    return;
  }
  await openAtLocation({ file: picked.hit.file, line: picked.hit.line ?? 1 });
}