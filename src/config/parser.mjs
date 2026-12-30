import { extname } from 'node:path';
import { ConfigError } from '../errors.mjs';

/**
 * Parse a JSON workflow string with line/column-aware syntax error reporting.
 * @param {string} source
 * @param {string} [file]
 * @returns {Record<string, any>}
 */
export function parseJsonWorkflow(source, file) {
  try {
    const parsed = JSON.parse(source);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new ConfigError('Workflow root must be a JSON object', { file });
    }
    return parsed;
  } catch (err) {
    if (err instanceof ConfigError) throw err;
    const msg = err instanceof Error ? err.message : String(err);
    const posMatch = /position\s+(\d+)/i.exec(msg);
    let line;
    let column;
    if (posMatch) {
      const offset = Number(posMatch[1]);
      const upTo = source.slice(0, offset);
      const lines = upTo.split(/\r?\n/);
      line = lines.length;
      column = lines[lines.length - 1].length + 1;
    }
    throw new ConfigError(`Invalid JSON workflow: ${msg}`, { file, line, column, cause: err });
  }
}

/**
 * Strip `#` comments from a single TOML-lite line.
 * @param {string} line
 * @returns {string}
 */
export function stripTomlComment(line) {
  const hashIdx = line.indexOf('#');
  return hashIdx === -1 ? line : line.slice(0, hashIdx);
}

/**
 * Split a line into key and raw value at the first `=` outside quotes.
 * @param {string} line
 * @returns {[string, string] | null}
 */
export function splitKeyValue(line) {
  let quote = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote) {
      if (ch === '\\' && quote === '"') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '=') {
      return [line.slice(0, i).trim(), line.slice(i + 1).trim()];
    }
  }
  return null;
}

/**
 * Assign a value at a dotted key path inside an object.
 * @param {Record<string, any>} target
 * @param {string[]} pathParts
 * @param {unknown} value
 */
function setNested(target, pathParts, value) {
  let cursor = target;
  for (let i = 0; i < pathParts.length - 1; i += 1) {
    const key = pathParts[i];
    if (cursor[key] === undefined || typeof cursor[key] !== 'object' || Array.isArray(cursor[key])) {
      cursor[key] = {};
    }
    cursor = cursor[key];
  }
  cursor[pathParts[pathParts.length - 1]] = value;
}

/**
 * Parse a dotted key string (e.g. `tasks."build:ui".env.NODE_ENV`) into segments.
 * @param {string} raw
 * @returns {string[]}
 */
export function parseKeyPath(raw) {
  const parts = [];
  let current = '';
  let quote = null;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === '.') {
      if (current.trim()) parts.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
