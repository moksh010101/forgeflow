/**
 * @typedef {Object} ErrorOptions
 * @property {string} [code]
 * @property {Record<string, unknown>} [context]
 * @property {string} [suggestion]
 * @property {unknown} [cause]
 */

/**
 * Base error class for all forgeflow errors.
 */
export class ForgeFlowError extends Error {
  /**
   * @param {string} message
   * @param {ErrorOptions} [options]
   */
  constructor(message, options = {}) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    /** @type {string} */
    this.code = options.code ?? 'FORGEFLOW_ERROR';
    /** @type {Record<string, unknown>} */
    this.context = options.context ? { ...options.context } : {};
    /** @type {string | undefined} */
    this.suggestion = options.suggestion;
  }

  /**
   * Serialize the error into a plain JSON-friendly object.
   * @returns {Record<string, unknown>}
   */
  toJSON() {
    /** @type {Record<string, unknown>} */
    const out = {
      name: this.name,
      code: this.code,
      message: this.message,
    };
    if (Object.keys(this.context).length > 0) {
      out.context = this.context;
    }
    if (this.suggestion) {
      out.suggestion = this.suggestion;
    }
    if (this.cause instanceof Error) {
      out.cause = {
        name: this.cause.name,
        message: this.cause.message,
      };
    } else if (this.cause !== undefined) {
      out.cause = String(this.cause);
    }
    return out;
  }
}

/**
 * Error raised when parsing or loading workflow configuration fails.
 */
export class ConfigError extends ForgeFlowError {
  /**
   * @param {string} message
   * @param {ErrorOptions & { file?: string, line?: number, column?: number }} [options]
   */
  constructor(message, options = {}) {
    const context = { ...options.context };
    if (options.file !== undefined) context.file = options.file;
    if (options.line !== undefined) context.line = options.line;
    if (options.column !== undefined) context.column = options.column;
    super(message, { ...options, code: options.code ?? 'CONFIG_ERROR', context });
    this.file = options.file;
    this.line = options.line;
    this.column = options.column;
  }
}

/**
 * Error raised for invalid graph structure or missing nodes/edges.
 */
export class GraphError extends ForgeFlowError {
  /**
   * @param {string} message
   * @param {ErrorOptions} [options]
   */
  constructor(message, options = {}) {
    super(message, { ...options, code: options.code ?? 'GRAPH_ERROR' });
  }
}

/**
 * Error raised when a dependency cycle is detected in a DAG.
 */
export class CycleError extends GraphError {
  /**
   * @param {string[]} cycle
   * @param {ErrorOptions} [options]
   */
  constructor(cycle, options = {}) {
    const trace = cycle.join(' -> ');
    super(`Dependency cycle detected: ${trace}`, {
      ...options,
      code: options.code ?? 'CYCLE_ERROR',
      context: { ...options.context, cycle: [...cycle] },
      suggestion: options.suggestion ?? 'Remove one of the dependencies in the cycle to restore a DAG.',
    });
    /** @type {string[]} */
    this.cycle = [...cycle];
  }
}
