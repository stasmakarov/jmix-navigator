import type { Provenance, ProvenanceConfidence } from '@jmix-navigator/core';

export interface SummaryProvenance {
  file: string;
  line: number;
  endLine?: number;
  confidence: ProvenanceConfidence;
}

export interface SummaryModule {
  name: string;
  projectPath: string;
  directory: string;
}

export interface SummaryJmix {
  detected: boolean;
  version?: string;
  provenance: SummaryProvenance[];
}

export interface SummaryCounts {
  entities: number;
  views: number;
  roles: number;
  enums: number;
  liquibaseChangesets: number;
  messageEntries: number;
  menuItems: number;
}

export interface SummaryScanIssues {
  gaps: number;
  unresolved: number;
  conflicts: number;
}

export interface SummaryDiagnostics {
  violations: number;
  unknown: number;
}

export interface SummaryData {
  projectName: string;
  jmix: SummaryJmix;
  modules: SummaryModule[];
  counts: SummaryCounts;
  scanIssues: SummaryScanIssues;
  diagnostics: SummaryDiagnostics;
  scanDurationMs: number;
}

export function mapProvenance(provenance: Provenance): SummaryProvenance {
  return {
    file: provenance.file,
    line: provenance.line,
    endLine: provenance.endLine,
    confidence: provenance.confidence,
  };
}