import { SaxesParser } from 'saxes';

import type { UiNavigationEdge } from './types.js';
import { lineSnippet } from './snippet.js';
import type { ViewIndex } from './view-index.js';

const ENTITY_ACTION_TYPES = new Set([
  'list_create',
  'list_edit',
  'list_read',
  'entity_open',
  'entity_openComposition',
  'entity_lookup',
]);

const ENTITY_PICKER_ACTION_TYPES = new Set([
  'entity_open',
  'entity_openComposition',
  'entity_lookup',
]);

const ENTITY_FIELD_TAGS = new Set(['entityPicker', 'entityComboBox', 'multiValuePicker']);

const DETAIL_RENDERER_TYPES = new Set(['detailLinkRenderer', 'detailButtonRenderer']);

interface XmlFrame {
  local: string;
  attrs: Record<string, string>;
  line: number;
}

function flattenAttrs(attrs: Record<string, { value: string }>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(attrs)) {
    const key = k.includes(':') ? k.split(':').pop()! : k;
    out[key] = v.value;
  }
  return out;
}

function localName(q: string): string {
  const i = q.indexOf(':');
  return i >= 0 ? q.slice(i + 1) : q;
}

function edgeId(parts: string[]): string {
  return parts.join('|');
}

function openModeFromProps(props: Record<string, string>): 'navigation' | 'dialog' | undefined {
  const raw = props.openMode ?? props['open-mode'];
  if (!raw) {
    return undefined;
  }
  return raw.toUpperCase() === 'DIALOG' ? 'dialog' : 'navigation';
}

export interface XmlNavigationExtractOptions {
  source: string;
  file: string;
  fromViewId: string;
  index: ViewIndex;
}

export function extractXmlNavigationEdges(opts: XmlNavigationExtractOptions): UiNavigationEdge[] {
  const { source, file, fromViewId, index } = opts;
  const edges: UiNavigationEdge[] = [];
  const stack: XmlFrame[] = [];
  let actionProps: Record<string, string> = {};
  let inActionProperties = false;
  let dataGridContainerId: string | undefined;
  /** Nearest `dataContainer` inherited from ancestor layout elements (`formLayout`, `vbox`, …). */
  const inheritedDataContainerStack: (string | undefined)[] = [];
  const pickerStack: { dataContainer?: string; property?: string; metaClass?: string }[] = [];
  let currentActionType: string | undefined;
  let currentActionLine = 1;

  const resolveContextEntity = (containerId?: string): string | undefined =>
    index.entityForDataContainer(fromViewId, containerId);

  const resolveActionEntity = (actionType: string): string | undefined => {
    if (ENTITY_PICKER_ACTION_TYPES.has(actionType)) {
      const picker = pickerStack[pickerStack.length - 1];
      if (picker) {
        const bound = index.entityForPickerBinding(
          fromViewId,
          picker.dataContainer,
          picker.property,
          picker.metaClass,
        );
        if (bound) {
          return bound;
        }
      }
    }
    return resolveContextEntity(dataGridContainerId);
  };

  const push = (draft: Omit<UiNavigationEdge, 'id'>) => {
    edges.push({
      ...draft,
      id: edgeId([
        draft.kind,
        fromViewId,
        draft.toViewId ?? draft.targetEntityFqn ?? draft.targetClassFqn ?? '',
        file,
        String(draft.evidence[0]?.line ?? 0),
      ]),
    });
  };

  const resolveEntityAction = (
    type: string,
    props: Record<string, string>,
    snippetLine: number,
  ) => {
    const entity = resolveActionEntity(type);
    const explicitViewId = props.viewId ?? props.view ?? props.detailViewId;
    const explicitClass = props.viewClass;

    let kind: UiNavigationEdge['kind'] = 'navigatesTo';
    const mode = openModeFromProps(props);
    if (mode === 'dialog' || type === 'entity_lookup') {
      kind = 'opensDialog';
    }

    if (explicitViewId) {
      push({
        kind,
        fromViewId,
        toViewId: explicitViewId,
        confidence: 'explicit',
        sourceKind: 'xml-action',
        evidence: [{ file, line: snippetLine, snippet: lineSnippet(source, snippetLine) }],
      });
      return;
    }

    if (explicitClass) {
      const view = index.resolveViewClass(explicitClass);
      push({
        kind,
        fromViewId,
        toViewId: view?.viewId,
        targetClassFqn: explicitClass,
        confidence: 'explicit',
        sourceKind: 'xml-action',
        evidence: [{ file, line: snippetLine, snippet: lineSnippet(source, snippetLine) }],
      });
      return;
    }

    if (entity) {
      const detail = index.detailViewForEntity(entity);
      if (type === 'list_create' || type === 'list_edit') {
        push({
          kind,
          fromViewId,
          toViewId: detail?.viewId,
          targetEntityFqn: entity,
          confidence: detail ? 'derived' : 'derived',
          sourceKind: 'xml-action',
          evidence: [{ file, line: snippetLine, snippet: lineSnippet(source, snippetLine) }],
        });
        return;
      }
      if (type === 'list_read') {
        const read = index.readViewForEntity(entity);
        push({
          kind,
          fromViewId,
          toViewId: read?.viewId,
          targetEntityFqn: entity,
          confidence: read ? 'derived' : 'derived',
          sourceKind: 'xml-action',
          evidence: [{ file, line: snippetLine, snippet: lineSnippet(source, snippetLine) }],
        });
        return;
      }
      if (type === 'entity_lookup') {
        const lookup = index.lookupViewForEntity(entity) ?? index.listViewForEntity(entity);
        push({
          kind,
          fromViewId,
          toViewId: lookup?.viewId,
          targetEntityFqn: entity,
          confidence: lookup ? 'derived' : 'derived',
          sourceKind: 'xml-action',
          evidence: [{ file, line: snippetLine, snippet: lineSnippet(source, snippetLine) }],
        });
        return;
      }
      if (type === 'entity_open' || type === 'entity_openComposition') {
        push({
          kind,
          fromViewId,
          toViewId: detail?.viewId,
          targetEntityFqn: entity,
          confidence: detail ? 'derived' : 'derived',
          sourceKind: 'xml-action',
          evidence: [{ file, line: snippetLine, snippet: lineSnippet(source, snippetLine) }],
        });
        return;
      }
    }

    push({
      kind,
      fromViewId,
      targetExpression: type,
      confidence: 'unknown',
      sourceKind: 'xml-action',
      evidence: [{ file, line: snippetLine, snippet: lineSnippet(source, snippetLine) }],
    });
  };

  const parser = new SaxesParser({ xmlns: true });

  parser.on('opentag', (tag) => {
    const local = tag.local || localName(tag.name);
    const attrs = flattenAttrs(tag.attributes as Record<string, { value: string }>);
    const line = parser.line;
    stack.push({ local, attrs, line });

    const parentDataContainer = inheritedDataContainerStack[inheritedDataContainerStack.length - 1];
    const effectiveDataContainer = attrs.dataContainer?.trim() || parentDataContainer;
    inheritedDataContainerStack.push(effectiveDataContainer);

    if (local === 'dataGrid' || local === 'treeDataGrid') {
      dataGridContainerId = attrs.dataContainer;
    }

    if (ENTITY_FIELD_TAGS.has(local)) {
      pickerStack.push({
        dataContainer: effectiveDataContainer,
        property: attrs.property,
        metaClass: attrs.metaClass ?? attrs.class,
      });
    }

    if (local === 'action') {
      currentActionType = attrs.type;
      currentActionLine = line;
      actionProps = { ...attrs };
      if (attrs.openMode) {
        actionProps.openMode = attrs.openMode;
      }
      return;
    }

    if (local === 'properties' && stack.length >= 2 && stack[stack.length - 2]?.local === 'action') {
      inActionProperties = true;
      return;
    }

    if (inActionProperties && local === 'property') {
      const name = attrs.name;
      const value = attrs.value;
      if (name && value) {
        actionProps[name] = value;
      }
    }

    if (local === 'button' && attrs.view) {
      push({
        kind: 'navigatesTo',
        fromViewId,
        toViewId: attrs.view,
        confidence: 'explicit',
        sourceKind: 'xml-control',
        evidence: [{ file, line, snippet: lineSnippet(source, line) }],
      });
    }

    const renderer = attrs.renderer;
    if (renderer && DETAIL_RENDERER_TYPES.has(renderer)) {
      const viewId = attrs.viewId ?? actionProps.viewId;
      const viewClass = attrs.viewClass ?? actionProps.viewClass;
      const kind: UiNavigationEdge['kind'] =
        renderer === 'detailButtonRenderer' && openModeFromProps({ ...attrs, ...actionProps }) === 'dialog'
          ? 'opensDialog'
          : 'navigatesTo';
      if (viewId) {
        push({
          kind,
          fromViewId,
          toViewId: viewId,
          confidence: 'explicit',
          sourceKind: 'xml-control',
          evidence: [{ file, line, snippet: lineSnippet(source, line) }],
        });
      } else {
        const entity = resolveContextEntity(dataGridContainerId);
        const detail = entity ? index.detailViewForEntity(entity) : undefined;
        push({
          kind,
          fromViewId,
          toViewId: detail?.viewId,
          targetEntityFqn: entity,
          targetClassFqn: viewClass,
          confidence: detail || viewClass ? (detail ? 'derived' : 'explicit') : 'derived',
          sourceKind: 'xml-control',
          evidence: [{ file, line, snippet: lineSnippet(source, line) }],
        });
      }
    }
  });

  parser.on('closetag', (name) => {
    const local = name.local || localName(name.name);
    if (local === 'properties') {
      inActionProperties = false;
    }
    if (local === 'action' && currentActionType) {
      if (ENTITY_ACTION_TYPES.has(currentActionType)) {
        resolveEntityAction(currentActionType, actionProps, currentActionLine);
      }
      currentActionType = undefined;
      actionProps = {};
    }
    if (local === 'dataGrid' || local === 'treeDataGrid') {
      dataGridContainerId = undefined;
    }
    if (ENTITY_FIELD_TAGS.has(local)) {
      pickerStack.pop();
    }
    inheritedDataContainerStack.pop();
    stack.pop();
  });

  try {
    parser.write(source);
    parser.close();
  } catch {
    // partial XML — skip
  }

  return edges;
}