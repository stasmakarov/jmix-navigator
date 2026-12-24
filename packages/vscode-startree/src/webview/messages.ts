import type { PoincareGraphPayload } from '../adapt-focus-graph.js';
import type { FocusKindBucket } from '../kinds.js';
import { FOCUS_KIND_BUCKETS } from '../kinds.js';

export type StarTreeTheme = 'dark' | 'light' | 'classic' | 'minimal';

export type ExtensionToWebviewMessage =
  | {
      type: 'setGraph';
      graph: PoincareGraphPayload;
      breadcrumb: string;
      canBack: boolean;
      canForward: boolean;
      depth: 1 | 2;
      maxNodes: 40 | 80 | 120;
      kindFilter: Record<FocusKindBucket, boolean>;
      theme: StarTreeTheme;
      notice?: string;
      emptyMessage?: string;
    }
  | { type: 'setTheme'; theme: StarTreeTheme }
  | { type: 'setHistory'; breadcrumb: string; canBack: boolean; canForward: boolean };

export type WebviewToExtensionMessage =
  | { type: 'ready' }
  | { type: 'navigate'; target: 'back' | 'forward' }
  | { type: 'focusHere'; nodeId: string }
  | { type: 'nodeSelected'; nodeId: string }
  | { type: 'openSource'; nodeId: string }
  | { type: 'openUiNav'; nodeId: string }
  | { type: 'openEntitySlice'; nodeId: string }
  | { type: 'setDepth'; depth: 1 | 2 }
  | { type: 'setMaxNodes'; maxNodes: 40 | 80 | 120 }
  | { type: 'toggleKind'; bucket: FocusKindBucket; enabled: boolean };

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function isWebviewToExtensionMessage(msg: unknown): msg is WebviewToExtensionMessage {
  if (!isRecord(msg) || typeof msg.type !== 'string') {
    return false;
  }
  switch (msg.type) {
    case 'ready':
      return true;
    case 'navigate':
      return msg.target === 'back' || msg.target === 'forward';
    case 'focusHere':
    case 'nodeSelected':
    case 'openSource':
    case 'openUiNav':
    case 'openEntitySlice':
      return typeof msg.nodeId === 'string' && msg.nodeId.length > 0;
    case 'setDepth':
      return msg.depth === 1 || msg.depth === 2;
    case 'setMaxNodes':
      return msg.maxNodes === 40 || msg.maxNodes === 80 || msg.maxNodes === 120;
    case 'toggleKind':
      return (
        typeof msg.bucket === 'string' &&
        FOCUS_KIND_BUCKETS.includes(msg.bucket as FocusKindBucket) &&
        typeof msg.enabled === 'boolean'
      );
    default:
      return false;
  }
}

export function parseWebviewMessage(raw: unknown): WebviewToExtensionMessage | undefined {
  return isWebviewToExtensionMessage(raw) ? raw : undefined;
}