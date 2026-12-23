import type { ServiceContextResult } from '@jmix-navigator/core';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderServiceContextHtml(ctx: ServiceContextResult, nonce: string): string {
  const bean = ctx.bean;
  const depRows = ctx.dependencies
    .map((d) => {
      const loc = `${d.provenance.file}:${d.provenance.line}`;
      return `<tr><td>${escapeHtml(d.kind)}</td><td>${escapeHtml(d.declaredType)}</td><td>${escapeHtml(d.resolution)}</td><td><button type="button" class="loc" data-file="${escapeHtml(d.provenance.file)}" data-line="${d.provenance.line}">${escapeHtml(loc)}</button></td></tr>`;
    })
    .join('\n');

  const consumerRows = ctx.knownConsumers
    .map((c) => {
      const loc = `${c.provenance.file}:${c.provenance.line}`;
      return `<tr><td>${escapeHtml(c.kind)}</td><td>${escapeHtml(c.label)}</td><td><button type="button" class="loc" data-file="${escapeHtml(c.provenance.file)}" data-line="${c.provenance.line}">${escapeHtml(loc)}</button></td></tr>`;
    })
    .join('\n');

  const partials =
    ctx.partialReasons.length === 0
      ? '<p><em>No partial-resolution reasons.</em></p>'
      : `<ul>${ctx.partialReasons.map((r) => `<li>${escapeHtml(r)}</li>`).join('')}</ul>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';" />
  <style nonce="${nonce}">
    body { font-family: var(--vscode-font-family); color: var(--vscode-foreground); padding: 12px; }
    table { border-collapse: collapse; width: 100%; margin: 8px 0 16px; }
    th, td { border: 1px solid var(--vscode-widget-border); padding: 6px 8px; text-align: left; }
    button.loc { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); border: none; cursor: pointer; padding: 2px 6px; }
    h2 { margin-top: 1.2em; }
  </style>
</head>
<body>
  <h1>${escapeHtml(bean.fqn)}</h1>
  <p>Module <code>${escapeHtml(bean.moduleId)}</code> · bean <code>${escapeHtml(bean.beanName ?? bean.name)}</code></p>
  <p><button type="button" class="loc" data-file="${escapeHtml(bean.provenance.file)}" data-line="${bean.provenance.line}">Open declaration</button></p>
  <h2>Dependencies</h2>
  <table><thead><tr><th>Kind</th><th>Type</th><th>Resolution</th><th>Location</th></tr></thead><tbody>
  ${depRows || '<tr><td colspan="4"><em>None</em></td></tr>'}
  </tbody></table>
  <h2>Known consumers</h2>
  <table><thead><tr><th>Kind</th><th>Label</th><th>Location</th></tr></thead><tbody>
  ${consumerRows || '<tr><td colspan="3"><em>None</em></td></tr>'}
  </tbody></table>
  <h2>Partial reasons</h2>
  ${partials}
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    document.querySelectorAll('button.loc').forEach((btn) => {
      btn.addEventListener('click', () => {
        vscode.postMessage({ type: 'openLocation', file: btn.getAttribute('data-file'), line: Number(btn.getAttribute('data-line')) || 1 });
      });
    });
  </script>
</body>
</html>`;
}