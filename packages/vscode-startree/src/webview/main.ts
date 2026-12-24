import { PoincareViewer } from '@digitilius/poincare';

import type { PoincareGraphPayload } from '../adapt-focus-graph.js';
import { FOCUS_KIND_BUCKETS, bucketLabel, type FocusKindBucket } from '../kinds.js';
import { buildInspectorState, firstSelectedNodeId } from './inspector.js';
import type { ExtensionToWebviewMessage, StarTreeTheme } from './messages.js';

declare const acquireVsCodeApi: () => {
  postMessage: (msg: unknown) => void;
};

const vscode = acquireVsCodeApi();

let viewer: PoincareViewer | undefined;
let selectedNodeId: string | undefined;
let lastNodes = new Map<string, { label: string; metadata?: Record<string, unknown> }>();
let extCanBack = false;
let extCanForward = false;
let viewerCanBack = false;
let viewerCanForward = false;

const elBack = document.getElementById('btn-back') as HTMLButtonElement;
const elForward = document.getElementById('btn-forward') as HTMLButtonElement;
const elBreadcrumb = document.getElementById('breadcrumb')!;
const elDepth = document.getElementById('sel-depth') as HTMLSelectElement;
const elMaxNodes = document.getElementById('sel-max-nodes') as HTMLSelectElement;
const elKindPills = document.getElementById('kind-pills')!;
const elHost = document.getElementById('graph-host')!;
const elInspector = document.getElementById('inspector')!;
const elMeta = elInspector.querySelector('.meta')!;
const elNotice = document.getElementById('notice')!;
const btnFocusHere = document.getElementById('btn-focus-here') as HTMLButtonElement;
const btnOpenSource = document.getElementById('btn-open-source') as HTMLButtonElement;
const btnOpenUiNav = document.getElementById('btn-open-ui-nav') as HTMLButtonElement;
const btnOpenSlice = document.getElementById('btn-open-slice') as HTMLButtonElement;

function post(msg: unknown): void {
  vscode.postMessage(msg);
}

function setBreadcrumb(text: string): void {
  elBreadcrumb.textContent = text;
}

function syncNavButtons(): void {
  elBack.disabled = !(viewerCanBack || extCanBack);
  elForward.disabled = !(viewerCanForward || extCanForward);
}

function ensureKindPills(filter: Record<FocusKindBucket, boolean>): void {
  if (elKindPills.childElementCount > 0) {
    for (const bucket of FOCUS_KIND_BUCKETS) {
      const btn = elKindPills.querySelector(`[data-bucket="${bucket}"]`) as HTMLButtonElement | null;
      if (btn) {
        btn.classList.toggle('active', filter[bucket] !== false);
      }
    }
    return;
  }
  for (const bucket of FOCUS_KIND_BUCKETS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.bucket = bucket;
    btn.textContent = bucketLabel(bucket);
    btn.classList.toggle('active', filter[bucket] !== false);
    btn.addEventListener('click', () => {
      const enabled = !btn.classList.contains('active');
      btn.classList.toggle('active', enabled);
      post({ type: 'toggleKind', bucket, enabled });
    });
    elKindPills.appendChild(btn);
  }
}

function destroyViewer(): void {
  viewer?.destroy();
  viewer = undefined;
  viewerCanBack = false;
  viewerCanForward = false;
}

function showEmptyCanvas(message: string): void {
  destroyViewer();
  elHost.innerHTML = `<p class="empty-state">${escapeText(message)}</p>`;
  setBreadcrumb('(no graph)');
  syncNavButtons();
}

async function mountGraph(
  payload: PoincareGraphPayload,
  theme: StarTreeTheme,
  emptyMessage?: string,
): Promise<void> {
  destroyViewer();
  elHost.innerHTML = '';
  lastNodes = new Map(payload.nodes.map((n) => [n.id, { label: n.label, metadata: n.metadata }]));
  if (payload.nodes.length === 0) {
    showEmptyCanvas(emptyMessage ?? 'No nodes to display for this focus.');
    return;
  }
  viewer = new PoincareViewer({
    container: elHost,
    graph: { nodes: payload.nodes, edges: payload.edges },
    initialFocus: payload.initialFocus,
    theme,
    view: { hubs: 'hide', edges: 'focus', labels: 'priority', nodes: 'all' },
  });
  await viewer.ready;
  viewer.on('historyChanged', ({ canBack, canForward }) => {
    viewerCanBack = canBack;
    viewerCanForward = canForward;
    syncNavButtons();
  });
  viewer.on('focusChanged', ({ focusId }) => {
    const label = lastNodes.get(focusId)?.label ?? focusId;
    setBreadcrumb(label);
    clearSelection();
  });
  viewer.on('selectionChange', (payload) => {
    const id = firstSelectedNodeId(payload);
    if (id) {
      selectNode(id);
    }
  });
  const hist = viewer.getHistory();
  viewerCanBack = hist.canBack;
  viewerCanForward = hist.canForward;
  syncNavButtons();
  const focusLabel = lastNodes.get(payload.initialFocus)?.label ?? payload.initialFocus;
  setBreadcrumb(focusLabel);
}

function clearSelection(): void {
  selectedNodeId = undefined;
  elInspector.classList.add('hidden');
}

function selectNode(nodeId: string): void {
  const state = buildInspectorState(nodeId, lastNodes.get(nodeId));
  selectedNodeId = state.nodeId;
  elMeta.innerHTML = state.rows
    .map(([k, v]) => `<dt>${escapeText(k)}</dt><dd>${escapeText(v)}</dd>`)
    .join('');
  elInspector.classList.toggle('hidden', !state.visible);
  btnOpenUiNav.classList.toggle('hidden', !state.showUiNav);
  btnOpenSlice.classList.toggle('hidden', !state.showEntitySlice);
}

function escapeText(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function applyExtensionMessage(msg: ExtensionToWebviewMessage): void {
  switch (msg.type) {
    case 'setTheme':
      viewer?.setTheme(msg.theme);
      break;
    case 'setHistory':
      setBreadcrumb(msg.breadcrumb);
      extCanBack = msg.canBack;
      extCanForward = msg.canForward;
      syncNavButtons();
      break;
    case 'setGraph':
      elDepth.value = String(msg.depth);
      elMaxNodes.value = String(msg.maxNodes);
      ensureKindPills(msg.kindFilter);
      extCanBack = msg.canBack;
      extCanForward = msg.canForward;
      if (msg.notice) {
        elNotice.hidden = false;
        elNotice.textContent = msg.notice;
      } else {
        elNotice.hidden = true;
      }
      void mountGraph(msg.graph, msg.theme, msg.emptyMessage);
      break;
    default:
      break;
  }
}

elBack.addEventListener('click', () => {
  void (async () => {
    if (viewer) {
      const r = await viewer.back();
      if (r) {
        return;
      }
    }
    post({ type: 'navigate', target: 'back' });
  })();
});

elForward.addEventListener('click', () => {
  void (async () => {
    if (viewer) {
      const r = await viewer.forward();
      if (r) {
        return;
      }
    }
    post({ type: 'navigate', target: 'forward' });
  })();
});

elDepth.addEventListener('change', () => {
  const depth = Number(elDepth.value) === 2 ? 2 : 1;
  post({ type: 'setDepth', depth });
});

elMaxNodes.addEventListener('change', () => {
  const n = Number(elMaxNodes.value);
  const maxNodes = n === 40 || n === 120 ? n : 80;
  post({ type: 'setMaxNodes', maxNodes });
});

btnFocusHere.addEventListener('click', () => {
  if (selectedNodeId) {
    post({ type: 'focusHere', nodeId: selectedNodeId });
  }
});

btnOpenSource.addEventListener('click', () => {
  if (selectedNodeId) {
    post({ type: 'openSource', nodeId: selectedNodeId });
  }
});

btnOpenUiNav.addEventListener('click', () => {
  if (selectedNodeId) {
    post({ type: 'openUiNav', nodeId: selectedNodeId });
  }
});

btnOpenSlice.addEventListener('click', () => {
  if (selectedNodeId) {
    post({ type: 'openEntitySlice', nodeId: selectedNodeId });
  }
});

window.addEventListener('message', (ev) => {
  const msg = ev.data as ExtensionToWebviewMessage;
  if (msg && typeof msg.type === 'string') {
    applyExtensionMessage(msg);
  }
});

post({ type: 'ready' });