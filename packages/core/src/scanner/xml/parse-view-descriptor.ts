import { SaxesParser } from 'saxes';

import type {
  Provenance,
  ScanGap,
  ViewDataContainerKind,
} from '../../model/index.js';
import { isMsgReference, parseMsgKey } from './msg-key.js';

export const FLOWUI_VIEW_NS = 'http://jmix.io/schema/flowui/view';
export const FLOWUI_MAIN_VIEW_NS = 'http://jmix.io/schema/flowui/main-view';
export const FLOWUI_FRAGMENT_NS = 'http://jmix.io/schema/flowui/fragment';

/** Flow UI fragment XML linked from `@FragmentDescriptor`; not a view descriptor. */
export function isFlowUiFragmentDescriptorXml(source: string): boolean {
  const sample = source.slice(0, 8192);
  if (!/<fragment[\s>]/i.test(sample)) {
    return false;
  }
  return (
    /xmlns\s*=\s*["']http:\/\/jmix\.io\/schema\/flowui\/fragment["']/i.test(sample) ||
    /jmix\.io\/schema\/flowui\/fragment/i.test(sample)
  );
}

function isAcceptedRootXmlns(localName: string, xmlns: string | undefined): boolean {
  if (!xmlns) {
    return true;
  }
  if (localName === 'mainView') {
    return xmlns === FLOWUI_VIEW_NS || xmlns === FLOWUI_MAIN_VIEW_NS;
  }
  if (localName === 'view') {
    return xmlns === FLOWUI_VIEW_NS;
  }
  return false;
}

export interface ParsedViewMessageRef {
  raw: string;
  messageKey: string;
  provenance: Provenance;
}

export interface ParsedViewDescriptor {
  title?: string;
  messagesGroup?: string;
  messageRefs: ParsedViewMessageRef[];
  rootProvenance: Provenance;
  containers: ParsedViewDataContainer[];
}

export interface ParsedViewDataContainer {
  containerId: string;
  containerKind: ViewDataContainerKind;
  collection: boolean;
  entityClassFqn?: string;
  property?: string;
  fetchPlanName?: string;
  provenance: Provenance;
}

type ParseResult =
  | { ok: true; descriptor: ParsedViewDescriptor }
  | { ok: false; gaps: ScanGap[] };

interface ElementFrame {
  localName: string;
  attrs: Record<string, string>;
  line: number;
  isTopLevelContainer: boolean;
  containerIndex?: number;
}

const CONTAINER_TAGS: Record<string, ViewDataContainerKind> = {
  instance: 'instance',
  collection: 'collection',
  keyValueInstance: 'keyValueInstance',
  keyValueCollection: 'keyValueCollection',
};

export function parseViewDescriptorXml(
  source: string,
  repoRelativePath: string,
): ParseResult {
  const gaps: ScanGap[] = [];
  let rootLine = 1;
  let sawRoot = false;
  let rootAccepted = false;
  let title: string | undefined;
  let messagesGroup: string | undefined;
  const messageRefs: ParsedViewMessageRef[] = [];
  let depth = 0;
  let inData = false;
  let dataDepth = 0;
  const containers: ParsedViewDataContainer[] = [];
  const stack: ElementFrame[] = [];
  let parseFailed = false;

  const parser = new SaxesParser({ xmlns: true });

  parser.on('error', (err: Error) => {
    parseFailed = true;
    gaps.push({
      kind: 'parse-error',
      message: err.message,
      path: repoRelativePath,
    });
  });

  parser.on(
    'opentag',
    (tag: { name: string; local: string; attributes: Record<string, { value: string }> }) => {
      const line = parser.line;
      const local = tag.local || localNameFromQName(tag.name);
      const attrs = flattenAttributes(tag.attributes);

      depth++;
      const frame: ElementFrame = {
        localName: local,
        attrs,
        line,
        isTopLevelContainer: false,
      };
      stack.push(frame);

      if (depth === 1) {
        rootLine = line;
        sawRoot = true;
        if (local === 'view' || local === 'mainView') {
          if (isAcceptedRootXmlns(local, attrs.xmlns)) {
            rootAccepted = true;
            title = attrs.title;
            messagesGroup = attrs.messagesGroup?.trim() || undefined;
            collectMsgAttrs(attrs, repoRelativePath, line, messageRefs);
          }
        }
        return;
      }

      if (!rootAccepted) {
        return;
      }

      collectMsgAttrs(attrs, repoRelativePath, line, messageRefs);

      if (local === 'data' && depth === 2) {
        inData = true;
        dataDepth = depth;
        return;
      }

      if (!inData) {
        return;
      }

      const kind = CONTAINER_TAGS[local];
      if (kind && depth === dataDepth + 1) {
        const index = pushContainer(containers, kind, attrs, repoRelativePath, line);
        frame.isTopLevelContainer = true;
        frame.containerIndex = index;
        return;
      }

      if ((local === 'instance' || local === 'collection') && depth > dataDepth + 1) {
        const property = attrs.property;
        if (property) {
          const nestedKind: ViewDataContainerKind =
            local === 'collection' ? 'collection-property' : 'instance-property';
          const index = pushContainer(
            containers,
            nestedKind,
            attrs,
            repoRelativePath,
            line,
            property,
          );
          frame.isTopLevelContainer = true;
          frame.containerIndex = index;
        }
        return;
      }

      if (local === 'fetchPlan' && stack.length >= 2) {
        const parent = stack[stack.length - 2];
        if (parent.containerIndex !== undefined) {
          const extendsName = attrs.extends?.trim();
          if (extendsName) {
            containers[parent.containerIndex].fetchPlanName = extendsName;
          }
        }
      }
    },
  );

  parser.on('closetag', (name: { local: string; name: string }) => {
    const local = name.local || localNameFromQName(name.name);
    if (local === 'data') {
      inData = false;
    }
    stack.pop();
    depth = Math.max(0, depth - 1);
  });

  try {
    parser.write(source).close();
  } catch (err) {
    parseFailed = true;
    gaps.push({
      kind: 'parse-error',
      message: err instanceof Error ? err.message : String(err),
      path: repoRelativePath,
    });
    return { ok: false, gaps };
  }

  if (parseFailed || gaps.some((g) => g.kind === 'parse-error')) {
    return { ok: false, gaps };
  }

  if (!sawRoot || !rootAccepted) {
    return {
      ok: false,
      gaps: [
        {
          kind: 'parse-error',
          message: sawRoot
            ? 'Root element is not a Flow UI <view> or <mainView> descriptor (missing or non-standard xmlns)'
            : 'Root element is not a Flow UI <view> or <mainView> descriptor',
          path: repoRelativePath,
          provenance: { file: repoRelativePath, line: rootLine, confidence: 'explicit' },
        },
      ],
    };
  }

  return {
    ok: true,
    descriptor: {
      title,
      messagesGroup,
      messageRefs,
      rootProvenance: {
        file: repoRelativePath,
        line: rootLine,
        confidence: 'explicit',
      },
      containers,
    },
  };
}

function collectMsgAttrs(
  attrs: Record<string, string>,
  file: string,
  line: number,
  out: ParsedViewMessageRef[],
): void {
  for (const value of Object.values(attrs)) {
    if (!isMsgReference(value)) {
      continue;
    }
    const messageKey = parseMsgKey(value);
    if (!messageKey) {
      continue;
    }
    out.push({
      raw: value.trim(),
      messageKey,
      provenance: { file, line, confidence: 'explicit' },
    });
  }
}

function pushContainer(
  out: ParsedViewDataContainer[],
  kind: ViewDataContainerKind,
  attrs: Record<string, string>,
  file: string,
  line: number,
  propertyOverride?: string,
): number {
  const containerId = attrs.id;
  if (!containerId) {
    return out.length;
  }
  const collection =
    kind === 'collection' ||
    kind === 'collection-property' ||
    kind === 'keyValueCollection';
  out.push({
    containerId,
    containerKind: kind,
    collection,
    entityClassFqn: attrs.class?.trim() || undefined,
    property: propertyOverride ?? attrs.property?.trim(),
    fetchPlanName: attrs.fetchPlan?.trim(),
    provenance: { file, line, confidence: 'explicit' },
  });
  return out.length - 1;
}

function flattenAttributes(
  attributes: Record<string, { value: string }>,
): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const [key, val] of Object.entries(attributes)) {
    const attrLocal = key.includes(':') ? key.split(':').pop()! : key;
    attrs[attrLocal] = val.value;
  }
  return attrs;
}

function localNameFromQName(qname: string): string {
  const idx = qname.indexOf(':');
  return idx >= 0 ? qname.slice(idx + 1) : qname;
}