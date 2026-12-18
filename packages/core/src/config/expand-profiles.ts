export interface ProfileMeta {
  groups: Map<string, string[]>;
  includes: string[][];
  defaults: string[];
  activeDeclarations: string[][];
}

export interface ExpandProfilesResult {
  expanded: string[];
  cycles: string[];
  unknownGroupMembers: string[];
}

/** Expand ordered profile selection with `spring.profiles.group.*` (cycle-safe, order-preserving). */
export function expandProfilesOrdered(
  ordered: string[],
  meta: ProfileMeta,
  knownProfileNames: ReadonlySet<string>,
): ExpandProfilesResult {
  const cycles: string[] = [];
  const unknownGroupMembers: string[] = [];
  const expanded: string[] = [];
  const seen = new Set<string>();

  const expandOne = (name: string, stack: string[]): void => {
    if (stack.includes(name)) {
      cycles.push([...stack, name].join(' → '));
      return;
    }
    if (seen.has(name)) {
      return;
    }
    seen.add(name);
    expanded.push(name);

    const members = meta.groups.get(name);
    if (members) {
      for (const member of members) {
        if (!knownProfileNames.has(member) && !meta.groups.has(member)) {
          unknownGroupMembers.push(member);
        }
        expandOne(member, [...stack, name]);
      }
    }
  };

  for (const name of ordered) {
    expandOne(name, []);
  }

  return { expanded, cycles, unknownGroupMembers };
}

export function collectProfileListValue(raw: string): string[] {
  const t = raw.trim();
  if (!t) {
    return [];
  }
  if (t.includes(',')) {
    return t
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
  }
  return [t];
}