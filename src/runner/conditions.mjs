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

/**
 * Parse tokenized condition into an AST supporting precedence:
 * `||` < `&&` < comparisons < unary `!` < primaries / calls / arrays.
 * @param {CondToken[]} tokens
 * @returns {any}
 */
export function parseConditionTokens(tokens) {
  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseOr() {
    let left = parseAnd();
    while (peek()?.type === 'op' && peek().value === '||') {
      consume();
      left = { kind: 'binary', op: '||', left, right: parseAnd() };
    }
    return left;
  }

  function parseAnd() {
    let left = parseComparison();
    while (peek()?.type === 'op' && peek().value === '&&') {
      consume();
      left = { kind: 'binary', op: '&&', left, right: parseComparison() };
    }
    return left;
  }

  function parseComparison() {
    let left = parseUnary();
    const cmpOps = ['==', '!=', '<', '<=', '>', '>=', 'in'];
    while (peek()?.type === 'op' && cmpOps.includes(peek().value)) {
      const op = consume().value;
      left = { kind: 'binary', op, left, right: parseUnary() };
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === 'op' && peek().value === '!') {
      consume();
      return { kind: 'unary', op: '!', operand: parseUnary() };
    }
    return parsePrimary();
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new ConfigError('Unexpected end of condition expression');
    if (tok.type === '(') {
      consume();
      const expr = parseOr();
      if (consume()?.type !== ')') {
        throw new ConfigError('Expected closing parenthesis in condition');
      }
      return expr;
    }
    if (tok.type === '[') {
      consume();
      const items = [];
      if (peek()?.type !== ']') {
        items.push(parseOr());
        while (peek()?.type === ',') {
          consume();
          items.push(parseOr());
        }
      }
      if (consume()?.type !== ']') {
        throw new ConfigError('Expected closing bracket in array literal');
      }
      return { kind: 'array', items };
    }
    if (tok.type === 'ident') {
      consume();
      if (peek()?.type === '(') {
        consume();
        const args = [];
        if (peek()?.type !== ')') {
          args.push(parseOr());
          while (peek()?.type === ',') {
            consume();
            args.push(parseOr());
          }
        }
        if (consume()?.type !== ')') {
          throw new ConfigError(`Expected closing paren for call "${tok.value}"`);
        }
        return { kind: 'call', name: tok.value, args };
      }
      return { kind: 'ident', name: tok.value };
    }
    if (['string', 'number', 'boolean', 'null'].includes(tok.type)) {
      consume();
      return { kind: 'literal', value: tok.value };
    }
    throw new ConfigError(`Unexpected token in condition: ${JSON.stringify(tok)}`);
  }

  const ast = parseOr();
  if (pos < tokens.length) {
    throw new ConfigError(`Unexpected trailing token in condition: ${JSON.stringify(tokens[pos])}`);
  }
  return ast;
}

/**
 * Apply comparison operators including equality, relational, and `in` membership.
 * @param {string} op
 * @param {any} left
 * @param {any} right
 * @returns {boolean}
 */
function applyComparison(op, left, right) {
  switch (op) {
    case '==':
      return left === right || String(left ?? '') === String(right ?? '');
    case '!=':
      return !(left === right || String(left ?? '') === String(right ?? ''));
    case '<':
      return Number(left) < Number(right);
    case '<=':
      return Number(left) <= Number(right);
    case '>':
      return Number(left) > Number(right);
    case '>=':
      return Number(left) >= Number(right);
    case 'in':
      if (Array.isArray(right)) return right.includes(left);
      if (typeof right === 'string') return right.includes(String(left));
      return false;
    default:
      throw new ConfigError(`Unknown comparison operator: "${op}"`);
  }
}

/**
 * Resolve a dotted identifier path against the condition context.
 * @param {string} name
 * @param {Record<string, any>} ctx
 * @returns {unknown}
 */
function lookupContext(name, ctx) {
  const parts = name.split('.');
  let cursor = ctx;
  for (const part of parts) {
    if (cursor === null || cursor === undefined || typeof cursor !== 'object') {
      return undefined;
    }
    cursor = cursor[part];
  }
  return cursor;
}

/**
 * Evaluate a parsed AST node against a context object and helper functions.
 * @param {any} node
 * @param {Record<string, any>} ctx
 * @param {Record<string, (...args: any[]) => any>} helpers
 * @returns {any}
 */
function evalAst(node, ctx, helpers) {
  switch (node.kind) {
    case 'literal':
      return node.value;
    case 'array':
      return node.items.map((item) => evalAst(item, ctx, helpers));
    case 'ident':
      return lookupContext(node.name, ctx);
    case 'unary':
      return !evalAst(node.operand, ctx, helpers);
    case 'binary': {
      if (node.op === '&&') return Boolean(evalAst(node.left, ctx, helpers)) && Boolean(evalAst(node.right, ctx, helpers));
      if (node.op === '||') return Boolean(evalAst(node.left, ctx, helpers)) || Boolean(evalAst(node.right, ctx, helpers));
      return applyComparison(node.op, evalAst(node.left, ctx, helpers), evalAst(node.right, ctx, helpers));
    }
    case 'call': {
      const fn = helpers[node.name];
      if (!fn) {
        throw new ConfigError(`Unknown condition function: "${node.name}"`);
      }
      const args = node.args.map((a) => evalAst(a, ctx, helpers));
      return fn(...args);
    }
    default:
      throw new ConfigError(`Unknown AST node kind: ${node.kind}`);
  }
}

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Create the default built-in helper functions available inside `if` guards.
 * @param {string} [cwd]
 * @returns {Record<string, (...args: any[]) => any>}
 */
export function defaultConditionHelpers(cwd = process.cwd()) {
  return {
    exists: (p) => (p ? existsSync(resolve(cwd, String(p))) : false),
    startsWith: (s, prefix) => String(s ?? '').startsWith(String(prefix ?? '')),
    endsWith: (s, suffix) => String(s ?? '').endsWith(String(suffix ?? '')),
    contains: (haystack, needle) => {
      if (Array.isArray(haystack)) return haystack.includes(needle);
      return String(haystack ?? '').includes(String(needle ?? ''));
    },
    empty: (v) => v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0),
  };
}

/**
 * Evaluate a boolean `if` guard expression string (or literal boolean).
 * @param {string | boolean | undefined} expr
 * @param {Record<string, any>} [ctx]
 * @param {{ cwd?: string, helpers?: Record<string, (...args: any[]) => any> }} [options]
 * @returns {boolean}
 */
export function evaluateCondition(expr, ctx = {}, options = {}) {
  if (expr === undefined || expr === null || expr === '') return true;
  if (typeof expr === 'boolean') return expr;
  const tokens = tokenizeCondition(String(expr));
  const ast = parseConditionTokens(tokens);
  const helpers = { ...defaultConditionHelpers(options.cwd), ...(options.helpers ?? {}) };
  return Boolean(evalAst(ast, ctx, helpers));
}
