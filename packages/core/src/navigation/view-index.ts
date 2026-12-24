import type {
  AttributeFact,
  EntityFact,
  ProjectScanResult,
  RelationFact,
  ViewFact,
  ViewDataContainerFact,
} from '../model/index.js';

function pushToMap<T>(map: Map<string, T[]>, key: string, value: T): void {
  const list = map.get(key) ?? [];
  list.push(value);
  map.set(key, list);
}

function isLookupView(view: ViewFact): boolean {
  if (view.lookupComponentId) {
    return true;
  }
  return /\.lookup$/i.test(view.viewId) || view.viewId.toLowerCase().includes('.lookup.');
}

function isDedicatedLookupViewId(viewId: string): boolean {
  return viewId.endsWith('.lookup');
}

function preferredLookupView(current: ViewFact | undefined, candidate: ViewFact): ViewFact {
  if (!current) {
    return candidate;
  }
  const rank = (v: ViewFact): number => (isDedicatedLookupViewId(v.viewId) ? 2 : 1);
  return rank(candidate) > rank(current) ? candidate : current;
}

export class ViewIndex {
  readonly viewsById = new Map<string, ViewFact[]>();
  readonly viewsByControllerFqn = new Map<string, ViewFact>();
  readonly viewsByControllerFile = new Map<string, ViewFact>();
  readonly viewsBySimpleClassName = new Map<string, ViewFact[]>();
  readonly primaryDetailByEntityFqn = new Map<string, ViewFact>();
  readonly primaryListByEntityFqn = new Map<string, ViewFact>();
  readonly primaryReadByEntityFqn = new Map<string, ViewFact>();
  readonly lookupByEntityFqn = new Map<string, ViewFact>();
  readonly containersByViewId = new Map<string, ViewDataContainerFact[]>();
  readonly routeToView = new Map<string, ViewFact>();

  private readonly entityByFqn = new Map<string, EntityFact>();
  private readonly relationsByOwnerFqn = new Map<string, RelationFact[]>();
  private readonly attributesByEntityFqn = new Map<string, AttributeFact[]>();

  constructor(model: ProjectScanResult) {
    for (const entity of model.entities) {
      this.entityByFqn.set(entity.fqn, entity);
    }
    for (const attr of model.attributes) {
      pushToMap(this.attributesByEntityFqn, attr.entityFqn, attr);
    }
    for (const rel of model.relations) {
      const owner = model.entities.find((e) => e.id === rel.entityId);
      if (owner) {
        pushToMap(this.relationsByOwnerFqn, owner.fqn, rel);
      }
    }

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
      this.registerPrimaryView(view);
    }

    for (const c of model.viewDataContainers) {
      pushToMap(this.containersByViewId, c.viewId, c);
    }

    this.registerLookupViews(model);

    for (const [route, view] of buildRouteEntries(model.views)) {
      this.routeToView.set(route, view);
    }
  }

  private registerPrimaryView(view: ViewFact): void {
    const hint = view.entityHintFqn;
    if (!hint) {
      return;
    }
    const lookup = isLookupView(view);

    if (view.standardViewKind === 'detail' && !this.primaryDetailByEntityFqn.has(hint)) {
      this.primaryDetailByEntityFqn.set(hint, view);
    }
    if (view.standardViewKind === 'read' && !this.primaryReadByEntityFqn.has(hint)) {
      this.primaryReadByEntityFqn.set(hint, view);
    }
    if (view.standardViewKind === 'list') {
      if (lookup) {
        this.lookupByEntityFqn.set(hint, preferredLookupView(this.lookupByEntityFqn.get(hint), view));
      } else if (!this.primaryListByEntityFqn.has(hint)) {
        this.primaryListByEntityFqn.set(hint, view);
      }
    }
  }

  private registerLookupViews(model: ProjectScanResult): void {
    for (const view of model.views) {
      if (!view.lookupComponentId) {
        continue;
      }
      const entity = this.rootEntityFqnForView(view.viewId);
      if (entity) {
        this.lookupByEntityFqn.set(entity, preferredLookupView(this.lookupByEntityFqn.get(entity), view));
      }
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

  viewForRoute(routeLiteral: string): ViewFact | undefined {
    const key = normalizeRouteKey(routeLiteral);
    return this.routeToView.get(key);
  }

  rootEntityFqnForView(viewId: string): string | undefined {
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

  /** Entity targeted by an entityPicker/entityComboBox (`property` on `dataContainer`, else container entity, else metaClass). */
  entityForPickerBinding(
    viewId: string,
    dataContainer?: string,
    property?: string,
    metaClass?: string,
  ): string | undefined {
    if (dataContainer?.trim()) {
      const host = this.entityForDataContainer(viewId, dataContainer.trim());
      if (host && property?.trim()) {
        const viaProperty = this.entityFqnForProperty(host, property.trim());
        if (viaProperty) {
          return viaProperty;
        }
      }
      if (host) {
        return host;
      }
    }
    if (metaClass?.trim()) {
      return metaClass.trim();
    }
    return undefined;
  }

  entityForDataContainer(viewId: string, containerId?: string): string | undefined {
    if (!containerId) {
      return this.rootEntityFqnForView(viewId);
    }
    const containers = this.containersByViewId.get(viewId) ?? [];
    const match = containers.find((c) => c.containerId === containerId);
    if (!match) {
      return this.rootEntityFqnForView(viewId);
    }
    if (match.entityFqn || match.entityClassFqn) {
      return match.entityFqn ?? match.entityClassFqn;
    }
    if (match.property) {
      const host = this.rootEntityFqnForView(viewId);
      if (host) {
        const resolved = this.entityFqnForProperty(host, match.property);
        if (resolved) {
          return resolved;
        }
      }
    }
    return undefined;
  }

  entityFqnForProperty(ownerEntityFqn: string, propertyName: string): string | undefined {
    const relations = this.relationsByOwnerFqn.get(ownerEntityFqn) ?? [];
    for (const rel of relations) {
      const attr = this.findAttribute(rel.entityId, rel.attributeId);
      if (attr?.name === propertyName && rel.targetEntityFqn) {
        return rel.targetEntityFqn;
      }
    }
    for (const attr of this.attributesByEntityFqn.get(ownerEntityFqn) ?? []) {
      if (attr.name !== propertyName) {
        continue;
      }
      if (attr.javaType && this.entityByFqn.has(attr.javaType)) {
        return attr.javaType;
      }
      const simple = attr.javaType.split('.').pop();
      if (simple) {
        for (const entity of this.entityByFqn.values()) {
          if (entity.fqn.endsWith(`.${simple}`)) {
            return entity.fqn;
          }
        }
      }
    }
    return undefined;
  }

  private findAttribute(entityId: string, attributeId: string): AttributeFact | undefined {
    const entity = [...this.entityByFqn.values()].find((e) => e.id === entityId);
    if (!entity) {
      return undefined;
    }
    return (this.attributesByEntityFqn.get(entity.fqn) ?? []).find((a) => a.id === attributeId);
  }

  detailViewForEntity(entityFqn: string): ViewFact | undefined {
    return this.primaryDetailByEntityFqn.get(entityFqn);
  }

  readViewForEntity(entityFqn: string): ViewFact | undefined {
    return this.primaryReadByEntityFqn.get(entityFqn) ?? this.primaryDetailByEntityFqn.get(entityFqn);
  }

  listViewForEntity(entityFqn: string): ViewFact | undefined {
    return this.primaryListByEntityFqn.get(entityFqn);
  }

  lookupViewForEntity(entityFqn: string): ViewFact | undefined {
    let best = this.lookupByEntityFqn.get(entityFqn);
    for (const views of this.viewsById.values()) {
      for (const v of views) {
        if (!v.lookupComponentId) {
          continue;
        }
        const entity = this.rootEntityFqnForView(v.viewId);
        if (entity === entityFqn) {
          best = preferredLookupView(best, v);
        }
      }
    }
    if (best) {
      return best;
    }
    const entity = this.entityByFqn.get(entityFqn);
    if (entity) {
      const suffix = `${entity.entityName}.lookup`;
      for (const views of this.viewsById.values()) {
        for (const v of views) {
          if (v.viewId === suffix || v.viewId.endsWith('.lookup')) {
            if (v.entityHintFqn === entityFqn) {
              best = preferredLookupView(best, v);
            }
          }
        }
      }
    }
    return best;
  }
}

function normalizeRouteKey(route: string): string {
  let r = route.trim();
  if (r.startsWith('/')) {
    r = r.slice(1);
  }
  if (r.endsWith('/')) {
    r = r.slice(0, -1);
  }
  return r;
}

function buildRouteEntries(views: ViewFact[]): [string, ViewFact][] {
  const out: [string, ViewFact][] = [];
  const seen = new Set<string>();
  for (const view of views) {
    if (!view.route) {
      continue;
    }
    const key = normalizeRouteKey(view.route);
    if (!key || seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push([key, view]);
  }
  return out;
}