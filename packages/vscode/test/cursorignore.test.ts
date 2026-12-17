import { describe, expect, it } from 'vitest';

import { isPathIgnored, parseCursorIgnoreContent } from '../src/context/cursorignore.js';

describe('cursorignore', () => {
  it('matches glob patterns and negation', () => {
    const rules = parseCursorIgnoreContent(`
# secrets
**/*.env
!important.env
local.properties
`);
    expect(isPathIgnored('app/secrets.env', rules)).toBe(true);
    expect(isPathIgnored('important.env', rules)).toBe(false);
    expect(isPathIgnored('local.properties', rules)).toBe(true);
    expect(isPathIgnored('src/main/java/Foo.java', rules)).toBe(false);
  });

  it('matches anchored patterns', () => {
    const rules = parseCursorIgnoreContent('/build/\n');
    expect(isPathIgnored('build/out.txt', rules)).toBe(true);
  });
});