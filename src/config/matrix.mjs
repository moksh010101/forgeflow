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

/**
 * Return true if every key/value pair in `rule` matches `combo`.
 * @param {Record<string, any>} combo
 * @param {Record<string, any>} rule
 * @returns {boolean}
 */
export function matchesMatrixRule(combo, rule) {
  return Object.entries(rule).every(([k, v]) => combo[k] === v);
}

/**
 * Filter matrix combinations by exclude rules.
 * @param {Array<Record<string, any>>} combos
 * @param {Array<Record<string, any>>} [excludes]
 * @returns {Array<Record<string, any>>}
 */
export function applyExcludes(combos, excludes = []) {
  if (!Array.isArray(excludes) || excludes.length === 0) return combos;
  return combos.filter((combo) => !excludes.some((rule) => matchesMatrixRule(combo, rule)));
}
