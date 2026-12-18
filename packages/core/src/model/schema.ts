/** JSON / scan DTO schema version (see docs/DESIGN.md). */
export const SCHEMA_VERSION = '0.3.0' as const;

export type SchemaVersion = typeof SCHEMA_VERSION;