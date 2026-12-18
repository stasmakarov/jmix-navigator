import type { SpringConfigIndex } from '@jmix-navigator/core';
import * as vscode from 'vscode';

import {
  LAUNCH_MODULE_CONFIG,
  LAUNCH_PROFILES_CONFIG,
  listProfileCandidates,
  modulesForProfileName,
  type LaunchProfileSelection,
  type ProfileCandidate,
} from './profile-launch-settings.js';

export async function pickLaunchModule(
  index: SpringConfigIndex | undefined,
  currentModuleId?: string,
): Promise<{ moduleId: string; moduleName: string } | undefined> {
  if (!index) {
    return undefined;
  }
  const modules = index.modules
    .filter((m) => m.profiles.length > 0 || m.documents.length > 0)
    .map((m) => ({
      label: m.moduleName,
      description: m.moduleId,
      moduleId: m.moduleId,
      moduleName: m.moduleName,
    }));
  if (modules.length === 0) {
    void vscode.window.showWarningMessage('Jmix Navigator: no Spring configuration modules found.');
    return undefined;
  }
  if (modules.length === 1) {
    return modules[0];
  }
  const picked = await vscode.window.showQuickPick(modules, {
    placeHolder: 'Select Gradle module for next run',
    ...(currentModuleId ? { activeItems: modules.filter((m) => m.moduleId === currentModuleId) } : {}),
  });
  return picked;
}

async function resolveAmbiguousProfile(
  index: SpringConfigIndex,
  profileName: string,
): Promise<ProfileCandidate | undefined> {
  const mods = modulesForProfileName(index, profileName);
  if (mods.length <= 1) {
    return undefined;
  }
  const choices = mods.map((m) => ({
    label: `${m.moduleName}:${profileName}`,
    description: m.moduleId,
    candidate: listProfileCandidates(index).find(
      (c) => c.moduleId === m.moduleId && c.profileName === profileName,
    ),
  }));
  const picked = await vscode.window.showQuickPick(choices, {
    placeHolder: `Profile "${profileName}" exists in multiple modules — pick module`,
  });
  return picked?.candidate;
}

export async function selectProfilesForNextRun(
  index: SpringConfigIndex | undefined,
): Promise<LaunchProfileSelection | undefined> {
  if (!index) {
    void vscode.window.showWarningMessage('Jmix Navigator: Spring profiles index not ready.');
    return undefined;
  }

  const config = vscode.workspace.getConfiguration();
  const currentModuleId = config.get<string>(LAUNCH_MODULE_CONFIG);
  const modulePick = await pickLaunchModule(index, currentModuleId);
  if (!modulePick) {
    return undefined;
  }

  const candidates = listProfileCandidates(index).filter((c) => c.moduleId === modulePick.moduleId);
  if (candidates.length === 0) {
    void vscode.window.showInformationMessage(
      `No declared profiles in module ${modulePick.moduleName}.`,
    );
    await config.update(LAUNCH_MODULE_CONFIG, modulePick.moduleId, vscode.ConfigurationTarget.Workspace);
    await config.update(LAUNCH_PROFILES_CONFIG, [], vscode.ConfigurationTarget.Workspace);
    return { moduleId: modulePick.moduleId, moduleName: modulePick.moduleName, profiles: [] };
  }

  const picked = await vscode.window.showQuickPick(candidates, {
    placeHolder: 'Ordered profile selection for next run (multi-select)',
    canPickMany: true,
  });
  if (!picked) {
    return undefined;
  }

  const ordered: ProfileCandidate[] = [];
  for (const item of picked) {
    const amb = await resolveAmbiguousProfile(index, item.profileName);
    if (amb && amb.moduleId !== item.moduleId) {
      void vscode.window.showErrorMessage(
        `Ambiguous profile "${item.profileName}" — select a module-qualified profile.`,
      );
      return undefined;
    }
    ordered.push(item);
  }

  const profileNames = ordered.map((c) => c.profileName);
  await config.update(LAUNCH_MODULE_CONFIG, modulePick.moduleId, vscode.ConfigurationTarget.Workspace);
  await config.update(LAUNCH_PROFILES_CONFIG, profileNames, vscode.ConfigurationTarget.Workspace);

  return {
    moduleId: modulePick.moduleId,
    moduleName: modulePick.moduleName,
    profiles: profileNames,
  };
}

export function formatSpringStatusBarLabel(profiles: string[]): string {
  if (profiles.length === 0) {
    return '$(run) Spring: (Boot defaults)';
  }
  return `$(run) Spring: ${profiles.join(',')} (next run)`;
}