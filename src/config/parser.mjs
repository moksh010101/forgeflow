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
