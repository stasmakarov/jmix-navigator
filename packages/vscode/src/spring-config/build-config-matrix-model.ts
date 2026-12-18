import {
  resolveEffectiveConfig,
  type ConfigDisplayValue,
  type EffectiveConfigProperty,
  type ProjectScanResult,
} from '@jmix-navigator/core';

export interface ConfigMatrixColumn {
  id: string;
  label: string;
  /** `base` | profile name | `effective` */
  kind: 'base' | 'profile' | 'effective';
  profiles: string[];
}

export interface ConfigMatrixCell {
  display: ConfigDisplayValue;
  isWinner?: boolean;
  /** True when this column's value differs from base column for the same key. */
  overridesBase?: boolean;
  /** True when only this profile column defines the key (unique to profile). */
  uniqueToColumn?: boolean;
  provenanceFile?: string;
  provenanceLine?: number;
}

export interface ConfigMatrixRow {
  key: string;
  cells: Record<string, ConfigMatrixCell>;
  /** Effective column winner chain length */
  overrideDepth: number;
}

export interface ConfigMatrixModel {
  mode: 'staticPreview';
  disclaimer: string;
  moduleId: string;
  moduleName: string;
  columns: ConfigMatrixColumn[];
  rows: ConfigMatrixRow[];
  keyPrefix: string;
  maskingPolicy: { mode: string; sensitiveProfiles: string[] };
  partial: boolean;
  unknownSources: string[];
}

export interface BuildConfigMatrixOptions {
  moduleId: string;
  profileColumns: string[];
  effectiveProfiles: string[];
  keyPrefix?: string;
  maskMode?: 'off' | 'sensitiveProfiles' | 'all';
  sensitiveProfiles?: string[];
  revealSecrets?: boolean;
}

function cellFromProperty(prop: EffectiveConfigProperty | undefined): ConfigMatrixCell | undefined {
  if (!prop) {
    return undefined;
  }
  return {
    display: prop.display,
    provenanceFile: prop.winner?.file,
    provenanceLine: prop.winner?.line,
  };
}

function displayText(cell: ConfigMatrixCell | undefined): string {
  if (!cell) {
    return '';
  }
  if (cell.display.state === 'visible' || cell.display.state === 'reference') {
    return cell.display.text ?? '';
  }
  if (cell.display.state === 'masked') {
    return '••••';
  }
  return '';
}

export async function buildConfigMatrixModel(
  scan: ProjectScanResult,
  options: BuildConfigMatrixOptions,
): Promise<ConfigMatrixModel> {
  const keyPrefix = options.keyPrefix ?? '';
  const maskSecrets = options.maskMode !== 'off' && !options.revealSecrets;

  const resolveOpts = {
    workspaceRoot: scan.workspaceRoot,
    moduleId: options.moduleId,
    keyPrefix: keyPrefix || undefined,
    maskSecrets,
    maskMode: options.maskMode,
    sensitiveProfiles: options.sensitiveProfiles,
  };

  const baseResult = await resolveEffectiveConfig(scan, {
    ...resolveOpts,
    profiles: [],
  });

  const columns: ConfigMatrixColumn[] = [
    {
      id: 'base',
      label: 'default (base)',
      kind: 'base',
      profiles: [],
    },
  ];

  for (const profile of options.profileColumns) {
    columns.push({
      id: `profile:${profile}`,
      label: profile,
      kind: 'profile',
      profiles: [profile],
    });
  }

  if (options.effectiveProfiles.length > 0) {
    columns.push({
      id: 'effective',
      label: `effective (${options.effectiveProfiles.join(',')})`,
      kind: 'effective',
      profiles: [...options.effectiveProfiles],
    });
  }

  const columnResults: { column: ConfigMatrixColumn; props: Map<string, EffectiveConfigProperty> }[] =
    [];

  for (const col of columns) {
    const profiles =
      col.kind === 'base'
        ? []
        : col.kind === 'effective'
          ? options.effectiveProfiles
          : col.profiles;
    const result = await resolveEffectiveConfig(scan, {
      ...resolveOpts,
      profiles: col.kind === 'base' ? [] : profiles,
      profile: profiles.length === 1 && col.kind === 'profile' ? profiles[0] : undefined,
    });
    const map = new Map(result.properties.map((p) => [p.key, p]));
    columnResults.push({ column: col, props: map });
    if (col.kind === 'effective') {
      baseResult.partial = baseResult.partial || result.partial;
    }
  }

  const keySet = new Set<string>();
  for (const { props } of columnResults) {
    for (const k of props.keys()) {
      keySet.add(k);
    }
  }
  const sortedKeys = [...keySet].sort((a, b) => a.localeCompare(b));

  const baseProps = columnResults.find((c) => c.column.id === 'base')?.props ?? new Map();

  const rows: ConfigMatrixRow[] = [];
  for (const key of sortedKeys) {
    const cells: Record<string, ConfigMatrixCell> = {};
    const baseCell = cellFromProperty(baseProps.get(key));
    if (baseCell) {
      cells.base = baseCell;
    }

    for (const { column, props } of columnResults) {
      if (column.id === 'base') {
        continue;
      }
      const prop = props.get(key);
      const cell = cellFromProperty(prop);
      if (!cell) {
        continue;
      }
      const baseText = displayText(baseCell);
      const colText = displayText(cell);
      cell.overridesBase = baseText !== '' && colText !== '' && baseText !== colText;
      cell.uniqueToColumn =
        (!baseCell || displayText(baseCell) === '') && colText !== '' && column.kind === 'profile';
      if (column.kind === 'effective' && prop?.winner) {
        cell.isWinner = true;
      }
      cells[column.id] = cell;
    }

    const effectiveProp = columnResults.find((c) => c.column.id === 'effective')?.props.get(key);
    rows.push({
      key,
      cells,
      overrideDepth: effectiveProp?.overrideChain.length ?? 0,
    });
  }

  const effectiveResult = await resolveEffectiveConfig(scan, {
    ...resolveOpts,
    profiles: options.effectiveProfiles.length > 0 ? options.effectiveProfiles : undefined,
  });

  return {
    mode: 'staticPreview',
    disclaimer:
      'Static preview only — not the runtime Spring Environment. Env vars, JVM flags, and unresolved imports are not applied.',
    moduleId: baseResult.moduleId,
    moduleName: baseResult.moduleName,
    columns,
    rows,
    keyPrefix,
    maskingPolicy: effectiveResult.maskingPolicy,
    partial: effectiveResult.partial,
    unknownSources: [...new Set(effectiveResult.unknownSources)],
  };
}