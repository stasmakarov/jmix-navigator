import fs from 'node:fs';
import path from 'node:path';

import type { GradleModuleInfo } from '../model/project.js';
import { toRepoRelativePath } from '../discovery/paths.js';
import { readTextFileOrNull } from '../discovery/read-text.js';
import { isPathIgnored, loadCursorIgnoreRules, type CursorIgnoreRules } from '../context/cursorignore.js';

const CONFIG_FILE_RE =
  /^application(-[a-zA-Z0-9._-]+)?\.(properties|ya?ml|yaml)$/i;

export interface DiscoveredConfigFile {
  repoRelativePath: string;
  moduleId: string;
  location: string;
  ignored: boolean;
}

function configLocationsForModule(mod: GradleModuleInfo): string[] {
  const base =
    mod.directory === '.'
      ? 'src/main/resources'
      : `${mod.directory}/src/main/resources`.replace(/\\/g, '/');
  return [`${base}`, `${base}/config`];
}

export function discoverConfigFilesForModules(
  workspaceRoot: string,
  modules: GradleModuleInfo[],
  cursorRules?: CursorIgnoreRules,
): DiscoveredConfigFile[] {
  const root = path.resolve(workspaceRoot);
  const rules = cursorRules ?? loadCursorIgnoreRules(root);
  const out: DiscoveredConfigFile[] = [];

  for (const mod of modules) {
    for (const location of configLocationsForModule(mod)) {
      const absDir = path.join(root, location);
      let entries: string[];
      try {
        entries = fs.readdirSync(absDir);
      } catch {
        continue;
      }
      for (const name of entries) {
        if (!CONFIG_FILE_RE.test(name)) {
          continue;
        }
        const repoRel = toRepoRelativePath(path.join(absDir, name), root);
        const ignored = rules ? isPathIgnored(repoRel, rules) : false;
        out.push({
          repoRelativePath: repoRel,
          moduleId: mod.id,
          location,
          ignored,
        });
      }
    }
  }

  return out.sort((a, b) => a.repoRelativePath.localeCompare(b.repoRelativePath));
}

export async function readConfigFileContent(
  workspaceRoot: string,
  repoRelativePath: string,
): Promise<string | null> {
  const abs = path.join(path.resolve(workspaceRoot), repoRelativePath);
  return readTextFileOrNull(abs);
}