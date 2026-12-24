import type { ProjectScanResult, ViewFact, ViewDataContainerFact } from '../model/index.js';

function pushToMap<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

export class ViewIndex {
  readonly viewsById = new Map<string, ViewFact[]>();
  readonly viewsByControllerFqn = new Map<string, ViewFact>();
  readonly viewsByControllerFile = new Map<string, ViewFact>();
  readonly viewsBySimpleClassName = new Map<string, ViewFact[]>();
  readonly primaryDetailByEntityFqn = new Map<string, ViewFact>();
  readonly primaryListByEntityFqn = new Map<string, ViewFact>();
  readonly primaryReadByEntityFqn = new Map<string, ViewFact>();
  readonly containersByViewId = new Map<string, ViewDataContainerFact[]>();

  constructor(model: ProjectScanResult) {
    for (const view of model.views) {
      pushToMap(this.viewsById, view.viewId, view);
      if (view.controllerFqn) {
        this.viewsByControllerFqn.set(view.controllerFqn, view);
      }
      if (view.controllerFile) {
        this.viewsByControllerFile.set(view.controllerFile.replace(/\\/g, '/'), view);
      }
      if (view.controllerClassName) {
        pushToMap(this.viewsBySimpleClassName, view.controllerClassName, view);
      }
      if (view.entityHintFqn) {
        if (view.standardViewKind === 'detail') {
          this.primaryDetailByEntityFqn.set(view.entityHintFqn, view);
        } else if (view.standardViewKind === 'list') {
          this.primaryListByEntityFqn.set(view.entityHintFqn, view);
        } else if (view.standardViewKind === 'read') {
          this.primaryReadByEntityFqn.set(view.entityHintFqn, view);
        }
      }
    }

    for (const c of model.viewDataContainers) {
      pushToMap(this.containersByViewId, c.viewId, c);
    }
  }

  resolveViewId(viewId: string): ViewFact | undefined {
    const matches = this.viewsById.get(viewId);
    if (!matches || matches.length === 0) {
      return undefined;
    }
    return matches[0];
  }

  resolveViewClass(simpleOrFqn: string, packageName?: string): ViewFact | undefined {
    const trimmed = simpleOrFqn.trim();
    if (trimmed.includes('.')) {
      return this.viewsByControllerFqn.get(trimmed);
    }
    if (packageName) {
      const byFqn = this.viewsByControllerFqn.get(`${packageName}.${trimmed}`);
      if (byFqn) {
        return byFqn;
      }
    }
    const matches = this.viewsBySimpleClassName.get(trimmed);
    if (!matches || matches.length === 0) {
      return undefined;
    }
    return matches[0];
  }

  entityForView(viewId: string): string | undefined {
    const view = this.resolveViewId(viewId);
    if (view?.entityHintFqn) {
      return view.entityHintFqn;
    }
    const containers = this.containersByViewId.get(viewId);
    if (!containers) {
      return undefined;
    }
    for (const c of containers) {
      if (c.entityFqn || c.entityClassFqn) {
        return c.entityFqn ?? c.entityClassFqn;
      }
    }
    return undefined;
  }

  detailViewForEntity(entityFqn: string): ViewFact | undefined {
    return this.primaryDetailByEntityFqn.get(entityFqn);
  }

  listViewForEntity(entityFqn: string): ViewFact | undefined {
    return this.primaryListByEntityFqn.get(entityFqn);
  }
}