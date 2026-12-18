import type { BeanFact, ProjectScanResult } from '../model/index.js';
import { loadCursorIgnoreRules } from '../context/cursorignore.js';
import {
  discoverConfigFilesForModules,
  readConfigFileContent,
} from './discover-config-files.js';
import { parseApplicationPropertiesFile } from './parse-application-properties.js';
import { parseApplicationYamlFile } from './parse-application-yaml.js';
import type {
  ParsedConfigDocument,
  ProfileDeclaration,
  ProfileSpringBean,
  SpringConfigIndex,
  SpringConfigModuleIndex,
} from './types.js';
import { evaluateProfileExpression } from './profile-expression.js';

function isYamlPath(p: string): boolean {
  return /\.ya?ml$/i.test(p);
}

function beansToProfileSpringBeans(beans: BeanFact[]): ProfileSpringBean[] {
  const out: ProfileSpringBean[] = [];
  for (const bean of beans) {
    if (!bean.profileExpressions || bean.profileExpressions.length === 0) {
      continue;
    }
    const unknown = bean.profileExpressions.some(
      (e) => evaluateProfileExpression(e, new Set()) === 'unknown' && e.includes('('),
    );
    out.push({
      fqn: bean.fqn,
      methodName: bean.beanMethod,
      moduleId: bean.moduleId,
      profileExpressions: bean.profileExpressions,
      registration: bean.beanMethod ? 'beanMethod' : 'component',
      provenance: bean.provenance,
      expressionState: unknown ? 'partial' : 'known',
    });
  }
  return out;
}

function collectProfileDeclarations(documents: ParsedConfigDocument[], moduleId: string): ProfileDeclaration[] {
  const byName = new Map<string, ProfileDeclaration>();

  for (const doc of documents) {
    if (doc.filenameProfile) {
      const name = doc.filenameProfile;
      const existing = byName.get(name) ?? { moduleId, name, declarations: [] };
      existing.declarations.push({ file: doc.uri, line: 1 });
      byName.set(name, existing);
    }
    if (doc.onProfile) {
      for (const part of doc.onProfile.split(',').map((s) => s.trim()).filter(Boolean)) {
        const existing = byName.get(part) ?? { moduleId, name: part, declarations: [] };
        existing.declarations.push({ file: doc.uri, line: 1 });
        byName.set(part, existing);
      }
    }
  }

  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function buildSpringConfigIndex(scan: ProjectScanResult): Promise<SpringConfigIndex> {
  const cursorRules = loadCursorIgnoreRules(scan.workspaceRoot);
  const discovered = discoverConfigFilesForModules(scan.workspaceRoot, scan.modules, cursorRules);
  const byModule = new Map<string, ParsedConfigDocument[]>();

  for (const file of discovered) {
    // `.cursorignore` files are parsed in memory so that an excluded winner can be
    // reported as unknown instead of silently falling back to a lower layer;
    // their keys/values are never exported (see resolveEffectiveConfig).
    const content = (await readConfigFileContent(scan.workspaceRoot, file.repoRelativePath)) ?? '';
    const parsed = isYamlPath(file.repoRelativePath)
      ? parseApplicationYamlFile({
          content,
          repoRelativePath: file.repoRelativePath,
          location: file.location,
          ignored: file.ignored,
        })
      : parseApplicationPropertiesFile({
          content,
          repoRelativePath: file.repoRelativePath,
          location: file.location,
          ignored: file.ignored,
        });

    const list = byModule.get(file.moduleId) ?? [];
    list.push(...parsed);
    byModule.set(file.moduleId, list);
  }

  const modules: SpringConfigModuleIndex[] = scan.modules.map((mod) => {
    const documents = (byModule.get(mod.id) ?? []).sort((a, b) => {
      const loc = a.location.localeCompare(b.location);
      if (loc !== 0) {
        return loc;
      }
      const uri = a.uri.localeCompare(b.uri);
      if (uri !== 0) {
        return uri;
      }
      return a.ordinal - b.ordinal;
    });
    const moduleBeans = scan.beans.filter(
      (b) => b.moduleId === mod.id && b.profileExpressions && b.profileExpressions.length > 0,
    );
    return {
      moduleId: mod.id,
      moduleName: mod.name,
      documents,
      profiles: collectProfileDeclarations(documents, mod.id),
      beans: beansToProfileSpringBeans(moduleBeans),
    };
  });

  return { modules };
}