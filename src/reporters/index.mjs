import { ValidationError } from '../errors.mjs';
import { PlainReporter } from './plain.mjs';
import { TreeReporter } from './tree.mjs';
import { JsonlReporter } from './jsonl.mjs';
import { TableReporter } from './table.mjs';
import { GhaReporter } from './gha.mjs';
import { HistogramReporter } from './histogram.mjs';

export { PlainReporter, STATUS_SYMBOLS, colorizeStatus } from './plain.mjs';
export { TreeReporter } from './tree.mjs';
export { JsonlReporter } from './jsonl.mjs';
export { TableReporter } from './table.mjs';
export { GhaReporter } from './gha.mjs';
export { HistogramReporter } from './histogram.mjs';

export const REPORTER_NAMES = ['plain', 'tree', 'jsonl', 'table', 'gha', 'histogram'];

/**
 * Instantiate a built-in reporter by name.
 * @param {string} name
 * @param {Record<string, any>} [options]
 */
export function createReporter(name = 'plain', options = {}) {
  switch (name) {
    case 'plain':
      return new PlainReporter(options);
    case 'tree':
      return new TreeReporter(options);
    case 'jsonl':
      return new JsonlReporter(options);
    case 'table':
      return new TableReporter(options);
    case 'gha':
      return new GhaReporter(options);
    case 'histogram':
      return new HistogramReporter(options);
    default:
      throw new ValidationError(`Unknown reporter "${name}". Expected one of: ${REPORTER_NAMES.join(', ')}`);
  }
}
