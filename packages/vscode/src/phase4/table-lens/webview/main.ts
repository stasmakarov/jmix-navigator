import type { TableLensSummary } from '@jmix-navigator/core';
import { TableLensViewer, type TableLensRow, type TableLensThemeName } from '@digitilius/tablelens';

import type { TableLensExtensionToWebviewMessage } from './messages.js';

declare const acquireVsCodeApi: () => {
  postMessage: (msg: unknown) => void;
};

const vscode = acquireVsCodeApi();

let viewer: TableLensViewer | undefined;
let selectedRow: TableLensRow | null = null;
let currentSourceFile: string | undefined;
let currentSourceLine = 1;

const elSummary = document.getElementById('summary-counts')!;
const elHost = document.getElementById('tablelens-host')!;
const elInspector = document.getElementById('tl-inspector')!;
const elInspectorTitle = document.getElementById('tl-inspector-title')!;
const elMeta = document.getElementById('tl-inspector-meta')!;
const elAnomalies = document.getElementById('tl-inspector-anomalies')!;
const btnRefresh = document.getElementById('btn-refresh') as HTMLButtonElement;
const btnOpenSource = document.getElementById('btn-open-source') as HTMLButtonElement;

function post(msg: unknown): void {
  vscode.postMessage(msg);
}

function escapeText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function renderSummary(summary: TableLensSummary): void {
  const totals = summary.totals;
  const anomalyTotal = Object.values(summary.anomalyCounts).reduce((a, b) => a + b, 0);
  elSummary.innerHTML = [
    ['Entities', totals.entities],
    ['Views', totals.views],
    ['Roles', totals.roles],
    ['Modules', totals.modules],
    ['Anomalies', anomalyTotal],
  ]
    .map(([label, value]) => `<dt>${escapeText(String(label))}</dt><dd>${value}</dd>`)
    .join('');
}

function renderInspector(row: TableLensRow | null): void {
  if (!row) {
    elInspector.classList.add('hidden');
    currentSourceFile = undefined;
    return;
  }
  elInspector.classList.remove('hidden');
  elInspectorTitle.textContent = row.label;
  const meta = row.metadata ?? {};
  const kind = typeof meta.kind === 'string' ? meta.kind : row.kind ?? '';
  const group = row.group ?? '';
  elMeta.innerHTML = [
    ['Kind', kind],
    ['Group', group],
    ['Id', row.id],
  ]
    .map(([k, v]) => `<dt>${escapeText(k)}</dt><dd>${escapeText(String(v))}</dd>`)
    .join('');

  elAnomalies.innerHTML = '';
  for (const a of row.anomalies ?? []) {
    const li = document.createElement('li');
    const parts = [a.code];
    if (a.detail) {
      parts.push(a.detail);
    }
    if (a.observed !== undefined && a.threshold !== undefined) {
      parts.push(`(${a.observed}/${a.threshold})`);
    }
    li.textContent = parts.join(' — ');
    elAnomalies.appendChild(li);
  }

  const file = typeof meta.sourceFile === 'string' ? meta.sourceFile : undefined;
  const line = typeof meta.sourceLine === 'number' ? meta.sourceLine : 1;
  currentSourceFile = file;
  currentSourceLine = line;
  btnOpenSource.classList.toggle('hidden', !file);
}

function ensureViewer(theme: TableLensThemeName): TableLensViewer {
  if (viewer) {
    return viewer;
  }
  viewer = new TableLensViewer({
    container: elHost,
    data: { columns: [{ id: 'loc', label: 'LOC', type: 'metric', sortable: true }], rows: [] },
    theme,
    mode: 'compact',
    showToolbar: true,
    multiFocus: true,
  });
  viewer.on('selectionChange', ({ row }) => {
    selectedRow = row;
    renderInspector(row);
  });
  viewer.on('rowActivate', ({ row }) => {
    const file = row.metadata?.sourceFile;
    if (typeof file === 'string') {
      const line = typeof row.metadata?.sourceLine === 'number' ? row.metadata.sourceLine : 1;
      post({ type: 'openLocation', file, line });
    }
  });
  return viewer;
}

function applyMessage(msg: TableLensExtensionToWebviewMessage): void {
  switch (msg.type) {
    case 'setTheme':
      viewer?.setTheme(msg.theme);
      break;
    case 'setData': {
      renderSummary(msg.summary);
      const v = ensureViewer(msg.theme);
      v.setTheme(msg.theme);
      v.setData(msg.dataset);
      if (selectedRow) {
        const still = msg.dataset.rows.find((r) => r.id === selectedRow?.id);
        if (still) {
          selectedRow = still;
          renderInspector(still);
        } else {
          selectedRow = null;
          renderInspector(null);
        }
      }
      break;
    }
    default:
      break;
  }
}

btnRefresh.addEventListener('click', () => {
  post({ type: 'refresh' });
});

btnOpenSource.addEventListener('click', () => {
  if (currentSourceFile) {
    post({ type: 'openLocation', file: currentSourceFile, line: currentSourceLine });
  }
});

window.addEventListener('message', (ev) => {
  const msg = ev.data as TableLensExtensionToWebviewMessage;
  if (msg && typeof msg.type === 'string') {
    applyMessage(msg);
  }
});

post({ type: 'ready' });