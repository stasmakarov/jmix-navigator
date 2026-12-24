/** Lossless Mermaid-safe node id (hex-encodes non-alphanumeric). */
export function sanitizeMermaidId(raw: string): string {
  let out = '';
  for (const ch of raw) {
    if (/[a-zA-Z0-9_]/.test(ch)) {
      out += ch;
    } else {
      const hex = ch.codePointAt(0)!.toString(16).padStart(2, '0');
      out += `_x${hex}_`;
    }
  }
  if (!out) {
    out = 'id_empty';
  }
  if (/^[0-9]/.test(out)) {
    out = `id_${out}`;
  }
  return out;
}

/** Mermaid 11 ER attribute type token (no generics punctuation). */
export function mermaidErAttributeType(javaType: string): string {
  const simple = javaType.split('.').pop() ?? javaType;
  let token = simple
    .replace(/[^a-zA-Z0-9_]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
  if (!token) {
    token = 'Type';
  }
  if (/^[0-9]/.test(token)) {
    token = `t_${token}`;
  }
  return token;
}

export function mermaidEscapeLabel(text: string): string {
  return text.replace(/"/g, "'").replace(/[<[\]#]/g, '');
}

/** Assign unique ER block ids; disambiguate colliding short names with full FQN encoding. */
export function assignErEntityMermaidIds(
  entities: Array<{ id: string; entityName: string; fqn: string }>,
): Map<string, string> {
  const byEntityId = new Map<string, string>();
  const shortToEntityIds = new Map<string, string[]>();

  for (const entity of entities) {
    const short = entity.entityName || entity.fqn.split('.').pop() || 'Entity';
    const list = shortToEntityIds.get(short) ?? [];
    list.push(entity.id);
    shortToEntityIds.set(short, list);
  }

  for (const entity of entities) {
    const short = entity.entityName || entity.fqn.split('.').pop() || 'Entity';
    const group = shortToEntityIds.get(short) ?? [entity.id];
    const mermaidId =
      group.length === 1 ? sanitizeMermaidId(short) : sanitizeMermaidId(entity.fqn);
    byEntityId.set(entity.id, mermaidId);
  }
  return byEntityId;
}