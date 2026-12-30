import { randomBytes } from 'node:crypto';
import { mkdir, rename, rm, stat, writeFile, readFile, readdir } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { hashFile } from './hash.mjs';

/**
 * Write UTF-8 text atomically using a sibling temp file and rename.
 * @param {string} filePath
 * @param {string} content
 * @returns {Promise<void>}
 */
export async function atomicWriteText(filePath, content) {
  const dir = dirname(filePath);
  await mkdir(dir, { recursive: true });
  const temp = join(dir, `.${randomBytes(6).toString('hex')}.tmp`);
  try {
    await writeFile(temp, content, 'utf8');
    await rename(temp, filePath);
  } catch (err) {
    await rm(temp, { force: true }).catch(() => {});
    throw err;
  }
}

/**
 * Write formatted JSON atomically.
 * @param {string} filePath
 * @param {unknown} data
 * @param {number} [indent=2]
 * @returns {Promise<void>}
 */
export async function atomicWriteJson(filePath, data, indent = 2) {
  const serialized = `${JSON.stringify(data, null, indent)}\n`;
  await atomicWriteText(filePath, serialized);
}

/**
 * Read and parse a JSON file, returning fallback if the file does not exist.
 * @template T
 * @param {string} filePath
 * @param {T} fallback
 * @returns {Promise<T>}
 */
export async function readJsonOr(filePath, fallback) {
  try {
    const raw = await readFile(filePath, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return fallback;
    }
    throw err;
  }
}

/**
 * Return a file fingerprint containing size, mtimeMs, and optional SHA-256 digest.
 * @param {string} filePath
 * @param {{ includeHash?: boolean }} [options]
 * @returns {Promise<{ path: string, size: number, mtimeMs: number, hash?: string } | null>}
 */
export async function fingerprintFile(filePath, options = {}) {
  try {
    const st = await stat(filePath);
    if (!st.isFile()) return null;
    /** @type {{ path: string, size: number, mtimeMs: number, hash?: string }} */
    const info = {
      path: filePath,
      size: st.size,
      mtimeMs: st.mtimeMs,
    };
    if (options.includeHash) {
      info.hash = await hashFile(filePath);
    }
    return info;
  } catch (err) {
    if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

/**
 * Convert a glob pattern supporting `**`, `*`, `?`, and `[...]` into a RegExp.
 * @param {string} pattern
 * @returns {RegExp}
 */
export function globToRegExp(pattern) {
  const normalized = pattern.replace(/\\/g, '/').replace(/^\.\//, '');
  let re = '^';
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (ch === '*') {
      if (normalized[i + 1] === '*') {
        if (normalized[i + 2] === '/') {
          re += '(?:.*/)?';
          i += 2;
        } else {
          re += '.*';
          i += 1;
        }
      } else {
        re += '[^/]*';
      }
    } else if (ch === '?') {
      re += '[^/]';
    } else if (ch === '[') {
      const end = normalized.indexOf(']', i + 1);
      if (end === -1) {
        re += '\\[';
      } else {
        const cls = normalized.slice(i + 1, end).replace(/^!/, '^');
        re += `[${cls}]`;
        i = end;
      }
    } else if ('.+^${}()|[]\\'.includes(ch)) {
      re += `\\${ch}`;
    } else {
      re += ch;
    }
  }
  re += '$';
  return new RegExp(re);
}

/**
 * Test whether a relative path matches a glob pattern.
 * @param {string} candidate
 * @param {string} pattern
 * @returns {boolean}
 */
export function matchGlob(candidate, pattern) {
  return globToRegExp(pattern).test(candidate.replace(/\\/g, '/').replace(/^\.\//, ''));
}

const DEFAULT_IGNORES = ['node_modules', '.git', '.forgeflow-cache'];

/**
 * Walk a directory recursively yielding POSIX-style relative file paths.
 * @param {string} rootDir
 * @param {{ ignore?: string[] }} [options]
 * @returns {Promise<string[]>}
 */
export async function walkFiles(rootDir, options = {}) {
  const ignoreNames = new Set([...DEFAULT_IGNORES, ...(options.ignore ?? [])]);
  /** @type {string[]} */
  const results = [];

  /** @param {string} current */
  async function visit(current) {
    let entries;
    try {
      entries = await readdir(current, { withFileTypes: true });
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code === 'ENOENT') {
        return;
      }
      throw err;
    }
    for (const entry of entries) {
      if (ignoreNames.has(entry.name)) continue;
      const fullPath = join(current, entry.name);
      if (entry.isDirectory()) {
        await visit(fullPath);
      } else if (entry.isFile()) {
        const rel = relative(rootDir, fullPath).split(sep).join('/');
        results.push(rel);
      }
    }
  }

  await visit(rootDir);
  results.sort();
  return results;
}

/**
 * Expand one or more glob patterns (with optional `!` negation) against rootDir.
 * @param {string} rootDir
 * @param {string[]} patterns
 * @param {{ ignore?: string[] }} [options]
 * @returns {Promise<string[]>}
 */
export async function globFiles(rootDir, patterns, options = {}) {
  if (!patterns || patterns.length === 0) return [];
  const all = await walkFiles(rootDir, options);
  const positives = patterns.filter((p) => !p.startsWith('!'));
  const negatives = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
  if (positives.length === 0) return [];
  return all.filter(
    (rel) =>
      positives.some((p) => matchGlob(rel, p)) &&
      !negatives.some((p) => matchGlob(rel, p)),
  );
}

/**
 * Ensure a directory exists recursively.
 * @param {string} dirPath
 * @returns {Promise<string>}
 */
export async function ensureDir(dirPath) {
  await mkdir(dirPath, { recursive: true });
  return dirPath;
}

/**
 * Remove a file or directory if it exists without throwing on ENOENT.
 * @param {string} targetPath
 * @returns {Promise<void>}
 */
export async function safeRemove(targetPath) {
  await rm(targetPath, { recursive: true, force: true });
}

/**
 * Check whether a filesystem path exists.
 * @param {string} targetPath
 * @returns {Promise<boolean>}
 */
export async function pathExists(targetPath) {
  try {
    await stat(targetPath);
    return true;
  } catch {
    return false;
  }
}
