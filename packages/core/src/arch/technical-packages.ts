/** Package path segments that must not become automatic business contexts (DESIGN §7.4). */
export const TECHNICAL_PACKAGE_SEGMENTS = new Set([
  'entity',
  'service',
  'view',
  'security',
  'repository',
  'common',
  'config',
  'dto',
  'screen',
]);