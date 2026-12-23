import type { ArchitectureBpFinding, ArchitectureDiagnosticsResult, BpEvidence, OwnershipIndex } from './types.js';
import type {
  ModuleConflict,
  ModuleFinding,
  ModuleMapResult,
} from '../modules/types.js';

/** Architecture BP diagnostics passed to the restructuring planner. */
export type ArchDiagnostics = ArchitectureDiagnosticsResult;

export interface RestructuringEvidence {
  file: string;
  line: number;
  detail?: string;
}

export interface RestructuringPlanItem {
  id: string;
  summary: string;
  suggestedAction: string;
  evidence: RestructuringEvidence[];
}

export interface RestructuringPlanPhase {
  id: 1 | 2 | 3;
  title: string;
  items: RestructuringPlanItem[];
}

export interface RestructuringPlan {
  schemaVersion: 1;
  phases: RestructuringPlanPhase[];
  invariants: string[];
  /** Identity and policy rules that must survive any refactor (read-only guidance). */
  preservedIdentities: string[];
}

const PHASE_TITLES: Record<1 | 2 | 3, string> = {
  1: 'Ownership & Config',
  2: 'Module Boundaries & Cycles',
  3: 'Resources, Identities & Policies',
};

const PRESERVED_IDENTITY_BULLETS = [
  'Keep Jmix entity names, view ids, role codes, and menu ids stable unless a deliberate rename migration is planned.',
  'Preserve database table/column mappings and Liquibase changelog logical paths (author/id) when moving modules.',
  'Do not replace an HTTP/deployment boundary with in-process entity access when splitting core and flowui.',
  'After structural moves, re-run architecture diagnostics and application tests before merging.',
];

function evidenceFromBp(finding: ArchitectureBpFinding): RestructuringEvidence[] {
  return finding.evidence.map((e: BpEvidence) => ({
    file: e.file,
    line: e.line,
  }));
}

function evidenceFromModuleFinding(finding: ModuleFinding): RestructuringEvidence[] {
  return finding.evidence.map((e) => ({
    file: e.file,
    line: e.line,
    detail: e.detail,
  }));
}

function evidenceFromConflict(conflict: ModuleConflict): RestructuringEvidence[] {
  const out: RestructuringEvidence[] = [];
  for (const cand of conflict.candidates) {
    for (const ev of cand.evidence) {
      out.push({ file: ev.file, line: ev.line, detail: ev.detail });
    }
  }
  out.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line);
  return out;
}

function bpPhaseForRule(ruleId: string): 1 | 2 | 3 {
  if (ruleId === 'BP-01' || ruleId === 'BP-08' || ruleId === 'BP-10') {
    return 1;
  }
  if (ruleId === 'BP-05' || ruleId === 'BP-07' || ruleId === 'BP-09') {
    return 3;
  }
  return 2;
}

function moduleFindingPhase(kind: ModuleFinding['kind']): 2 | 3 {
  return kind === 'core-imports-flowui' ? 2 : 3;
}

function evidenceSignature(evidence: RestructuringEvidence[]): string {
  return [...evidence]
    .map((e) => `${e.file}:${e.line}`)
    .sort()
    .join('|');
}

function bpFindingCoversModuleFinding(
  bp: ArchitectureBpFinding,
  moduleFinding: ModuleFinding,
): boolean {
  const moduleSig = evidenceSignature(evidenceFromModuleFinding(moduleFinding));
  const bpSig = evidenceSignature(evidenceFromBp(bp));

  if (moduleFinding.kind === 'core-imports-flowui' && bp.ruleId === 'BP-02') {
    return bpSig === moduleSig || bp.message === moduleFinding.message;
  }
  if (
    (moduleFinding.kind === 'mismatched-bom-version' ||
      moduleFinding.kind === 'mismatched-jmix-plugin-version') &&
    bp.ruleId === 'BP-09'
  ) {
    return bpSig === moduleSig && bp.message === moduleFinding.message;
  }
  return false;
}

function moduleFindingDuplicatedInBp(
  moduleFinding: ModuleFinding,
  bpFindings: ArchitectureBpFinding[],
): boolean {
  return bpFindings.some((bp) => bpFindingCoversModuleFinding(bp, moduleFinding));
}

function ownershipItems(index: OwnershipIndex): RestructuringPlanItem[] {
  const items: RestructuringPlanItem[] = [];

  for (const amb of index.ambiguous) {
    const ev: RestructuringEvidence[] = amb.node.path
      ? [{ file: amb.node.path, line: 1, detail: amb.message }]
      : [];
    items.push({
      id: `ownership-ambiguous:${amb.node.nodeId}`,
      summary: amb.message,
      suggestedAction:
        'Disambiguate context ownership in jmix-navigator.yml (single context per package/module).',
      evidence: ev,
    });
  }

  const unassignedSample = index.unassigned
    .filter((n) => n.path)
    .slice(0, 20)
    .sort((a, b) => (a.path ?? '').localeCompare(b.path ?? ''));
  if (unassignedSample.length > 0) {
    items.push({
      id: 'ownership-unassigned',
      summary: `${index.unassigned.length} scanned artifact(s) are not assigned to a business context.`,
      suggestedAction:
        'Extend contexts.packages/modules in jmix-navigator.yml or accept them as common/unassigned with documented reason.',
      evidence: unassignedSample.map((n) => ({
        file: n.path!,
        line: 1,
        detail: n.kind,
      })),
    });
  }

  items.sort((a, b) => a.id.localeCompare(b.id));
  return items;
}

export function buildRestructuringPlan(
  moduleMap: ModuleMapResult,
  archDiagnostics: ArchDiagnostics,
  ownershipIndex?: OwnershipIndex,
): RestructuringPlan {
  const phaseBuckets: RestructuringPlanItem[][] = [[], [], []];

  if (ownershipIndex) {
    phaseBuckets[0].push(...ownershipItems(ownershipIndex));
  }

  for (const finding of archDiagnostics.findings) {
    const evidence = evidenceFromBp(finding);
    const phaseIdx = bpPhaseForRule(finding.ruleId) - 1;
    phaseBuckets[phaseIdx].push({
      id: `bp:${finding.ruleId}:${evidenceSignature(evidence)}`,
      summary: finding.message,
      suggestedAction: finding.suggestedNextStep,
      evidence,
    });
  }

  for (const finding of moduleMap.findings) {
    if (moduleFindingDuplicatedInBp(finding, archDiagnostics.findings)) {
      continue;
    }
    const evidence = evidenceFromModuleFinding(finding);
    const phaseIdx = moduleFindingPhase(finding.kind) - 1;
    phaseBuckets[phaseIdx].push({
      id: `module:${finding.kind}:${evidenceSignature(evidence)}`,
      summary: finding.message,
      suggestedAction:
        finding.kind === 'core-imports-flowui'
          ? 'Move Flow UI dependencies and view classes into a flowui-layer module; keep core free of io.jmix.flowui imports.'
          : 'Align Jmix BOM and Gradle plugin versions across included builds in the composite.',
      evidence,
    });
  }

  for (const conflict of moduleMap.conflicts) {
    phaseBuckets[2].push({
      id: `conflict:${conflict.appModuleId}:${conflict.kind}:${conflict.symbol}`,
      summary: `Duplicate ${conflict.kind} "${conflict.symbol}" inside app closure (no runtime winner selected).`,
      suggestedAction:
        'Document intentional override/replace semantics or rename one symbol; navigator does not pick a winner.',
      evidence: evidenceFromConflict(conflict),
    });
  }

  const phases: RestructuringPlanPhase[] = ([1, 2, 3] as const).map((id) => {
    const items = phaseBuckets[id - 1];
    items.sort((a, b) => a.id.localeCompare(b.id) || a.summary.localeCompare(b.summary));
    return {
      id,
      title: PHASE_TITLES[id],
      items,
    };
  });

  const graphNotes: string[] = [];
  if (moduleMap.modules.length > 0) {
    graphNotes.push(
      `Gradle modules in scope: ${moduleMap.modules.map((m) => m.name).sort().join(', ')}.`,
    );
  }
  const edgeKinds = new Set(moduleMap.edges.map((e) => e.kind));
  if (edgeKinds.size > 0) {
    graphNotes.push(`Typed module edges present: ${[...edgeKinds].sort().join(', ')}.`);
  }

  return {
    schemaVersion: 1,
    phases,
    invariants: [
      'This plan is read-only guidance for Cursor; it does not apply WorkspaceEdits, Gradle changes, or package moves.',
      ...graphNotes,
    ],
    preservedIdentities: [...PRESERVED_IDENTITY_BULLETS],
  };
}

function formatEvidence(ev: RestructuringEvidence): string {
  const loc = `${ev.file}:${ev.line}`;
  return ev.detail ? `${loc} (${ev.detail})` : loc;
}

export function renderRestructuringPlanMarkdown(plan: RestructuringPlan): string {
  const lines: string[] = [];
  lines.push('# Jmix restructuring plan (read-only preview)', '');
  lines.push(
    '> Generated from module map, architecture diagnostics, and optional ownership index. No files were modified.',
    '',
  );

  lines.push('## Invariants', '');
  for (const bullet of plan.invariants) {
    lines.push(`- ${bullet}`);
  }
  lines.push('');

  lines.push('## Preserved identities', '');
  for (const bullet of plan.preservedIdentities) {
    lines.push(`- ${bullet}`);
  }
  lines.push('');

  for (const phase of plan.phases) {
    lines.push(`## Phase ${phase.id} — ${phase.title}`, '');
    if (phase.items.length === 0) {
      lines.push('_No findings in this phase._', '');
      continue;
    }
    for (const item of phase.items) {
      lines.push(`### ${item.summary}`, '');
      lines.push(`**Suggested action:** ${item.suggestedAction}`, '');
      if (item.evidence.length > 0) {
        lines.push('**Evidence:**');
        for (const ev of item.evidence) {
          lines.push(`- \`${formatEvidence(ev)}\``);
        }
      } else {
        lines.push('**Evidence:** _(none)_');
      }
      lines.push('');
    }
  }

  return lines.join('\n').trimEnd() + '\n';
}