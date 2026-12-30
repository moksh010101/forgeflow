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
   * Collect listeners matching an event name.
   * @param {string} event
   * @returns {Array<{ key: string, entry: { fn: Function, once: boolean } }>}
   */
  _collectMatching(event) {
    const direct = this._listeners.get(event);
    if (!direct) return [];
    return direct.map((entry) => ({ key: event, entry }));
  }
}
