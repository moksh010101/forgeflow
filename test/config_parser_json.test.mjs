import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseJsonWorkflow, parseWorkflowConfig } from '../src/config/parser.mjs';
import { ConfigError } from '../src/errors.mjs';

describe('JSON workflow parser', () => {
  it('parses valid JSON workflows directly and via auto-detect', () => {
    const src = JSON.stringify({ name: 'api', tasks: { test: { cmd: 'node --test' } } });
    const parsed = parseWorkflowConfig(src);
    assert.equal(parsed.name, 'api');
    assert.equal(parsed.tasks.test.cmd, 'node --test');
  });

  it('rejects non-object JSON roots and malformed syntax', () => {
    assert.throws(() => parseJsonWorkflow('[1,2,3]', 'arr.json'), ConfigError);
    assert.throws(() => parseJsonWorkflow('{\n  "bad": \n}', 'bad.json'), ConfigError);
  });
});
