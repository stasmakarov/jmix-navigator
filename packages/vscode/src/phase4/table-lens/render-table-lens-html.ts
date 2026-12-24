import { cspMetaContent, escapeHtml } from '../../webview/html-utils.js';

export interface RenderTableLensShellOptions {
  nonce: string;
  cspSource: string;
  scriptUri: string;
  styleUri: string;
  title?: string;
}

export type RenderTableLensHtmlOptions =
  | RenderTableLensShellOptions
  | { nonce: string; cspSource: string; notice: string };

export function renderTableLensHtml(options: RenderTableLensHtmlOptions): string {
  if ('notice' in options && !('scriptUri' in options)) {
    const { nonce, cspSource, notice } = options;
    const csp = escapeHtml(cspMetaContent(cspSource, nonce));
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <style nonce="${nonce}">body{font-family:var(--vscode-font-family);padding:1rem;color:var(--vscode-foreground);background:var(--vscode-editor-background);}</style>
</head>
<body><h1>TableLens</h1><p>${escapeHtml(notice)}</p></body>
</html>`;
  }

  const shell = options as RenderTableLensShellOptions;
  const title = escapeHtml(shell.title ?? 'TableLens metrics');
  const csp = escapeHtml(cspMetaContent(shell.cspSource, shell.nonce));
  const styleHref = escapeHtml(shell.styleUri);
  const scriptSrc = escapeHtml(shell.scriptUri);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleHref}" nonce="${shell.nonce}">
  <title>${title}</title>
</head>
<body>
  <header class="tl-panel-header">
    <h1 class="tl-panel-title">TableLens metrics</h1>
    <dl id="summary-counts" class="tl-summary" aria-live="polite"></dl>
    <button type="button" id="btn-refresh" class="tl-refresh">Refresh</button>
  </header>
  <div class="tl-layout">
    <div id="tablelens-host" class="tl-host" tabindex="0"></div>
    <aside id="tl-inspector" class="tl-inspector hidden" aria-live="polite">
      <h2 id="tl-inspector-title">Selection</h2>
      <dl id="tl-inspector-meta" class="tl-inspector-meta"></dl>
      <ul id="tl-inspector-anomalies" class="tl-anomaly-list"></ul>
      <button type="button" id="btn-open-source" class="tl-open-source hidden">Open Source</button>
    </aside>
  </div>
  <script nonce="${shell.nonce}" src="${scriptSrc}"></script>
</body>
</html>`;
}