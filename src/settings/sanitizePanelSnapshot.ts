import { isEnvironmentId } from '../scene/EnvironmentId.ts';

const optionalRuntimeFields = new Set(['cameraPose', 'mouseSensitivity', 'projectileAim', 'swimAppearance']);
const sceneWithoutHeadlamp = (id: string): boolean => isEnvironmentId(id) && id !== 'cave';

/** Inspect values before JSON serialization turns non-finite numbers into null. */
export function sanitizePanelSnapshot(value: unknown, fallback?: unknown): { value: unknown; issues: string[] } {
  const issues: string[] = [];
  function visit(current: unknown, previous: unknown, path: string[]): unknown {
    const [section, group, scene, field] = path;
    const sceneField = section === 'runtime' && group === 'scenes' && path.length === 4;
    if (current === null && sceneField && field === 'headlamp' && sceneWithoutHeadlamp(scene!)) return null;
    if (section === 'runtime' && group === 'cameraPose' && path.length === 2 && current && typeof current === 'object') {
      const count = issues.length;
      const pose = Object.fromEntries(Object.entries(current).map(([key, child]) => [key, visit(child, undefined, [...path, key])]));
      return issues.length === count ? pose : previous;
    }
    if (current === null || current === undefined || (typeof current === 'number' && !Number.isFinite(current))) {
      issues.push(`${path.join('.') || 'profile'} (${String(current)})`);
      if (previous !== undefined) return previous;
      if (section === 'runtime' && path.length === 2 && optionalRuntimeFields.has(group!)) return undefined;
      return current;
    }
    if (Array.isArray(current)) {
      const count = issues.length;
      const items = Array.from(current, (child, index) => visit(child, undefined, [...path, String(index)]));
      return issues.length === count || !Array.isArray(previous) ? items : previous;
    }
    if (typeof current === 'object') {
      const prior = previous && typeof previous === 'object' && !Array.isArray(previous) ? previous as Record<string, unknown> : {};
      const entries = Object.entries(current).flatMap(([key, child]) => {
        const fixed = visit(child, Object.hasOwn(prior, key) ? prior[key] : undefined, [...path, key]);
        const optional = section === 'runtime' && path.length === 1 && optionalRuntimeFields.has(key) ||
          section === 'runtime' && group === 'scenes' && path.length === 3 && key === 'terrain' && scene !== 'terrain';
        return fixed === undefined && optional ? [] : [[key, fixed]];
      });
      return Object.fromEntries(entries);
    }
    return current;
  }
  return { value: visit(value, fallback, []), issues };
}
