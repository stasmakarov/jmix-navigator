/** Classpath Liquibase includes shipped inside Jmix framework JARs (not project files). */
export function isFrameworkLiquibaseInclude(includePath: string): boolean {
  const normalized = includePath.trim().replace(/^\/+/, '').replace(/\\/g, '/');
  return normalized.startsWith('io/jmix/') || normalized.startsWith('io.jmix/');
}