/**
 * Lightweight async-friendly event emitter with wildcard and once listeners.
 */
export class EventEmitter {
  constructor() {
    /** @type {Map<string, Array<{ fn: Function, once: boolean }>>} */
    this._listeners = new Map();
  }

  /**
   * Register an event listener. Returns an unsubscribe function.
   * @param {string} event
   * @param {(...args: any[]) => unknown} fn
   * @returns {() => void}
   */
  on(event, fn) {
    let list = this._listeners.get(event);
    if (!list) {
      list = [];
      this._listeners.set(event, list);
    }
    const entry = { fn, once: false };
    list.push(entry);
    return () => this.off(event, fn);
  }

  /**
   * Register a one-time listener invoked at most once.
   * @param {string} event
   * @param {(...args: any[]) => unknown} fn
   * @returns {() => void}
   */
  once(event, fn) {
    let list = this._listeners.get(event);
    if (!list) {
      list = [];
      this._listeners.set(event, list);
    }
    const entry = { fn, once: true };
    list.push(entry);
    return () => this.off(event, fn);
  }

  /**
   * Remove a previously registered listener.
   * @param {string} event
   * @param {(...args: any[]) => unknown} fn
   */
  off(event, fn) {
    const list = this._listeners.get(event);
    if (!list) return;
    const filtered = list.filter((entry) => entry.fn !== fn);
    if (filtered.length === 0) {
      this._listeners.delete(event);
    } else {
      this._listeners.set(event, filtered);
    }
  }

  /**
   * Emit an event synchronously (fire-and-forget for async listeners).
   * @param {string} event
   * @param {...any} args
   * @returns {boolean}
   */
  emit(event, ...args) {
    const matched = this._collectMatching(event);
    if (matched.length === 0) return false;
    for (const { key, entry } of matched) {
      if (entry.once) this.off(key, entry.fn);
      entry.fn(...args);
    }
    return true;
  }

  /**
   * Emit an event and await all async listeners sequentially.
   * @param {string} event
   * @param {...any} args
   * @returns {Promise<boolean>}
   */
  async emitAsync(event, ...args) {
    const matched = this._collectMatching(event);
    if (matched.length === 0) return false;
    for (const { key, entry } of matched) {
      if (entry.once) this.off(key, entry.fn);
      await entry.fn(...args);
    }
    return true;
  }

  /**
   * Return the number of listeners registered for a given pattern (or total if omitted).
   * @param {string} [event]
   * @returns {number}
   */
  listenerCount(event) {
    if (event !== undefined) {
      return this._listeners.get(event)?.length ?? 0;
    }
    let total = 0;
    for (const list of this._listeners.values()) total += list.length;
    return total;
  }

  /**
   * Remove all listeners for an event, or all listeners entirely.
   * @param {string} [event]
   */
  removeAllListeners(event) {
    if (event !== undefined) {
      this._listeners.delete(event);
    } else {
      this._listeners.clear();
    }
  }

  /**
   * Wait for the next occurrence of an event.
   * @param {string} event
   * @param {{ timeoutMs?: number }} [options]
   * @returns {Promise<any[]>}
   */
  waitFor(event, options = {}) {
    return new Promise((resolve, reject) => {
      /** @type {ReturnType<typeof setTimeout> | undefined} */
      let timer;
      const off = this.once(event, (...args) => {
        if (timer) clearTimeout(timer);
        resolve(args);
      });
      if (options.timeoutMs !== undefined && options.timeoutMs > 0) {
        timer = setTimeout(() => {
          off();
          reject(new Error(`Timed out waiting for event "${event}" after ${options.timeoutMs}ms`));
        }, options.timeoutMs);
        timer.unref?.();
      }
    });
  }

  /**
   * Collect listeners matching an event name.
   * @param {string} event
   * @returns {Array<{ key: string, entry: { fn: Function, once: boolean } }>}
   */
  _collectMatching(event) {
    /** @type {Array<{ key: string, entry: { fn: Function, once: boolean } }>} */
    const out = [];
    for (const [pattern, list] of this._listeners.entries()) {
      if (pattern === event || matchesWildcard(pattern, event)) {
        for (const entry of list) {
          out.push({ key: pattern, entry });
        }
      }
    }
    return out;
  }
}

/**
 * Check if an event pattern (supporting `*` wildcard) matches an event name.
 * @param {string} pattern
 * @param {string} event
 * @returns {boolean}
 */
function matchesWildcard(pattern, event) {
  if (pattern === '*') return true;
  if (!pattern.includes('*')) return false;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(event);
}
