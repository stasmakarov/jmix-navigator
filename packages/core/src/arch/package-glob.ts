const PACKAGE_PREFIX_RE = /^[a-zA-Z_][\w]*(?:\.[a-zA-Z_][\w]*)*$/;

/** Validate Java package glob (`com.acme.foo.**`), not regex or file paths. */
export function isValidJavaPackageGlob(pattern: string): boolean {
  const trimmed = pattern.trim();
  if (!trimmed || /[\\/]/.test(trimmed)) {
    return false;
  }
  if (trimmed.includes('?') || trimmed.includes('[')) {
    return false;
  }
  if (trimmed.endsWith('.**')) {
    const prefix = trimmed.slice(0, -3);
    return prefix.length > 0 && PACKAGE_PREFIX_RE.test(prefix) && !trimmed.slice(0, -3).includes('*');
  }
  if (trimmed.includes('*')) {
    return false;
  }
  return PACKAGE_PREFIX_RE.test(trimmed);
}

/** Returns whether `packageName` matches a glob like `com.acme.orders.**`. */
export function packageMatchesGlob(packageName: string, glob: string): boolean {
  if (!isValidJavaPackageGlob(glob)) {
    return false;
  }
  if (glob.endsWith('.**')) {
    const prefix = glob.slice(0, -3);
    return packageName === prefix || packageName.startsWith(`${prefix}.`);
  }
  return packageName === glob;
}

/** True when two globs can match the same package name. */
export function packageGlobsMayOverlap(a: string, b: string): boolean {
  if (!isValidJavaPackageGlob(a) || !isValidJavaPackageGlob(b)) {
    return false;
  }
  const prefix = (g: string) => (g.endsWith('.**') ? g.slice(0, -3) : g);
  const pa = prefix(a);
  const pb = prefix(b);
  return pa === pb || pa.startsWith(`${pb}.`) || pb.startsWith(`${pa}.`);
}