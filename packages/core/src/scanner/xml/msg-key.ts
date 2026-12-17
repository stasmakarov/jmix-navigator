/** Raw `title` / attribute value starting with `msg://` → key path (no prefix). */
export function parseMsgKey(raw: string | undefined): string | undefined {
  if (!raw) {
    return undefined;
  }
  const t = raw.trim();
  if (!t.startsWith('msg://')) {
    return undefined;
  }
  const key = t.slice('msg://'.length);
  return key.length > 0 ? key : undefined;
}

export function isMsgReference(raw: string | undefined): boolean {
  return raw !== undefined && raw.trim().startsWith('msg://');
}