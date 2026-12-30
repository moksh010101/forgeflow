import { ValidationError } from '../errors.mjs';
import { PlainReporter } from './plain.mjs';
import { TreeReporter } from './tree.mjs';
import { JsonlReporter } from './jsonl.mjs';
import { TableReporter } from './table.mjs';
import { GhaReporter } from './gha.mjs';
import { HistogramReporter } from './histogram.mjs';

export { PlainReporter, TreeReporter, JsonlReporter, TableReporter, GhaReporter, HistogramReporter };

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
