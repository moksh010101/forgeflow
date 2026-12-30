import { ConfigError } from '../errors.mjs';

/**
 * Tokenize a string containing literal text, escaped `\${...}`, and `${expr}` placeholders.
 * @param {string} input
 * @returns {Array<{ type: 'text' | 'expr', value: string }>}
 */
export function tokenizeTemplate(input) {
  /** @type {Array<{ type: 'text' | 'expr', value: string }>} */
  const tokens = [];
  let text = '';
  let i = 0;

  while (i < input.length) {
    if (input[i] === '\\' && input[i + 1] === '$' && input[i + 2] === '{') {
      text += '${';
      i += 3;
      continue;
    }
    if (input[i] === '$' && input[i + 1] === '{') {
      if (text) {
        tokens.push({ type: 'text', value: text });
        text = '';
      }
      let depth = 1;
      let j = i + 2;
      while (j < input.length && depth > 0) {
        if (input[j] === '$' && input[j + 1] === '{') {
          depth += 1;
          j += 2;
          continue;
        }
        if (input[j] === '}') {
          depth -= 1;
          if (depth === 0) break;
        }
        j += 1;
      }
      if (depth !== 0) {
        throw new ConfigError(`Unclosed interpolation expression in "${input}"`);
      }
      tokens.push({ type: 'expr', value: input.slice(i + 2, j).trim() });
      i = j + 1;
      continue;
    }
    text += input[i];
    i += 1;
  }

  if (text) tokens.push({ type: 'text', value: text });
  return tokens;
}
