import { describe, expect, it } from 'vitest';

import { maskSecretsInString } from '../src/context/secret-masking.js';

describe('maskSecretsInString', () => {
  it('redacts common secret patterns', () => {
    expect(maskSecretsInString('password=SuperSecret123')).toContain('[REDACTED]');
    expect(maskSecretsInString('API_KEY=abc123')).toContain('[REDACTED]');
    expect(maskSecretsInString('Bearer eyJhbGciOiJIUzI1NiJ9')).toContain('[REDACTED]');
    expect(maskSecretsInString('ghp_1234567890123456789012345678901234567890')).toContain(
      '[REDACTED]',
    );
    expect(
      maskSecretsInString('jdbc:postgresql://user:pass@localhost:5432/db'),
    ).toContain('[REDACTED]');
  });

  it('leaves benign text unchanged', () => {
    const text = 'Ticket.list route tickets';
    expect(maskSecretsInString(text)).toBe(text);
  });
});