export function parsePositiveInt(
  value: string | undefined,
  flagName: string,
): { ok: true; value: number } | { ok: false; error: string } {
  if (value === undefined || value.startsWith('-')) {
    return { ok: false, error: `missing value for ${flagName}` };
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1 || !Number.isInteger(parsed)) {
    return { ok: false, error: `${flagName} requires a positive integer` };
  }
  return { ok: true, value: parsed };
}

export function parseNonNegativeInt(
  value: string | undefined,
  flagName: string,
): { ok: true; value: number } | { ok: false; error: string } {
  if (value === undefined || value.startsWith('-')) {
    return { ok: false, error: `missing value for ${flagName}` };
  }
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0 || !Number.isInteger(parsed)) {
    return { ok: false, error: `${flagName} requires a non-negative integer` };
  }
  return { ok: true, value: parsed };
}