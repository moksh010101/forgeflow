import { join } from 'node:path';
import { globFiles, pathExists } from '../utils/fs.mjs';
import { hashComposite, hashEnvSubset, hashFile, hashJson } from '../utils/hash.mjs';

/**
 * Collect deterministic SHA-256 digests for all files matching a task's input globs.
 * @param {string} cwd
 * @param {string[]} patterns
 * @returns {Promise<Array<{ path: string, hash: string }>>}
 */
export async function collectInputDigests(cwd, patterns) {
  if (!patterns || patterns.length === 0) return [];
  const files = await globFiles(cwd, patterns);
  /** @type {Array<{ path: string, hash: string }>} */
  const digests = [];
  for (const rel of files) {
    const digest = await hashFile(join(cwd, rel));
    digests.push({ path: rel, hash: digest });
  }
  digests.sort((a, b) => a.path.localeCompare(b.path));
  return digests;
}
