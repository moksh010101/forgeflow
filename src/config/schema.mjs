import { ValidationError } from '../errors.mjs';
import { tryParseDuration } from '../utils/duration.mjs';

/**
 * Compute Levenshtein edit distance between two strings.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function levenshtein(a, b) {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;
  const prev = new Array(n + 1);
  const curr = new Array(n + 1);
  for (let j = 0; j <= n; j += 1) prev[j] = j;

  for (let i = 1; i <= m; i += 1) {
    curr[0] = i;
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= n; j += 1) prev[j] = curr[j];
  }
  return prev[n];
}

/**
 * Return the closest valid candidate key when edit distance is small enough.
 * @param {string} unknown
 * @param {string[]} candidates
 * @returns {string | undefined}
 */
export function suggestClosestKey(unknown, candidates) {
  let best;
  let bestDist = Infinity;
  for (const candidate of candidates) {
    const dist = levenshtein(unknown.toLowerCase(), candidate.toLowerCase());
    if (dist < bestDist) {
      bestDist = dist;
      best = candidate;
    }
  }
  const maxDist = Math.max(2, Math.floor(unknown.length / 2));
  return best && bestDist <= maxDist ? `did you mean "${best}"?` : undefined;
}
