import { createHash } from 'node:crypto';

import type { Provenance } from '../model/index.js';
import type { DiagnosticRuleId } from '../model/issues.js';

export function stableDiagnosticId(
  ruleId: DiagnosticRuleId,
  subject: string,
  provenance: Provenance,
  entityId?: string,
): string {
  const payload = [
    ruleId,
    subject,
    provenance.file ?? '',
    String(provenance.line ?? 0),
    entityId ?? '',
  ].join('\0');
  const hash = createHash('sha1').update(payload).digest('hex').slice(0, 16);
  return `diagnostic:${ruleId}:${hash}`;
}