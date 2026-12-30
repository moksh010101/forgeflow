/**
 * Zero-dependency CLI argument parser supporting subcommands, flags,
 * key=value options, repeated options, and positional targets.
 * @param {string[]} argv
 */
export function parseArgs(argv) {
  const tokens = [...argv];
  const command = tokens.length > 0 && !tokens[0].startsWith('-') ? tokens.shift() : 'help';
  /** @type {Record<string, string | boolean | string[]>} */
  const flags = {};
  /** @type {string[]} */
  const positionals = [];

  const setFlag = (key, value) => {
    if (key in flags) {
      const prev = flags[key];
      flags[key] = Array.isArray(prev) ? [...prev, value] : [prev, value];
    } else {
      flags[key] = value;
    }
  };

  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    if (tok === '--') {
      positionals.push(...tokens.slice(i + 1));
      break;
    }
    if (tok.startsWith('--')) {
      const eq = tok.indexOf('=');
      if (eq !== -1) {
        setFlag(tok.slice(2, eq), tok.slice(eq + 1));
      } else {
        const key = tok.slice(2);
        const next = tokens[i + 1];
        if (next !== undefined && !next.startsWith('-')) {
          setFlag(key, next);
          i += 1;
        } else {
          setFlag(key, true);
        }
      }
    } else if (tok.startsWith('-') && tok.length === 2) {
      const alias = {
        c: 'config',
        j: 'concurrency',
        f: 'format',
        r: 'reporter',
        n: 'dry-run',
        h: 'help',
        v: 'version',
      }[tok[1]] ?? tok[1];
      const next = tokens[i + 1];
      if (!['dry-run', 'help', 'version'].includes(alias) && next !== undefined && !next.startsWith('-')) {
        setFlag(alias, next);
        i += 1;
      } else {
        setFlag(alias, true);
      }
    } else {
      positionals.push(tok);
    }
  }

  return { command, flags, positionals };
}

/** @returns {string} */
export function formatHelp() {
  return [
    'forgeflow — Zero-dependency DAG workflow and incremental build runner',
    '',
    'Usage: forgeflow <command> [options] [targets...]',
    '',
    'Commands:',
    '  run [targets...]   Execute workflow tasks in topological parallel order',
    '  graph              Export DAG (ascii, dot, mermaid, json)',
    '  list               List tasks and their dependencies',
    '  validate           Validate workflow configuration and DAG acyclicity',
    '  explain [targets]  Show execution plan and cache hit predictions',
    '  cache <action>     Manage content-addressed cache (stats, prune, clear)',
    '  matrix             Expand and inspect matrix task combinations',
    '  init               Create a starter forgeflow.json workflow file',
    '  doctor             Check Node.js runtime and workspace health',
    '',
    'Options:',
    '  -c, --config <path>       Workflow file (default: forgeflow.json / .toml)',
    '  -j, --concurrency <n>     Maximum parallel tasks',
    '  -r, --reporter <name>     Reporter: plain, tree, jsonl, table, gha, histogram',
    '  -f, --format <fmt>        Graph format: ascii, dot, mermaid, json',
    '  -n, --dry-run             Plan without executing shell commands',
    '      --keep-going          Continue independent tasks after a failure',
    '      --no-cache            Disable cache lookups for this run',
    '      --cache-dir <path>    Custom cache directory',
    '  -h, --help                Show help',
    '  -v, --version             Show version',
  ].join('\n');
}
