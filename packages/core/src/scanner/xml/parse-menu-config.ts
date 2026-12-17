import { SaxesParser } from 'saxes';

import type { MenuFact, MenuItemFact, ScanGap } from '../../model/index.js';
import { menuConfigNodeId, menuItemNodeId } from '../../model/index.js';
import { flattenXmlAttributes, localNameFromQName } from './saxes-common.js';

export interface ParsedMenuConfig {
  menu?: MenuFact;
  items: MenuItemFact[];
  gaps: ScanGap[];
}

type OpenMenu = { itemId: string; orderCounter: number };

export function parseMenuConfigXml(
  source: string,
  repoRelativePath: string,
  moduleId: string,
): ParsedMenuConfig {
  const gaps: ScanGap[] = [];
  const items: MenuItemFact[] = [];
  let menu: MenuFact | undefined;
  const menuConfigId = menuConfigNodeId(moduleId, repoRelativePath);

  const menuStack: OpenMenu[] = [];
  let rootSeparatorIndex = 0;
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
      const attrs = flattenXmlAttributes(tag.attributes);

      if (local === 'menu-config') {
        menu = {
          id: menuConfigId,
          moduleId,
          file: repoRelativePath,
          provenance: { file: repoRelativePath, line, confidence: 'explicit' },
        };
        return;
      }

      if (!menu) {
        return;
      }

      const parent = menuStack[menuStack.length - 1];
      const parentItemId = parent?.itemId;
      const orderIndex = parent ? parent.orderCounter++ : rootSeparatorIndex++;

      if (local === 'menu') {
        const itemId = attrs.id;
        if (!itemId) {
          gaps.push({
            kind: 'unsupported-construct',
            message: '<menu> without id attribute',
            path: repoRelativePath,
            provenance: { file: repoRelativePath, line, confidence: 'explicit' },
          });
          return;
        }
        items.push({
          id: menuItemNodeId(menuConfigId, itemId),
          menuConfigId,
          menuItemKind: 'menu',
          itemId,
          parentItemId,
          orderIndex,
          title: attrs.title,
          messageKey: parseMsgKey(attrs.title),
          provenance: { file: repoRelativePath, line, confidence: 'explicit' },
        });
        menuStack.push({ itemId, orderCounter: 0 });
        return;
      }

      if (local === 'item') {
        const itemId = attrs.id;
        if (!itemId) {
          gaps.push({
            kind: 'unsupported-construct',
            message: '<item> without id attribute',
            path: repoRelativePath,
            provenance: { file: repoRelativePath, line, confidence: 'explicit' },
          });
          return;
        }
        items.push({
          id: menuItemNodeId(menuConfigId, itemId),
          menuConfigId,
          menuItemKind: 'item',
          itemId,
          parentItemId,
          orderIndex,
          viewId: attrs.view?.trim() || attrs.openView?.trim(),
          title: attrs.title,
          messageKey: parseMsgKey(attrs.title),
          provenance: { file: repoRelativePath, line, confidence: 'explicit' },
        });
        return;
      }

      if (local === 'separator') {
        const sepId = `separator:${parentItemId ?? 'root'}:${orderIndex}`;
        items.push({
          id: menuItemNodeId(menuConfigId, sepId),
          menuConfigId,
          menuItemKind: 'separator',
          itemId: sepId,
          parentItemId,
          orderIndex,
          provenance: { file: repoRelativePath, line, confidence: 'explicit' },
        });
      }
    },
  );

  parser.on('closetag', (name: { local: string; name: string }) => {
    const local = name.local || localNameFromQName(name.name);
    if (local === 'menu' && menuStack.length > 0) {
      menuStack.pop();
    }
  });

  parser.write(source).close();

  if (parseFailed && !menu) {
    return { items, gaps };
  }

  items.sort((a, b) => a.id.localeCompare(b.id));
  return { menu, items, gaps };
}

function parseMsgKey(title: string | undefined): string | undefined {
  if (!title) {
    return undefined;
  }
  const t = title.trim();
  if (!t.startsWith('msg://')) {
    return undefined;
  }
  return t.slice('msg://'.length);
}