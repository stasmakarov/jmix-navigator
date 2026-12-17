import { describe, expect, it } from 'vitest';
import { PACKAGE_NAME, SCHEMA_VERSION } from '../src/index.js';

describe('@jmix-navigator/core', () => {
  it('exports stable package identifiers', () => {
    expect(PACKAGE_NAME).toBe('@jmix-navigator/core');
    expect(SCHEMA_VERSION).toBe('0.3.0');
  });
});