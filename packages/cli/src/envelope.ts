import { CLI_ENVELOPE_SCHEMA_VERSION } from './constants.js';

export interface CliEnvelopeError {
  code: string;
  message: string;
}

export interface CliEnvelope<TData> {
  schemaVersion: typeof CLI_ENVELOPE_SCHEMA_VERSION;
  coreSchemaVersion: string;
  command: string;
  modelRevision: string | null;
  snapshotSource: 'disk';
  workspaceRoot: string | null;
  truncated: boolean;
  ok: boolean;
  error: CliEnvelopeError | null;
  data: TData | null;
}

export function buildEnvelope<TData>(fields: {
  coreSchemaVersion: string;
  command: string;
  modelRevision: string | null;
  workspaceRoot: string | null;
  truncated: boolean;
  ok: boolean;
  error: CliEnvelopeError | null;
  data: TData | null;
}): CliEnvelope<TData> {
  return {
    schemaVersion: CLI_ENVELOPE_SCHEMA_VERSION,
    coreSchemaVersion: fields.coreSchemaVersion,
    command: fields.command,
    modelRevision: fields.modelRevision,
    snapshotSource: 'disk',
    workspaceRoot: fields.workspaceRoot,
    truncated: fields.truncated,
    ok: fields.ok,
    error: fields.error,
    data: fields.data,
  };
}