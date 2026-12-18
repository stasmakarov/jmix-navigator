import type { ParsedConfigDocument } from './types.js';

const ACTIVATE_ON_PROFILE = 'spring.config.activate.on-profile';
const ACTIVATE_ON_CLOUD = 'spring.config.activate.on-cloud-platform';

/**
 * Move `spring.config.activate.*` out of a properties document's property list
 * into the document activation fields (YAML does the same in its parser).
 */
export function extractActivationProperties(doc: ParsedConfigDocument): void {
  const kept = [];
  for (const prop of doc.properties) {
    if (prop.key === ACTIVATE_ON_PROFILE) {
      const v = prop.rawValue.trim();
      if (v) {
        doc.onProfile = v;
      }
      continue;
    }
    if (prop.key === ACTIVATE_ON_CLOUD) {
      const v = prop.rawValue.trim();
      if (v) {
        doc.onCloudPlatform = v;
      }
      continue;
    }
    kept.push(prop);
  }
  doc.properties = kept;
}
