import { ConfigError } from '../errors.mjs';

/**
 * @typedef {{ type: string, value: any }} CondToken
 */

/**
 * Tokenize a boolean guard expression (e.g. `env.CI == 'true' && !dryRun`).
 * @param {string} input
 * @returns {CondToken[]}
 */
export function tokenizeCondition(input) {
  /** @type {CondToken[]} */
  const tokens = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }

    const two = input.slice(i, i + 2);
    if (['&&', '||', '==', '!=', '<=', '>='].includes(two)) {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }
    if (['!', '<', '>'].includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    if (ch === '(' || ch === ')' || ch === ',' || ch === '[' || ch === ']') {
      tokens.push({ type: ch, value: ch });
      i += 1;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote = ch;
      let str = '';
      i += 1;
      while (i < input.length && input[i] !== quote) {
        if (input[i] === '\\' && i + 1 < input.length) {
          i += 1;
          str += input[i];
        } else {
          str += input[i];
        }
        i += 1;
      }
      if (input[i] !== quote) {
        throw new ConfigError(`Unterminated string literal in condition: "${input}"`);
      }
      i += 1;
      tokens.push({ type: 'string', value: str });
      continue;
    }
    if (/\d/.test(ch) || (ch === '-' && /\d/.test(input[i + 1] ?? ''))) {
      let num = ch;
      i += 1;
      while (i < input.length && /[\d.]/.test(input[i])) {
        num += input[i];
        i += 1;
      }
      tokens.push({ type: 'number', value: Number(num) });
      continue;
    }
    if (/[a-zA-Z_$]/.test(ch)) {
      let ident = ch;
      i += 1;
      while (i < input.length && /[a-zA-Z0-9_$.-]/.test(input[i])) {
        ident += input[i];
        i += 1;
      }
      if (ident === 'true') tokens.push({ type: 'boolean', value: true });
      else if (ident === 'false') tokens.push({ type: 'boolean', value: false });
      else if (ident === 'null') tokens.push({ type: 'null', value: null });
      else if (ident === 'in') tokens.push({ type: 'op', value: 'in' });
      else tokens.push({ type: 'ident', value: ident });
      continue;
    }
    throw new ConfigError(`Unexpected character "${ch}" in condition: "${input}"`);
  }

  return tokens;
}
