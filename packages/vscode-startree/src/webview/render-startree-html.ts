import { cspMetaContent, escapeHtml } from './html-utils.js';

export interface RenderStartreeHtmlOptions {
  nonce: string;
  cspSource: string;
  scriptUri: string;
  styleUri: string;
  title?: string;
}

export function renderStartreeHtml(options: RenderStartreeHtmlOptions): string {
  const title = escapeHtml(options.title ?? 'Jmix Navigator StarTree');
  const csp = escapeHtml(cspMetaContent(options.cspSource, options.nonce));
  const styleHref = escapeHtml(options.styleUri);
  const scriptSrc = escapeHtml(options.scriptUri);
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="${csp}">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <link rel="stylesheet" href="${styleHref}" nonce="${options.nonce}">
  <title>${title}</title>
</head>
<body>
  <header class="toolbar">
    <button type="button" id="btn-back" title="Back" aria-label="Back">←</button>
    <button type="button" id="btn-forward" title="Forward" aria-label="Forward">→</button>
    <span id="breadcrumb" class="breadcrumb"></span>
    <label class="control hops">
      Hops
      <select id="sel-depth"><option value="1">1</option><option value="2">2</option></select>
    </label>
    <label class="control max-nodes">
      Max nodes
      <select id="sel-max-nodes">
        <option value="40">40</option>
        <option value="80">80</option>
        <option value="120">120</option>
      </select>
    </label>
    <div id="kind-pills" class="kind-pills" aria-label="Kind filters"></div>
  </header>
  <div class="layout">
    <div id="graph-host" class="graph-host"></div>
    <aside id="inspector" class="inspector hidden" aria-live="polite">
      <h2 id="inspector-title">Node</h2>
      <dl class="meta"></dl>
      <div class="inspector-actions">
        <button type="button" id="btn-focus-here">Focus Here</button>
        <button type="button" id="btn-open-source">Open Source</button>
        <button type="button" id="btn-open-ui-nav" class="hidden">Open UI Navigation Map</button>
        <button type="button" id="btn-open-slice" class="hidden">Open Entity Slice &amp; ER</button>
      </div>
    </aside>
  </div>
  <p id="notice" class="notice" hidden></p>
  <script nonce="${options.nonce}" src="${scriptSrc}"></script>
</body>
</html>`;
}