import { PoincareViewer } from '@digitilius/poincare';

import type { PoincareGraphPayload } from '../adapt-focus-graph.js';
import { FOCUS_KIND_BUCKETS, bucketLabel, type FocusKindBucket } from '../kinds.js';
import type { ExtensionToWebviewMessage, StarTreeTheme } from './messages.js';

declare const acquireVsCodeApi: () => {
  postMessage: (msg: unknown) => void;
};

const vscode = acquireVsCodeApi();

let viewer: PoincareViewer | undefined;
let selectedNodeId: string | undefined;
let lastNodes = new Map<string, { label: string; metadata?: Record<string, unknown> }>();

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

function updateHistoryButtons(canBack: boolean, canForward: boolean): void {
  elBack.disabled = !canBack;
  elForward.disabled = !canForward;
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
  elHost.innerHTML = '';
}

async function mountGraph(payload: PoincareGraphPayload, theme: StarTreeTheme): Promise<void> {
  destroyViewer();
  lastNodes = new Map(payload.nodes.map((n) => [n.id, { label: n.label, metadata: n.metadata }]));
  if (payload.nodes.length === 0) {
    setBreadcrumb('(empty graph)');
    updateHistoryButtons(false, false);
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
    updateHistoryButtons(canBack, canForward);
  });
  viewer.on('focusChanged', ({ focusId }) => {
    const label = lastNodes.get(focusId)?.label ?? focusId;
    setBreadcrumb(label);
    clearSelection();
  });
  viewer.on('selectionChange', ({ ids }) => {
    const id = ids[0];
    if (id) {
      selectNode(id);
    }
  });
  const hist = viewer.getHistory();
  updateHistoryButtons(hist.canBack, hist.canForward);
  const focusLabel = lastNodes.get(payload.initialFocus)?.label ?? payload.initialFocus;
  setBreadcrumb(focusLabel);
}

function clearSelection(): void {
  selectedNodeId = undefined;
  elInspector.classList.add('hidden');
}

function selectNode(nodeId: string): void {
  selectedNodeId = nodeId;
  const node = lastNodes.get(nodeId);
  const md = node?.metadata ?? {};
  const kind = String(md.kind ?? '—');
  const rows: Array<[string, string]> = [
    ['Label', node?.label ?? nodeId],
    ['Kind', kind],
  ];
  if (md.module) {
    rows.push(['Module', String(md.module)]);
  }
  if (md.subtitle) {
    rows.push(['Subtitle', String(md.subtitle)]);
  }
  if (md.badge) {
    rows.push(['Badge', String(md.badge)]);
  }
  if (md.confidence) {
    rows.push(['Confidence', String(md.confidence)]);
  }
  if (md.file) {
    rows.push(['File', String(md.file)]);
  }
  elMeta.innerHTML = rows
    .map(
      ([k, v]) =>
        `<dt>${escapeText(k)}</dt><dd>${escapeText(v)}</dd>`,
    )
    .join('');
  elInspector.classList.remove('hidden');
  btnOpenUiNav.classList.toggle('hidden', kind !== 'view' && kind !== 'menu-item');
  btnOpenSlice.classList.toggle('hidden', kind !== 'entity' && kind !== 'enum');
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
      updateHistoryButtons(msg.canBack, msg.canForward);
      break;
    case 'setGraph':
      elDepth.value = String(msg.depth);
      elMaxNodes.value = String(msg.maxNodes);
      ensureKindPills(msg.kindFilter);
      if (msg.notice) {
        elNotice.hidden = false;
        elNotice.textContent = msg.notice;
      } else {
        elNotice.hidden = true;
      }
      void mountGraph(msg.graph, msg.theme);
      break;
    default:
      break;
  }
}

elBack.addEventListener('click', () => {
  void viewer?.back().then((r) => {
    if (r) {
      updateHistoryButtons(
        viewer?.getHistory().canBack ?? false,
        viewer?.getHistory().canForward ?? false,
      );
    }
  });
});

elForward.addEventListener('click', () => {
  void viewer?.forward().then((r) => {
    if (r) {
      updateHistoryButtons(
        viewer?.getHistory().canBack ?? false,
        viewer?.getHistory().canForward ?? false,
      );
    }
  });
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