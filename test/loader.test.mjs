import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadWorkflowFile } from '../src/config/loader.mjs';
import { safeRemove } from '../src/utils/fs.mjs';
import { ConfigError } from '../src/errors.mjs';

describe('workflow loader', () => {
  it('resolves extends, includes, defaults, and matrix interpolation', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-load-'));
    try {
      writeFileSync(
        join(dir, 'base.json'),
        JSON.stringify({
          version: 1,
          env: { SHARED: 'yes' },
          defaults: { timeout: '30s' },
          tasks: {
            lint: { cmd: 'echo base-lint' },
          },
        }),
      );
      writeFileSync(
        join(dir, 'extra.json'),
        JSON.stringify({
          tasks: {
            audit: { cmd: 'echo audit' },
          },
        }),
      );
      writeFileSync(
        join(dir, 'forgeflow.json'),
        JSON.stringify({
          name: 'app',
          extends: './base.json',
          includes: ['./extra.json'],
          vars: { target: 'web' },
          tasks: {
            build: {
              cmd: 'echo ${vars.target}-${matrix.os}',
              deps: ['lint'],
              matrix: { os: ['linux', 'macos'] },
            },
          },
        }),
      );

      const loaded = await loadWorkflowFile(join(dir, 'forgeflow.json'));
      assert.equal(loaded.workflow.name, 'app');
      assert.equal(loaded.workflow.tasks.lint.timeout, '30s');
      assert.equal(loaded.workflow.tasks.lint.env.SHARED, 'yes');
      assert.equal(loaded.workflow.tasks.audit.cmd, 'echo audit');
      assert.equal(loaded.workflow.tasks['build[linux]'].cmd, 'echo web-linux');
      assert.equal(loaded.graph.hasEdge('lint', 'build[macos]'), true);
    } finally {
      await safeRemove(dir);
    }
  });

  it('detects circular extends chains', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'ff-cyc-'));
    try {
      writeFileSync(join(dir, 'a.json'), JSON.stringify({ extends: './b.json', tasks: {} }));
      writeFileSync(join(dir, 'b.json'), JSON.stringify({ extends: './a.json', tasks: {} }));
      await assert.rejects(() => loadWorkflowFile(join(dir, 'a.json')), ConfigError);
    } finally {
      await safeRemove(dir);
    }
  });
});
