/**
 * Compute the cartesian product of named matrix axes.
 * @param {Record<string, any[]>} axes
 * @returns {Array<Record<string, any>>}
 */
export function cartesianAxes(axes) {
  const keys = Object.keys(axes).filter((k) => k !== 'exclude' && k !== 'include');
  if (keys.length === 0) return [{}];
  /** @type {Array<Record<string, any>>} */
  let combos = [{}];

  for (const key of keys) {
    const values = Array.isArray(axes[key]) ? axes[key] : [axes[key]];
    if (values.length === 0) return [];
    /** @type {Array<Record<string, any>>} */
    const next = [];
    for (const combo of combos) {
      for (const value of values) {
        next.push({ ...combo, [key]: value });
      }
    }
    combos = next;
  }
  return combos;
}
