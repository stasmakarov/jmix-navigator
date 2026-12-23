import type { ModuleMapResult } from '@jmix-navigator/core';

export type ModuleMapCliJsonData = ModuleMapResult & {
  mermaid: string;
};

export function buildModuleMapCliJsonData(
  map: ModuleMapResult,
  mermaid: string,
): ModuleMapCliJsonData {
  return {
    ...map,
    mermaid,
  };
}