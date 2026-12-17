import type { EntityCardModel, ProvenanceRef } from './types.js';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function locLink(p: ProvenanceRef, label?: string): string {
  const text = label ?? `${p.file}:${p.line}`;
  return `<a href="#" class="loc-link" data-file="${escapeHtml(p.file)}" data-line="${String(p.line)}">${escapeHtml(text)}</a> <span class="confidence">(${escapeHtml(p.confidence)})</span>`;
}

function badge(text: string): string {
  return `<span class="badge">${escapeHtml(text)}</span>`;
}

function section(title: string, body: string): string {
  return `<section class="card-section"><h2>${escapeHtml(title)}</h2>${body}</section>`;
}

export interface RenderEntityCardOptions {
  nonce: string;
  entityId: string;
  removed?: boolean;
}

export function renderEntityCardHtml(
  model: EntityCardModel | undefined,
  options: RenderEntityCardOptions,
): string {
  const { nonce, entityId, removed } = options;

  if (removed || !model) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; }
.muted { color: var(--vscode-descriptionForeground); }
</style>
</head>
<body>
<h1>Entity removed</h1>
<p class="muted">Entity <code>${escapeHtml(entityId)}</code> is not in the current scan.</p>
</body>
</html>`;
  }

  const h = model.header;
  const headerHtml = `
<header class="entity-header">
  <h1>${escapeHtml(h.displayName)} ${badge(h.kind)}</h1>
  <p class="fqn muted">${escapeHtml(h.fqn)}</p>
  <dl class="meta">
    ${h.moduleName ? `<dt>Module</dt><dd>${escapeHtml(h.moduleName)}</dd>` : ''}
    ${h.tableName ? `<dt>Table</dt><dd><code>${escapeHtml(h.tableName)}</code></dd>` : ''}
    ${h.superclassFqn ? `<dt>Superclass</dt><dd><code>${escapeHtml(h.superclassFqn)}</code></dd>` : ''}
    <dt>Source</dt><dd>${locLink(h.provenance)}</dd>
  </dl>
</header>
<div class="action-bar">
  <button type="button" id="btn-preview" class="action-btn">Preview Context</button>
  <button type="button" id="btn-copy" class="action-btn">Copy Context</button>
</div>`;

  const attrRows =
    model.attributes.length === 0
      ? '<p class="muted">(none)</p>'
      : `<table><thead><tr><th>Name</th><th>Type</th><th>Column</th><th>Flags</th><th>Prov.</th></tr></thead><tbody>${model.attributes
          .map(
            (a) =>
              `<tr><td>${escapeHtml(a.name)}</td><td><code>${escapeHtml(a.javaType)}</code></td><td>${a.columnName ? escapeHtml(a.columnName) : '—'}</td><td>${escapeHtml(a.flags.join(' '))}${a.nullable ? '' : ' not-null'}</td><td>${locLink(a.provenance)}</td></tr>`,
          )
          .join('')}</tbody></table>`;

  const relRows =
    model.relations.length === 0
      ? '<p class="muted">(none)</p>'
      : `<table><thead><tr><th>Name</th><th>Target</th><th>Details</th><th>Prov.</th></tr></thead><tbody>${model.relations
          .map((r) => {
            const parts = [r.kind];
            if (r.mappedBy) {
              parts.push(`mappedBy=${r.mappedBy}`);
            }
            if (r.joinColumn) {
              parts.push(`joinColumn=${r.joinColumn}`);
            }
            return `<tr><td>${escapeHtml(r.name)}</td><td><code>${escapeHtml(r.target)}</code></td><td>${escapeHtml(parts.join(', '))}</td><td>${locLink(r.provenance)}</td></tr>`;
          })
          .join('')}</tbody></table>`;

  let rolesHtml = '<p class="muted">(none)</p>';
  if (model.roles.length > 0) {
    rolesHtml = model.roles
      .map(
        (role) =>
          `<div class="role-block"><h3>${escapeHtml(role.code)} <span class="muted">(${escapeHtml(role.roleKind)})</span></h3><ul>${role.policies
            .map(
              (p) =>
                `<li><strong>${escapeHtml(p.level)}:</strong> ${escapeHtml(p.summary)} — ${locLink(p.provenance)}</li>`,
            )
            .join('')}</ul></div>`,
      )
      .join('');
  }

  let transHtml = '<p class="muted">(none)</p>';
  if (model.translations.length > 0) {
    transHtml = model.translations
      .map(
        (loc) =>
          `<h3>Locale: ${escapeHtml(loc.locale)}</h3><ul>${loc.entries
            .map(
              (e) =>
                `<li><code>${escapeHtml(e.key)}</code> = ${escapeHtml(e.value || '(empty)')}${e.missingKey ? ' <em>(missing)</em>' : ''} — ${locLink(e.provenance)}</li>`,
            )
            .join('')}</ul>`,
      )
      .join('');
  }

  const viewsHtml =
    model.whereItLives.views.length === 0
      ? '<p class="muted">(none)</p>'
      : `<ul>${model.whereItLives.views
          .map((v) => {
            let s = `<li><strong>${escapeHtml(v.viewId)}</strong>`;
            if (v.route) {
              s += ` route <code>${escapeHtml(v.route)}</code>`;
            }
            if (v.controllerProvenance) {
              s += ` — controller ${locLink(v.controllerProvenance)}`;
            }
            if (v.descriptorProvenance) {
              s += ` — XML ${locLink(v.descriptorProvenance)}`;
            }
            return `${s}</li>`;
          })
          .join('')}</ul>`;

  const lbHtml =
    model.whereItLives.liquibase.length === 0
      ? '<p class="muted">(none)</p>'
      : `<ul>${model.whereItLives.liquibase
          .map(
            (lb) =>
              `<li>${escapeHtml(lb.changesetLabel)} ${escapeHtml(lb.operationKind)} — ${locLink(lb.provenance)}</li>`,
          )
          .join('')}</ul>`;

  const menuHtml =
    model.whereItLives.menuItems.length === 0
      ? '<p class="muted">(none)</p>'
      : `<ul>${model.whereItLives.menuItems
          .map((m) => `<li>${escapeHtml(m.title)} — ${locLink(m.provenance)}</li>`)
          .join('')}</ul>`;

  const d = model.diagnostics;
  const diagParts: string[] = [];
  const pushDiag = (title: string, items: string[]) => {
    if (items.length === 0) {
      return;
    }
    diagParts.push(`<h3>${escapeHtml(title)}</h3><ul>${items.join('')}</ul>`);
  };
  pushDiag(
    'Consistency violations',
    d.violations.map(
      (r) =>
        `<li>${escapeHtml(r.subject)}: ${escapeHtml(r.message)}${r.provenance ? ` — ${locLink(r.provenance)}` : ''}</li>`,
    ),
  );
  pushDiag(
    'Unknown / unverified',
    d.unknown.map(
      (r) =>
        `<li>${escapeHtml(r.subject)}: ${escapeHtml(r.message)}${r.provenance ? ` — ${locLink(r.provenance)}` : ''}</li>`,
    ),
  );
  pushDiag(
    'Scan gaps (parse errors)',
    d.parseErrors.map(
      (r) =>
        `<li>${escapeHtml(r.kind)}: ${escapeHtml(r.message)}${r.provenance ? ` — ${locLink(r.provenance)}` : ''}</li>`,
    ),
  );
  pushDiag(
    'Scan gaps (other)',
    d.otherGaps.map(
      (r) =>
        `<li>${escapeHtml(r.kind)}: ${escapeHtml(r.message)}${r.provenance ? ` — ${locLink(r.provenance)}` : ''}</li>`,
    ),
  );
  pushDiag(
    'Unresolved references',
    d.unresolved.map(
      (r) =>
        `<li>${escapeHtml(r.message)}${r.provenance ? ` — ${locLink(r.provenance)}` : ''}</li>`,
    ),
  );
  pushDiag(
    'Conflicts',
    d.conflicts.map(
      (r) =>
        `<li>${escapeHtml(r.kind)}: ${escapeHtml(r.message)}${r.provenance ? ` — ${locLink(r.provenance)}` : ''}</li>`,
    ),
  );
  const diagHtml =
    diagParts.length === 0 ? '<p class="muted">(none)</p>' : diagParts.join('');

  const body = `
${headerHtml}
${section('Attributes & columns', attrRows)}
${section('Relations', relRows)}
${section('Roles & security policies', rolesHtml)}
${section('Translations', transHtml)}
${section('Where it lives', `<h3>Views</h3>${viewsHtml}<h3>Liquibase</h3>${lbHtml}<h3>Menu</h3>${menuHtml}<h3>Java source</h3><p>${locLink(h.provenance, h.javaFile)}</p>`)}
${section('Diagnostics & honesty', diagHtml)}
`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
<style nonce="${nonce}">
body { font-family: var(--vscode-font-family); font-size: var(--vscode-font-size); color: var(--vscode-foreground); background: var(--vscode-editor-background); padding: 1rem; line-height: 1.45; }
h1 { font-size: 1.35em; margin: 0 0 0.25rem; }
h2 { font-size: 1.1em; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 0.25rem; margin-top: 1.25rem; }
h3 { font-size: 1em; margin: 0.75rem 0 0.35rem; }
.fqn { margin: 0 0 0.75rem; }
.badge { display: inline-block; font-size: 0.75em; padding: 0.1rem 0.45rem; border-radius: 4px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); vertical-align: middle; }
.meta { display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 1rem; margin: 0; }
.meta dt { color: var(--vscode-descriptionForeground); }
.action-bar { display: flex; gap: 0.5rem; margin: 1rem 0; }
.action-btn { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border: none; padding: 0.35rem 0.75rem; cursor: pointer; border-radius: 2px; }
.action-btn:hover { background: var(--vscode-button-hoverBackground); }
table { width: 100%; border-collapse: collapse; font-size: 0.92em; }
th, td { text-align: left; padding: 0.35rem 0.5rem; border-bottom: 1px solid var(--vscode-panel-border); }
.loc-link { color: var(--vscode-textLink-foreground); text-decoration: none; }
.loc-link:hover { text-decoration: underline; }
.confidence { color: var(--vscode-descriptionForeground); font-size: 0.9em; }
.muted { color: var(--vscode-descriptionForeground); }
.card-section { margin-bottom: 0.5rem; }
</style>
</head>
<body data-entity-id="${escapeHtml(entityId)}">
${body}
<script nonce="${nonce}">
(function() {
  const vscode = acquireVsCodeApi();
  document.body.addEventListener('click', function(e) {
    const t = e.target;
    if (t && t.classList && t.classList.contains('loc-link')) {
      e.preventDefault();
      vscode.postMessage({ type: 'openLocation', file: t.getAttribute('data-file'), line: Number(t.getAttribute('data-line')) });
    }
  });
  const preview = document.getElementById('btn-preview');
  const copy = document.getElementById('btn-copy');
  if (preview) preview.addEventListener('click', function() { vscode.postMessage({ type: 'previewContext' }); });
  if (copy) copy.addEventListener('click', function() { vscode.postMessage({ type: 'copyContext' }); });
})();
</script>
</body>
</html>`;
}