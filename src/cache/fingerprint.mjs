import { stat } from 'node:fs/promises';
import { join } from 'node:path';
import { globFiles, pathExists } from '../utils/fs.mjs';
import { hashComposite, hashEnvSubset, hashFile, hashJson } from '../utils/hash.mjs';

/** @type {Map<string, { size: number, mtimeMs: number, hash: string }>} */
const _fileDigestCache = new Map();

/**
 * Hash a file using an in-memory mtime+size memo cache to avoid re-reading unchanged files.
 * @param {string} fullPath
 * @returns {Promise<string>}
 */
async function hashFileCached(fullPath) {
  const st = await stat(fullPath);
  const cached = _fileDigestCache.get(fullPath);
  if (cached && cached.size === st.size && cached.mtimeMs === st.mtimeMs) {
    return cached.hash;
  }
  const hash = await hashFile(fullPath);
  _fileDigestCache.set(fullPath, { size: st.size, mtimeMs: st.mtimeMs, hash });
  return hash;
}

/**
 * Clear the in-memory file digest cache.
 */
export function clearDigestCache() {
  _fileDigestCache.clear();
}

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
    const digest = await hashFileCached(join(cwd, rel));
    digests.push({ path: rel, hash: digest });
  }
  digests.sort((a, b) => a.path.localeCompare(b.path));
  return digests;
}

/**
 * Build deterministic component hashes for a task execution.
 * @param {Record<string, any>} task
 * @param {{ cwd: string, env?: Record<string, string | undefined>, depHashes?: Record<string, string> }} ctx
 * @returns {Promise<{
 *   key: string,
 *   components: {
 *     cmd: string,
 *     inputs: string,
 *     env: string,
 *     deps: string,
 *     platform: string,
 *     outputs: string
 *   },
 *   files: Array<{ path: string, hash: string }>
 * }>}
 */
export async function computeTaskFingerprint(task, ctx) {
  const files = await collectInputDigests(ctx.cwd, task.inputs ?? []);
  const cmdHash = hashJson(task.cmd ?? task.run?.toString() ?? '');
  const inputsHash = hashJson(files);
  const envKeys = Object.keys(task.env ?? {});
  const mergedEnv = { ...(ctx.env ?? {}), ...(task.env ?? {}) };
  const envHash = hashEnvSubset(mergedEnv, envKeys);
  const depsHash = hashJson(ctx.depHashes ?? {});
  const platformHash = hashJson({ node: process.version, platform: process.platform, arch: process.arch });
  const outputsHash = hashJson([...(task.outputs ?? [])].sort());

  const key = hashComposite([
    ['cmd', cmdHash],
    ['inputs', inputsHash],
    ['env', envHash],
    ['deps', depsHash],
    ['platform', platformHash],
    ['outputs', outputsHash],
  ]);

  return {
    key,
    components: {
      cmd: cmdHash,
      inputs: inputsHash,
      env: envHash,
      deps: depsHash,
      platform: platformHash,
      outputs: outputsHash,
    },
    files,
  };
}

/**
 * Explain which fingerprint components changed between a previous and current fingerprint.
 * @param {{ components: Record<string, string> } | null} previous
 * @param {{ components: Record<string, string> }} current
 * @returns {string[]}
 */
export function explainFingerprintDiff(previous, current) {
  if (!previous || !previous.components) {
    return ['no previous cache entry'];
  }
  const reasons = [];
  for (const [name, currVal] of Object.entries(current.components)) {
    const prevVal = previous.components[name];
    if (prevVal !== currVal) {
      reasons.push(`${name} changed`);
    }
  }
  return reasons;
}

/**
 * Check whether all declared output files exist relative to cwd.
 * @param {string} cwd
 * @param {string[]} outputs
 * @returns {Promise<{ allExist: boolean, missing: string[] }>}
 */
export async function checkOutputsExist(cwd, outputs = []) {
  const missing = [];
  for (const rel of outputs) {
    if (!(await pathExists(join(cwd, rel)))) {
      missing.push(rel);
    }
  }
  return { allExist: missing.length === 0, missing };
}

/**
 * Determine whether a task is up-to-date relative to a CacheStore.
 * @param {import('./store.mjs').CacheStore} store
 * @param {string} taskId
 * @param {Record<string, any>} task
 * @param {{ cwd: string, env?: Record<string, string | undefined>, depHashes?: Record<string, string> }} ctx
 * @returns {Promise<{ upToDate: boolean, key: string, reasons: string[], fingerprint: any }>}
 */
export async function isTaskUpToDate(store, taskId, task, ctx) {
  const fingerprint = await computeTaskFingerprint(task, ctx);
  const cached = await store.get(fingerprint.key);
  if (!cached) {
    return {
      upToDate: false,
      key: fingerprint.key,
      reasons: [`cache miss for "${taskId}"`],
      fingerprint,
    };
  }
  const outCheck = await checkOutputsExist(ctx.cwd, task.outputs ?? []);
  if (!outCheck.allExist) {
    return {
      upToDate: false,
      key: fingerprint.key,
      reasons: [`missing outputs: ${outCheck.missing.join(', ')}`],
      fingerprint,
    };
  }
  return { upToDate: true, key: fingerprint.key, reasons: [], fingerprint };
}
