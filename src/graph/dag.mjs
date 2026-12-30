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
   * Merge metadata fields into an existing node.
   * @param {string} id
   * @param {Partial<T>} patch
   * @returns {this}
   */
  updateNode(id, patch) {
    if (!this._nodes.has(id)) {
      throw new GraphError(`Unknown node: "${id}"`);
    }
    const existing = this._nodes.get(id);
    if (existing && typeof existing === 'object') {
      this._nodes.set(id, /** @type {T} */ ({ ...existing, ...patch }));
    } else {
      this._nodes.set(id, /** @type {T} */ (patch));
    }
    return this;
  }

  /**
   * Compare graph topology (node ids and directed edges) for equality.
   * @param {DirectedGraph<any>} other
   * @returns {boolean}
   */
  equalsTopology(other) {
    if (this.size !== other.size || this.edgeCount !== other.edgeCount) return false;
    for (const id of this.nodes()) {
      if (!other.hasNode(id)) return false;
    }
    for (const [from, to] of this.edges()) {
      if (!other.hasEdge(from, to)) return false;
    }
    return true;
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
   * Add a directed edge `from -> to` (dependency `from` must finish before `to`).
   * @param {string} from
   * @param {string} to
   * @returns {this}
   */
  addEdge(from, to) {
    if (!this._nodes.has(from)) {
      throw new GraphError(`Unknown source node: "${from}"`);
    }
    if (!this._nodes.has(to)) {
      throw new GraphError(`Unknown target node: "${to}"`);
    }
    if (from === to) {
      throw new GraphError(`Self-loop is not allowed on node "${from}"`);
    }
    this._outgoing.get(from)?.add(to);
    this._incoming.get(to)?.add(from);
    return this;
  }

  /**
   * Remove a directed edge if present.
   * @param {string} from
   * @param {string} to
   * @returns {boolean}
   */
  removeEdge(from, to) {
    const removedOut = this._outgoing.get(from)?.delete(to) ?? false;
    const removedIn = this._incoming.get(to)?.delete(from) ?? false;
    return removedOut || removedIn;
  }

  /**
   * Check whether edge `from -> to` exists.
   * @param {string} from
   * @param {string} to
   * @returns {boolean}
   */
  hasEdge(from, to) {
    return this._outgoing.get(from)?.has(to) ?? false;
  }

  /**
   * Return all edges as `[from, to]` tuples.
   * @returns {Array<[string, string]>}
   */
  edges() {
    /** @type {Array<[string, string]>} */
    const list = [];
    for (const [from, targets] of this._outgoing.entries()) {
      for (const to of targets) {
        list.push([from, to]);
      }
    }
    return list;
  }

  /**
   * Return direct predecessors (dependencies) of a node.
   * @param {string} id
   * @returns {string[]}
   */
  predecessors(id) {
    if (!this._nodes.has(id)) {
      throw new GraphError(`Unknown node: "${id}"`);
    }
    return [...(this._incoming.get(id) ?? [])];
  }

  /**
   * Return direct successors (dependents) of a node.
   * @param {string} id
   * @returns {string[]}
   */
  successors(id) {
    if (!this._nodes.has(id)) {
      throw new GraphError(`Unknown node: "${id}"`);
    }
    return [...(this._outgoing.get(id) ?? [])];
  }

  /**
   * Return the number of incoming edges for a node.
   * @param {string} id
   * @returns {number}
   */
  inDegree(id) {
    if (!this._nodes.has(id)) {
      throw new GraphError(`Unknown node: "${id}"`);
    }
    return this._incoming.get(id)?.size ?? 0;
  }

  /**
   * Return the number of outgoing edges for a node.
   * @param {string} id
   * @returns {number}
   */
  outDegree(id) {
    if (!this._nodes.has(id)) {
      throw new GraphError(`Unknown node: "${id}"`);
    }
    return this._outgoing.get(id)?.size ?? 0;
  }

  /**
   * List all node ids in insertion order.
   * @returns {string[]}
   */
  nodes() {
    return [...this._nodes.keys()];
  }

  /**
   * Return all root nodes (in-degree === 0), sorted deterministically.
   * @returns {string[]}
   */
  roots() {
    return this.nodes().filter((id) => (this._incoming.get(id)?.size ?? 0) === 0).sort();
  }

  /**
   * Return all leaf nodes (out-degree === 0), sorted deterministically.
   * @returns {string[]}
   */
  leaves() {
    return this.nodes().filter((id) => (this._outgoing.get(id)?.size ?? 0) === 0).sort();
  }

  /** @returns {number} */
  get size() {
    return this._nodes.size;
  }

  /** @returns {number} */
  get edgeCount() {
    let count = 0;
    for (const set of this._outgoing.values()) count += set.size;
    return count;
  }

  /**
   * Create a shallow clone of the graph structure and node references.
   * @returns {DirectedGraph<T>}
   */
  clone() {
    /** @type {DirectedGraph<T>} */
    const copy = new DirectedGraph();
    for (const [id, data] of this._nodes.entries()) {
      copy.addNode(id, data);
    }
    for (const [from, to] of this.edges()) {
      copy.addEdge(from, to);
    }
    return copy;
  }

  /**
   * Serialize the graph to a deterministic adjacency JSON structure.
   * @returns {{ nodes: Array<{ id: string, deps: string[], data: T }>, edges: Array<[string, string]> }}
   */
  toJSON() {
    const ids = this.nodes().sort();
    return {
      nodes: ids.map((id) => ({
        id,
        deps: this.predecessors(id).sort(),
        data: /** @type {T} */ (this._nodes.get(id)),
      })),
      edges: this.edges().sort((a, b) => a[0].localeCompare(b[0]) || a[1].localeCompare(b[1])),
    };
  }

  /**
   * Build a DirectedGraph from a map of task definitions containing optional `deps` arrays.
   * @param {Record<string, { deps?: string[] } & Record<string, unknown>>} tasks
   * @returns {DirectedGraph<Record<string, unknown>>}
   */
  static fromTasks(tasks) {
    /** @type {DirectedGraph<Record<string, unknown>>} */
    const graph = new DirectedGraph();
    for (const [id, task] of Object.entries(tasks)) {
      graph.addNode(id, { ...task, id });
    }
    for (const [id, task] of Object.entries(tasks)) {
      const deps = Array.isArray(task.deps) ? task.deps : [];
      for (const dep of deps) {
        if (!graph.hasNode(dep)) {
          throw new GraphError(`Task "${id}" depends on unknown task "${dep}"`);
        }
        graph.addEdge(dep, id);
      }
    }
    return graph;
  }
}
