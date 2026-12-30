import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseTomlLite, parseWorkflowConfig } from '../src/config/parser.mjs';
import { ConfigError } from '../src/errors.mjs';

describe('TOML-lite parser', () => {
  it('parses sections, dotted keys, scalars, arrays, and inline tables', () => {
    const src = `
# Workflow config
version = 1
name = "demo-app"
strict = true

[vars]
node_env = "production"

[tasks.build]
cmd = "npm run build"
deps = ["install", "lint"]
inputs = ['src/**/*.mjs']
retry = { attempts = 3, delay = "500ms" }
`;
    const cfg = parseTomlLite(src, 'forgeflow.toml');
    assert.equal(cfg.version, 1);
    assert.equal(cfg.name, 'demo-app');
    assert.equal(cfg.strict, true);
    assert.equal(cfg.vars.node_env, 'production');
    assert.deepEqual(cfg.tasks.build.deps, ['install', 'lint']);
    assert.deepEqual(cfg.tasks.build.retry, { attempts: 3, delay: '500ms' });
  });

  it('parses multi-line strings and reports unterminated blocks', () => {
    const src = `
[tasks.script]
cmd = """
echo line1
echo line2
"""
`;
    const cfg = parseWorkflowConfig(src, 'flow.toml');
    assert.equal(cfg.tasks.script.cmd, 'echo line1\necho line2');

    assert.throws(() => parseTomlLite('a = """\nunterminated', 'bad.toml'), ConfigError);
  });
});
