import { createHash } from 'node:crypto';

import type { ProjectScanResult } from './project.js';

function sortedIds(items: { id: string }[]): string {
  return items
    .map((item) => item.id)
    .sort((a, b) => a.localeCompare(b))
    .join('\n');
}

/**
 * Deterministic fingerprint of a scan snapshot: stable node ids, selected fact counts,
 * and diagnostic ids. Same project state yields the same revision.
 */
export function computeModelRevision(scan: ProjectScanResult): string {
  const lines: string[] = [
    `schema:${scan.schemaVersion}`,
    `entities:${scan.entities.length}`,
    `attributes:${scan.attributes.length}`,
    `relations:${scan.relations.length}`,
    `enums:${scan.enums.length}`,
    `enumValues:${scan.enumValues.length}`,
    `views:${scan.views.length}`,
    `viewDataContainers:${scan.viewDataContainers.length}`,
    `roles:${scan.roles.length}`,
    `liquibaseChangesets:${scan.liquibaseChangesets.length}`,
    `messageEntries:${scan.messageEntries.length}`,
    `menuItems:${scan.menuItems.length}`,
    `gaps:${scan.gaps.length}`,
    `unresolved:${scan.unresolved.length}`,
    `conflicts:${scan.conflicts.length}`,
    `diagnostics:${scan.diagnostics.length}`,
    `entityIds:\n${sortedIds(scan.entities)}`,
    `viewIds:\n${sortedIds(scan.views)}`,
    `enumIds:\n${sortedIds(scan.enums)}`,
    `roleIds:\n${sortedIds(scan.roles)}`,
    `diagnosticIds:\n${scan.diagnostics
      .map((d) => d.id)
      .sort((a, b) => a.localeCompare(b))
      .join('\n')}`,
  ];

  return createHash('sha256').update(lines.join('\n'), 'utf8').digest('hex');
}