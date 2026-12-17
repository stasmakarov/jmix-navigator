import type { ProjectScanResult } from '@jmix-navigator/core';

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

  if (props?.jmixDependencies && props.jmixDependencies.length > 0) {
    lines.push('', '## Jmix add-ons / dependencies');
    for (const d of props.jmixDependencies) {
      lines.push(`- ${line(d.coordinate, d.provenance)}`);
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