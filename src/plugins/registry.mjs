import { ValidationError } from '../errors.mjs';

/**
 * Lifecycle plugin registry supporting register, attach, and hook composition.
 */
export class PluginRegistry {
  constructor() {
    /** @type {Map<string, any>} */
    this.plugins = new Map();
  }

  /** @param {{ name: string, setup?: (ctx: any) => void, hooks?: Record<string, Function> }} plugin */
  register(plugin) {
    if (!plugin || typeof plugin.name !== 'string' || !plugin.name.trim()) {
      throw new ValidationError('Plugin must have a non-empty string name');
    }
    if (this.plugins.has(plugin.name)) {
      throw new ValidationError(`Plugin "${plugin.name}" is already registered`);
    }
    this.plugins.set(plugin.name, plugin);
    return this;
  }

  /** @param {string} name */
  get(name) {
    return this.plugins.get(name);
  }

  /** @param {string} name */
  unregister(name) {
    return this.plugins.delete(name);
  }

  /** @returns {string[]} */
  list() {
    return [...this.plugins.keys()];
  }

  /**
   * Setup all registered plugins against a scheduler instance.
   * @param {import('../runner/scheduler.mjs').Scheduler} scheduler
   * @param {Record<string, any>} [context]
   */
  applyTo(scheduler, context = {}) {
    for (const plugin of this.plugins.values()) {
      if (typeof plugin.setup === 'function') {
        plugin.setup({ scheduler, ...context });
      }
      if (plugin.hooks) {
        for (const [event, fn] of Object.entries(plugin.hooks)) {
          if (typeof fn === 'function') {
            scheduler.on(event, fn);
          }
        }
      }
    }
    return this;
  }
}
