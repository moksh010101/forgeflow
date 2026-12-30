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
    } else if (ch === '#') {
      return line.slice(0, i);
    }
  }
  return line;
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

/**
 * Parse a basic TOML-lite scalar value (string, boolean, number, null).
 * @param {string} raw
 * @param {string | undefined} file
 * @param {number} lineNo
 * @returns {unknown}
 */
function parseScalar(raw, file, lineNo) {
  const val = raw.trim();
  if (val === 'true') return true;
  if (val === 'false') return false;
  if (val === 'null') return null;

  if (val.startsWith('"') && val.endsWith('"') && val.length >= 2) {
    return unescapeBasicString(val.slice(1, -1));
  }
  if (val.startsWith("'") && val.endsWith("'") && val.length >= 2) {
    return val.slice(1, -1);
  }
  if (/^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?$/.test(val.replace(/_/g, ''))) {
    return Number(val.replace(/_/g, ''));
  }
  throw new ConfigError(`Unsupported TOML-lite value: ${val}`, { file, line: lineNo });
}

/** @param {string} str */
function unescapeBasicString(str) {
  return str
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '\r')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, '\\');
}

/**
 * Parse a TOML-lite/INI workflow configuration into a plain object.
 * @param {string} source
 * @param {string} [file]
 * @returns {Record<string, any>}
 */
export function parseTomlLite(source, file) {
  /** @type {Record<string, any>} */
  const root = {};
  /** @type {Record<string, any>} */
  let current = root;
  const lines = source.split(/\r?\n/);

  for (let i = 0; i < lines.length; i += 1) {
    const lineNo = i + 1;
    const cleaned = stripTomlComment(lines[i]).trim();
    if (!cleaned) continue;

    if (cleaned.startsWith('[') && cleaned.endsWith(']')) {
      const sectionName = cleaned.slice(1, -1).trim();
      if (!sectionName) {
        throw new ConfigError('Empty section header', { file, line: lineNo });
      }
      const parts = parseKeyPath(sectionName);
      let cursor = root;
      for (const part of parts) {
        if (!cursor[part] || typeof cursor[part] !== 'object' || Array.isArray(cursor[part])) {
          cursor[part] = {};
        }
        cursor = cursor[part];
      }
      current = cursor;
      continue;
    }

    const kv = splitKeyValue(cleaned);
    if (!kv) {
      throw new ConfigError(`Expected key = value pair, got: "${cleaned}"`, { file, line: lineNo });
    }
    const [rawKey, rawVal] = kv;
    const keyParts = parseKeyPath(rawKey);
    if (rawVal === '"""' || rawVal.startsWith('"""')) {
      const rest = rawVal.slice(3);
      if (rest.endsWith('"""') && rest.length >= 3) {
        setNested(current, keyParts, rest.slice(0, -3));
        continue;
      }
      const chunks = [];
      if (rest.length > 0) chunks.push(rest);
      let closed = false;
      while (i + 1 < lines.length) {
        i += 1;
        const nextLine = lines[i];
        const endIdx = nextLine.indexOf('"""');
        if (endIdx !== -1) {
          if (endIdx > 0) chunks.push(nextLine.slice(0, endIdx));
          closed = true;
          break;
        }
        chunks.push(nextLine);
      }
      if (!closed) {
        throw new ConfigError(`Unterminated multi-line string for key "${rawKey}"`, { file, line: lineNo });
      }
      setNested(current, keyParts, chunks.join('\n'));
      continue;
    }
    const parsedVal = parseValue(rawVal, file, lineNo);
    setNested(current, keyParts, parsedVal);
  }

  return root;
}

/**
 * Split a comma-separated list respecting nested brackets, braces, and quotes.
 * @param {string} inner
 * @returns {string[]}
 */
function splitTopLevel(inner) {
  const items = [];
  let buf = '';
  let depth = 0;
  let quote = null;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote) {
      buf += ch;
      if (ch === '\\' && quote === '"') {
        i += 1;
        if (i < inner.length) buf += inner[i];
        continue;
      }
      if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      buf += ch;
    } else if (ch === '[' || ch === '{') {
      depth += 1;
      buf += ch;
    } else if (ch === ']' || ch === '}') {
      depth -= 1;
      buf += ch;
    } else if (ch === ',' && depth === 0) {
      if (buf.trim()) items.push(buf.trim());
      buf = '';
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) items.push(buf.trim());
  return items;
}

/**
 * Parse a TOML-lite value supporting scalars, inline arrays, and inline tables.
 * @param {string} raw
 * @param {string | undefined} file
 * @param {number} lineNo
 * @returns {unknown}
 */
function parseValue(raw, file, lineNo) {
  const val = raw.trim();
  if (val.startsWith('[') && val.endsWith(']')) {
    const inner = val.slice(1, -1).trim();
    if (!inner) return [];
    return splitTopLevel(inner).map((item) => parseValue(item, file, lineNo));
  }
  if (val.startsWith('{') && val.endsWith('}')) {
    const inner = val.slice(1, -1).trim();
    /** @type {Record<string, unknown>} */
    const table = {};
    if (!inner) return table;
    for (const pair of splitTopLevel(inner)) {
      const kv = splitKeyValue(pair);
      if (!kv) {
        throw new ConfigError(`Invalid inline table entry: "${pair}"`, { file, line: lineNo });
      }
      setNested(table, parseKeyPath(kv[0]), parseValue(kv[1], file, lineNo));
    }
    return table;
  }
  return parseScalar(val, file, lineNo);
}

/**
 * Parse workflow configuration automatically selecting JSON or TOML-lite.
 * @param {string} source
 * @param {string} [file]
 * @returns {Record<string, any>}
 */
export function parseWorkflowConfig(source, file) {
  const ext = file ? extname(file).toLowerCase() : '';
  if (ext === '.json') {
    return parseJsonWorkflow(source, file);
  }
  if (ext === '.toml' || ext === '.ini' || ext === '.ff') {
    return parseTomlLite(source, file);
  }
  const trimmed = source.trimStart();
  if (trimmed.startsWith('{')) {
    return parseJsonWorkflow(source, file);
  }
  return parseTomlLite(source, file);
}
