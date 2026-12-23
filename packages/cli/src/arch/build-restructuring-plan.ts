import {
  ARCH_CONFIG_FILE_NAME,
  buildOwnershipIndex,
  type ArchitectureBpFinding,
  type ArchitectureDiagnosticsResult,
  type ArchConfig,
  type ModuleFinding,
  type ModuleMapResult,
  type OwnershipIndex,
  type ParsedArchConfig,
  type ProjectScanResult,
} from '@jmix-navigator/core';

export interface RestructuringEvidence {
  file: string;
  line: number;
}

export interface RestructuringStep {
  id: string;
  title: string;
  detail: string;
  evidence: RestructuringEvidence[];
}

export interface RestructuringPhase {
  phase: 1 | 2 | 3;
  title: string;
  steps: RestructuringStep[];
}

export interface RestructuringPlanData {
  phases: RestructuringPhase[];
  summary: {
    stepCount: number;
    architectureFindings: number;
    moduleMapFindings: number;
    ownershipAmbiguous: number;
    ownershipUnassigned: number;
    configDiagnostics: number;
  };
}

const PHASE_1_RULES = new Set(['BP-01', 'BP-08', 'BP-10']);
const PHASE_2_RULES = new Set(['BP-02', 'BP-03', 'BP-04', 'BP-06']);
const PHASE_3_RULES = new Set(['BP-05', 'BP-07', 'BP-09']);

function phaseForRule(ruleId: string): 1 | 2 | 3 {
  if (PHASE_1_RULES.has(ruleId)) {
    return 1;
  }
  if (PHASE_2_RULES.has(ruleId)) {
    return 2;
  }
  if (PHASE_3_RULES.has(ruleId)) {
    return 3;
  }
  return 2;
}

function evidenceFromBp(finding: ArchitectureBpFinding, index: number): RestructuringStep {
  return {
    id: `bp:${finding.ruleId}:${index}`,
    title: `${finding.ruleId}: ${finding.message}`,
    detail: finding.suggestedNextStep,
    evidence: [...finding.evidence].sort(
      (a, b) => a.file.localeCompare(b.file) || a.line - b.line,
    ),
  };
}

function moduleFindingCoveredByBp(
  finding: ModuleFinding,
  architecture: ArchitectureBpFinding[],
): boolean {
  const ruleId =
    finding.kind === 'core-imports-flowui'
      ? 'BP-02'
      : finding.kind === 'mismatched-bom-version' ||
          finding.kind === 'mismatched-jmix-plugin-version'
        ? 'BP-09'
        : undefined;
  if (!ruleId) {
    return false;
  }
  const keys = new Set(finding.evidence.map((e) => `${e.file}:${e.line}`));
  return architecture.some(
    (f) =>
      f.ruleId === ruleId &&
      (f.message === finding.message ||
        f.evidence.some((ev) => keys.has(`${ev.file}:${ev.line}`))),
  );
}

function evidenceFromModuleFinding(finding: ModuleFinding, index: number): RestructuringStep {
  return {
    id: `module:${finding.kind}:${index}`,
    title: finding.message,
    detail: `Address module map finding (${finding.kind}) before layering or packaging changes.`,
    evidence: [...finding.evidence]
      .map((e) => ({ file: e.file, line: e.line }))
      .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
  };
}

function ownershipSteps(ownership: OwnershipIndex): RestructuringStep[] {
  const steps: RestructuringStep[] = [];
  ownership.ambiguous
    .slice()
    .sort((a, b) => a.node.nodeId.localeCompare(b.node.nodeId))
    .forEach((amb, idx) => {
      const file = amb.node.path ?? '';
      steps.push({
        id: `ownership:ambiguous:${idx}`,
        title: amb.message,
        detail: `Resolve context overlap for ${amb.node.kind} ${amb.node.nodeId}.`,
        evidence: file ? [{ file, line: 1 }] : [],
      });
    });

  const unassignedSample = ownership.unassigned
    .slice()
    .sort((a, b) => a.nodeId.localeCompare(b.nodeId))
    .slice(0, 25);
  if (ownership.unassigned.length > 0) {
    steps.push({
      id: 'ownership:unassigned',
      title: `${ownership.unassigned.length} node(s) lack arch module/context assignment`,
      detail:
        'Map Gradle modules in jmix-navigator.yml and align package globs with contexts.',
      evidence: unassignedSample
        .map((n) => (n.path ? { file: n.path, line: 1 } : null))
        .filter((e): e is RestructuringEvidence => e !== null)
        .sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line),
    });
  }

  return steps;
}

function configDiagnosticSteps(archConfig: ParsedArchConfig): RestructuringStep[] {
  return archConfig.diagnostics
    .filter((d) => !d.message.includes('was not found in the workspace root'))
    .slice()
    .sort((a, b) => a.file.localeCompare(b.file) || (a.line ?? 0) - (b.line ?? 0))
    .map((d, idx) => ({
      id: `config:${d.code}:${idx}`,
      title: d.message,
      detail: 'Fix jmix-navigator.yml before applying ownership or boundary refactors.',
      evidence: [{ file: d.file, line: d.line ?? 1 }],
    }));
}

function emptyPhase(phase: 1 | 2 | 3, title: string): RestructuringPhase {
  return { phase, title, steps: [] };
}

export function buildRestructuringPlan(input: {
  scan: ProjectScanResult;
  moduleMap: ModuleMapResult;
  archConfig: ParsedArchConfig;
  architecture: ArchitectureDiagnosticsResult;
}): RestructuringPlanData {
  const phases: RestructuringPhase[] = [
    emptyPhase(1, 'Ownership & Config'),
    emptyPhase(2, 'Boundary & Cycle Fixes'),
    emptyPhase(3, 'Resource & Identity Cleanup'),
  ];

  const phaseSteps = (n: 1 | 2 | 3) => phases[n - 1]!.steps;

  for (const [idx, finding] of input.architecture.findings.entries()) {
    phaseSteps(phaseForRule(finding.ruleId)).push(evidenceFromBp(finding, idx));
  }

  const moduleFindings = [...input.moduleMap.findings]
    .filter((f) => !moduleFindingCoveredByBp(f, input.architecture.findings))
    .sort((a, b) => a.kind.localeCompare(b.kind) || a.message.localeCompare(b.message));
  for (const [idx, finding] of moduleFindings.entries()) {
    phaseSteps(2).push(evidenceFromModuleFinding(finding, idx));
  }

  phaseSteps(1).push(...configDiagnosticSteps(input.archConfig));

  let ownershipAmbiguous = 0;
  let ownershipUnassigned = 0;

  if (!input.archConfig.config) {
    phaseSteps(1).push({
      id: 'config:missing-yaml',
      title: `${ARCH_CONFIG_FILE_NAME} is missing — architecture rules are not fully enabled`,
      detail: 'Run `jmix-navigator arch init --write` after reviewing the draft.',
      evidence: [{ file: ARCH_CONFIG_FILE_NAME, line: 1 }],
    });
  } else {
    const ownership = buildOwnershipIndex(
      input.scan,
      input.moduleMap,
      input.archConfig.config as ArchConfig,
    );
    phaseSteps(1).push(...ownershipSteps(ownership));
    ownershipAmbiguous = ownership.ambiguous.length;
    ownershipUnassigned = ownership.unassigned.length;
  }

  for (const phase of phases) {
    phase.steps.sort((a, b) => a.id.localeCompare(b.id));
  }

  const stepCount = phases.reduce((sum, p) => sum + p.steps.length, 0);
  return {
    phases,
    summary: {
      stepCount,
      architectureFindings: input.architecture.findings.length,
      moduleMapFindings: input.moduleMap.findings.length,
      ownershipAmbiguous,
      ownershipUnassigned,
      configDiagnostics: input.archConfig.diagnostics.length,
    },
  };
}