import type { AddOnFact, ProjectScanResult } from '@jmix-navigator/core';

import { formatProvenance } from './provenance-format.js';

function line(value: string, provenance?: { file: string; line: number }): string {
  if (provenance?.file && provenance.line > 0) {
    return `${value} (\`${provenance.file}:${provenance.line}\`)`;
  }
  return value;
}

export function formatProjectPropertiesMarkdown(result: ProjectScanResult): string {
  const props = result.projectProperties;
  const lines: string[] = ['# Jmix project properties', ''];

  if (!result.jmix.isJmixProject) {
    lines.push('_Not a Jmix project._');
    return lines.join('\n');
  }

  const name = props?.projectName.value ?? '(unknown)';
  lines.push(`**Project:** ${line(name, props?.projectName.provenance)}`);

  if (result.jmix.jmixVersion) {
    const jmixProv = result.jmix.provenance.find((p) => p.confidence === 'explicit') ??
      result.jmix.provenance[0];
    lines.push(`**Jmix version:** ${line(result.jmix.jmixVersion, jmixProv)}`);
  }

  if (props?.javaVersion) {
    lines.push(`**Java version:** ${line(props.javaVersion.value, props.javaVersion.provenance)}`);
  }

  if (props?.locales && props.locales.length > 0) {
    const localeParts = props.locales.map((l) =>
      l.provenance ? line(l.value, l.provenance) : l.value,
    );
    lines.push(`**Locales:** ${localeParts.join(', ')}`);
  }

  if (props?.entityViewPrefix) {
    lines.push(`**Entity/View prefix:** \`${props.entityViewPrefix}\` _(tree display only)_`);
  }

  if (props?.repositories && props.repositories.length > 0) {
    lines.push('', '## Repositories');
    for (const r of props.repositories) {
      const url = r.url ? ` — ${r.url}` : '';
      lines.push(`- ${line(r.label, r.provenance)}${url}`);
    }
  }

  const addOns = props?.addOns ?? [];
  if (addOns.length > 0) {
    lines.push('', '## Jmix add-ons / dependencies');
    for (const addOn of [...addOns].sort((a, b) =>
      a.displayName.localeCompare(b.displayName),
    )) {
      lines.push(...formatAddOnMarkdownLines(addOn));
    }
  }

  if (result.modules.length > 1) {
    lines.push('', '## Gradle modules');
    for (const mod of result.modules) {
      lines.push(`- \`${mod.projectPath}\` — ${mod.directory}`);
    }
  }

  if (result.jmix.provenance.length > 0) {
    lines.push('', '## Jmix detection');
    for (const p of result.jmix.provenance) {
      lines.push(`- ${formatProvenance(p)}`);
    }
  }

  return lines.join('\n');
}

function formatAddOnMarkdownLines(addOn: AddOnFact): string[] {
  const artifactLines = [...addOn.artifacts].sort((a, b) => {
    const v = a.variant.localeCompare(b.variant);
    return v !== 0 ? v : a.coordinate.localeCompare(b.coordinate);
  });
  if (artifactLines.length === 1) {
    const artifact = artifactLines[0]!;
    const variantSuffix =
      artifact.variant !== 'core' ? ` (${artifact.variant})` : '';
    return [
      `- **${addOn.displayName}**${variantSuffix}: ${line(artifact.coordinate, artifact.provenance)}`,
    ];
  }
  const out = [`- **${addOn.displayName}**`];
  for (const artifact of artifactLines) {
    const variantPrefix =
      artifact.variant !== 'core' ? `${artifact.variant}: ` : '';
    out.push(`  - ${variantPrefix}${line(artifact.coordinate, artifact.provenance)}`);
  }
  return out;
}