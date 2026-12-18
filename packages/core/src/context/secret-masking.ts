type Replacer = (match: string, ...groups: string[]) => string;

const RULES: Array<{ pattern: RegExp; replace: Replacer | string }> = [
  { pattern: /(password\s*[=:]\s*)([^\s'"`]+)/gi, replace: '$1[REDACTED]' },
  { pattern: /(secret\s*[=:]\s*)([^\s'"`]+)/gi, replace: '$1[REDACTED]' },
  { pattern: /(api[_-]?key\s*[=:]\s*)([^\s'"`]+)/gi, replace: '$1[REDACTED]' },
  { pattern: /(token\s*[=:]\s*)([^\s'"`]+)/gi, replace: '$1[REDACTED]' },
  { pattern: /Bearer\s+[A-Za-z0-9._~+/=-]+/g, replace: '[REDACTED]' },
  { pattern: /eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, replace: '[REDACTED]' },
  { pattern: /ghp_[A-Za-z0-9]{20,}/g, replace: '[REDACTED]' },
  { pattern: /\bsk-[A-Za-z0-9]{20,}/g, replace: '[REDACTED]' },
  { pattern: /AKIA[0-9A-Z]{16}/g, replace: '[REDACTED]' },
  { pattern: /jdbc:[^\s`]+/gi, replace: '[REDACTED]' },
];

/** Redact common secret patterns in exported text. */
export function maskSecretsInString(text: string): string {
  let out = text;
  for (const { pattern, replace } of RULES) {
    out = out.replace(pattern, replace as string);
  }
  return out;
}