import { ConfigError } from '../errors.mjs';

/**
 * Built-in plugin that enforces required environment variables before a run starts.
 * @param {string[]} requiredVars
 * @param {{ env?: Record<string, string | undefined> }} [options]
 */
export function createEnvGuardPlugin(requiredVars = [], options = {}) {
  const sourceEnv = options.env ?? process.env;
  return {
    name: 'env-guard',
    requiredVars: [...requiredVars],
    hooks: {
      'run:start': () => {
        const missing = requiredVars.filter((key) => {
          const val = sourceEnv[key];
          return val === undefined || val === '';
        });
        if (missing.length > 0) {
          throw new ConfigError(`Missing required environment variable(s): ${missing.join(', ')}`);
        }
      },
    },
  };
}
