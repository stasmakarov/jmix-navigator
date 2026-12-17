export function flattenXmlAttributes(
  attributes: Record<string, { value: string }>,
): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const [key, val] of Object.entries(attributes)) {
    const attrLocal = key.includes(':') ? key.split(':').pop()! : key;
    attrs[attrLocal] = val.value;
  }
  return attrs;
}

export function localNameFromQName(qname: string): string {
  const idx = qname.indexOf(':');
  return idx >= 0 ? qname.slice(idx + 1) : qname;
}