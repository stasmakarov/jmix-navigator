import { SCHEMA_VERSION } from '@jmix-navigator/core';

import { buildEnvelope } from '../envelope.js';
import type { CliIo } from '../io.js';

export function emitScanFailure(
  command: string,
  workspaceRoot: string,
  io: CliIo,
  message: string,
  asJson: boolean,
): void {
  if (asJson) {
    const envelope = buildEnvelope({
      coreSchemaVersion: SCHEMA_VERSION,
      command,
      modelRevision: null,
      workspaceRoot,
      truncated: false,
      ok: false,
      error: { code: 'scan_failed', message },
      data: null,
    });
    io.stdout(`${JSON.stringify(envelope, null, 2)}\n`);
    return;
  }
  io.stderr(`Error: scan failed: ${message}\n`);
}