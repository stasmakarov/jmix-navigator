/** Shared helpers for CSP-safe VS Code webviews. */

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function jsonForScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

export function cspMetaContent(nonce: string): string;
export function cspMetaContent(cspSource: string, nonce: string): string;
export function cspMetaContent(a: string, b?: string): string {
  if (b === undefined) {
    return `default-src 'none'; style-src 'nonce-${a}'; script-src 'nonce-${a}';`;
  }
  return [
    `default-src 'none'`,
    `style-src ${a} 'nonce-${b}'`,
    `script-src ${a} 'nonce-${b}'`,
    `img-src ${a} data:`,
    `font-src ${a}`,
  ].join('; ');
}