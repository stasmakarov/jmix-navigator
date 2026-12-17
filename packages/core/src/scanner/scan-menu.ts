import path from 'node:path';

import type { GradleModuleInfo } from '../model/index.js';
import type { MenuFact, MenuItemFact, ScanGap } from '../model/index.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import { parseMenuConfigXml } from './xml/parse-menu-config.js';

export interface MenuScanAccum {
  menus: MenuFact[];
  menuItems: MenuItemFact[];
  gaps: ScanGap[];
}

export async function scanMenu(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
): Promise<MenuScanAccum> {
  const accum: MenuScanAccum = {
    menus: [],
    menuItems: [],
    gaps: [],
  };

  for (const mod of modules) {
    for (const menuRel of mod.discoveredFiles.menuXmlFiles) {
      const abs = path.join(workspaceRoot, menuRel);
      const text = await readTextFileOrNull(abs);
      if (text === null) {
        accum.gaps.push({
          kind: 'unreadable-file',
          message: 'Could not read menu.xml',
          path: menuRel,
        });
        continue;
      }
      const parsed = parseMenuConfigXml(text, menuRel, mod.id);
      accum.gaps.push(...parsed.gaps);
      if (parsed.menu) {
        accum.menus.push(parsed.menu);
      }
      accum.menuItems.push(...parsed.items);
    }
  }

  accum.menus.sort((a, b) => a.id.localeCompare(b.id));
  accum.menuItems.sort((a, b) => a.id.localeCompare(b.id));

  return accum;
}