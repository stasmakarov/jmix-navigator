import type { ArchitectureBpFinding, DiagnosticFinding, RoleMenuCheckFinding } from '@jmix-navigator/core';
import * as vscode from 'vscode';

import { editorLineFromOneBased } from '../commands/open-at-location-utils.js';
import { JMIX_DIAGNOSTIC_SOURCE } from './collect-jmix-diagnostics.js';
import { isWorkspaceContainedEvidencePath } from './workspace-evidence-path.js';

export function vscodeSeverityFromBp(severity: ArchitectureBpFinding['severity']): vscode.DiagnosticSeverity {
  switch (severity) {
    case 'error':
      return vscode.DiagnosticSeverity.Error;
    case 'warning':
      return vscode.DiagnosticSeverity.Warning;
    default:
      return vscode.DiagnosticSeverity.Information;
  }
}

export function vscodeSeverityFromConsistency(
  severity: DiagnosticFinding['severity'],
  status: DiagnosticFinding['status'],
): vscode.DiagnosticSeverity {
  if (status === 'unknown') {
    return vscode.DiagnosticSeverity.Information;
  }
  return severity === 'warning' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
}

export function vscodeSeverityFromRoleMenu(status: RoleMenuCheckFinding['status']): vscode.DiagnosticSeverity {
  return status === 'violation' ? vscode.DiagnosticSeverity.Warning : vscode.DiagnosticSeverity.Information;
}

export function rangeForOneBasedLine(line: number, column = 0): vscode.Range {
  const zeroLine = editorLineFromOneBased(line);
  const pos = new vscode.Position(zeroLine, column);
  return new vscode.Range(pos, pos);
}

export function uriForWorkspaceFile(
  workspaceRoot: string,
  folder: vscode.WorkspaceFolder,
  repoRelativeFile: string,
): vscode.Uri | undefined {
  if (!isWorkspaceContainedEvidencePath(workspaceRoot, repoRelativeFile)) {
    return undefined;
  }
  const segments = repoRelativeFile.replace(/\\/g, '/').split('/').filter(Boolean);
  if (segments.length === 0) {
    return vscode.Uri.joinPath(folder.uri, repoRelativeFile);
  }
  return vscode.Uri.joinPath(folder.uri, ...segments);
}

export function mapConsistencyFindingToDiagnostic(
  workspaceRoot: string,
  folder: vscode.WorkspaceFolder,
  finding: DiagnosticFinding,
): { uri: vscode.Uri; diagnostic: vscode.Diagnostic } | undefined {
  const file = finding.provenance.file;
  if (!file) {
    return undefined;
  }
  const uri = uriForWorkspaceFile(workspaceRoot, folder, file);
  if (!uri) {
    return undefined;
  }
  const line = finding.provenance.line ?? 1;
  const diagnostic = new vscode.Diagnostic(
    rangeForOneBasedLine(line),
    finding.message,
    vscodeSeverityFromConsistency(finding.severity, finding.status),
  );
  diagnostic.code = finding.ruleId;
  diagnostic.source = JMIX_DIAGNOSTIC_SOURCE;
  return { uri, diagnostic };
}

export function mapArchitectureFindingToDiagnostic(
  workspaceRoot: string,
  folder: vscode.WorkspaceFolder,
  finding: ArchitectureBpFinding,
): Array<{ uri: vscode.Uri; diagnostic: vscode.Diagnostic }> {
  const out: Array<{ uri: vscode.Uri; diagnostic: vscode.Diagnostic }> = [];
  const evidence = finding.evidence.length > 0 ? finding.evidence : [{ file: 'jmix-navigator.yml', line: 1 }];
  for (const ev of evidence) {
    const uri = uriForWorkspaceFile(workspaceRoot, folder, ev.file);
    if (!uri) {
      continue;
    }
    const diagnostic = new vscode.Diagnostic(
      rangeForOneBasedLine(ev.line),
      finding.message,
      vscodeSeverityFromBp(finding.severity),
    );
    diagnostic.code = finding.ruleId;
    diagnostic.source = JMIX_DIAGNOSTIC_SOURCE;
    if (finding.suggestedNextStep) {
      diagnostic.relatedInformation = [
        new vscode.DiagnosticRelatedInformation(
          new vscode.Location(folder.uri, rangeForOneBasedLine(1)),
          finding.suggestedNextStep,
        ),
      ];
    }
    out.push({ uri, diagnostic });
  }
  return out;
}

export function mapRoleMenuFindingToDiagnostic(
  workspaceRoot: string,
  folder: vscode.WorkspaceFolder,
  finding: RoleMenuCheckFinding,
): { uri: vscode.Uri; diagnostic: vscode.Diagnostic } | undefined {
  const uri = uriForWorkspaceFile(workspaceRoot, folder, finding.file);
  if (!uri) {
    return undefined;
  }
  const message =
    finding.detail && finding.detail !== finding.message
      ? `${finding.message} — ${finding.detail}`
      : finding.message;
  const diagnostic = new vscode.Diagnostic(
    rangeForOneBasedLine(finding.line),
    message,
    vscodeSeverityFromRoleMenu(finding.status),
  );
  diagnostic.code = finding.kind;
  diagnostic.source = JMIX_DIAGNOSTIC_SOURCE;
  return { uri, diagnostic };
}

/** Group mapped diagnostics by URI string for DiagnosticCollection.set(). */
export function groupDiagnosticsByUri(
  entries: Array<{ uri: vscode.Uri; diagnostic: vscode.Diagnostic }>,
): Map<string, vscode.Diagnostic[]> {
  const byUri = new Map<string, vscode.Diagnostic[]>();
  for (const { uri, diagnostic } of entries) {
    const key = uri.toString();
    const list = byUri.get(key) ?? [];
    list.push(diagnostic);
    byUri.set(key, list);
  }
  return byUri;
}