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
