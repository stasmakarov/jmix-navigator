import type { MapData, MapGradleModule } from './build-map-data.js';

export function formatGradleModuleBullet(mod: MapGradleModule): string {
  let line = `- **${mod.name}**`;
  if (mod.projectPath && mod.directory) {
    line += ` — \`${mod.projectPath}\` (${mod.directory})`;
  } else if (mod.projectPath) {
    line += ` — \`${mod.projectPath}\``;
  } else if (mod.directory) {
    line += ` — ${mod.directory}`;
  }
  return line;
}

function provenanceSuffix(
  provenance?: { file: string; line: number },
): string {
  if (provenance?.file && provenance.line > 0) {
    return ` (\`${provenance.file}:${provenance.line}\`)`;
  }
  return '';
}

export function formatMapMarkdown(data: MapData): string {
  const lines: string[] = ['# Jmix project map', ''];

  lines.push(`**Project:** ${data.projectName}  `);
  lines.push(
    `**Jmix:** ${data.jmix.detected ? 'yes' : 'no'}${
      data.jmix.version ? ` (${data.jmix.version})` : ''
    }  `,
  );

  if (data.javaVersion) {
    lines.push(
      `**Java:** ${data.javaVersion.value}${provenanceSuffix(data.javaVersion.provenance)}  `,
    );
  } else {
    lines.push('**Java:** unknown  ');
  }

  if (data.locales.length > 0) {
    const parts = data.locales.map(
      (l) => `${l.value}${provenanceSuffix(l.provenance)}`,
    );
    lines.push(`**Locales:** ${parts.join(', ')}  `);
  } else {
    lines.push('**Locales:** unknown  ');
  }

  if (data.entityViewPrefix) {
    lines.push(`**Entity/View prefix:** \`${data.entityViewPrefix}\`  `);
  }

  lines.push('');

  lines.push(`## Gradle modules (${data.gradleModules.length})`);
  lines.push('');
  if (data.gradleModules.length === 0) {
    lines.push('_None._');
  } else {
    for (const mod of data.gradleModules) {
      lines.push(formatGradleModuleBullet(mod));
    }
  }
  lines.push('');

  lines.push('## Counts');
  lines.push('');
  lines.push('| Kind | Count |');
  lines.push('| --- | ---: |');
  lines.push(`| Entities | ${data.counts.entities} |`);
  lines.push(`| Views | ${data.counts.views} |`);
  lines.push(`| Roles | ${data.counts.roles} |`);
  lines.push(`| Enums | ${data.counts.enums} |`);
  lines.push(`| Liquibase changesets | ${data.counts.liquibaseChangesets} |`);
  lines.push(`| Message entries | ${data.counts.messageEntries} |`);
  lines.push(`| Menu items | ${data.counts.menuItems} |`);
  lines.push('');

  lines.push('## Refresh');
  lines.push('');
  for (const cmd of data.refreshCommands) {
    lines.push(`- \`${cmd}\``);
  }
  lines.push('');

  return `${lines.join('\n')}`;
}