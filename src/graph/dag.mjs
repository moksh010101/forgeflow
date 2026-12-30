import { GraphError } from '../errors.mjs';

/**
 * Directed graph structure used to represent forgeflow task dependencies.
 * Edges are stored as `from -> to`, meaning `from` must run before `to`.
 * @template [T=Record<string, unknown>]
 */
export class DirectedGraph {
  constructor() {
    /** @type {Map<string, T>} */
    this._nodes = new Map();
    /** @type {Map<string, Set<string>>} */
    this._outgoing = new Map();
    /** @type {Map<string, Set<string>>} */
    this._incoming = new Map();
  }

  /**
   * Add a node to the graph. Throws if it already exists unless `overwrite` is true.
   * @param {string} id
   * @param {T} [data]
   * @param {{ overwrite?: boolean }} [options]
   * @returns {this}
   */
  addNode(id, data = /** @type {T} */ ({}), options = {}) {
    if (!id || typeof id !== 'string') {
      throw new GraphError('Node id must be a non-empty string');
    }
    if (this._nodes.has(id) && !options.overwrite) {
      throw new GraphError(`Duplicate node id: "${id}"`);
    }
    this._nodes.set(id, data);
    if (!this._outgoing.has(id)) this._outgoing.set(id, new Set());
    if (!this._incoming.has(id)) this._incoming.set(id, new Set());
    return this;
  }

  /**
   * Retrieve node metadata by id.
   * @param {string} id
   * @returns {T | undefined}
   */
  getNode(id) {
    return this._nodes.get(id);
  }

  /**
   * Check whether a node exists.
   * @param {string} id
   * @returns {boolean}
   */
  hasNode(id) {
    return this._nodes.has(id);
  }

  /**
   * Remove a node and all incident edges.
   * @param {string} id
   * @returns {boolean}
   */
  removeNode(id) {
    if (!this._nodes.has(id)) return false;
    for (const next of this._outgoing.get(id) ?? []) {
      this._incoming.get(next)?.delete(id);
    }
    for (const prev of this._incoming.get(id) ?? []) {
      this._outgoing.get(prev)?.delete(id);
    }
    this._outgoing.delete(id);
    this._incoming.delete(id);
    this._nodes.delete(id);
    return true;
  }

  /**
   * List all node ids in insertion order.
   * @returns {string[]}
   */
  nodes() {
    return [...this._nodes.keys()];
  }
}
