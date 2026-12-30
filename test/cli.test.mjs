import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs, formatHelp } from '../src/cli/args.mjs';
import { cmdInit, cmdValidate, cmdList, cmdGraph, cmdDoctor, cmdCache } from '../src/cli/commands.mjs';

describe('cli', () => {
  it('parseArgs handles subcommand, short flags, long flags, and targets', () => {
    const parsed = parseArgs(['run', '-c', 'wf.json', '-j', '4', '--dry-run', '--reporter=tree', 'build', 'test']);
    assert.equal(parsed.command, 'run');
    assert.equal(parsed.flags.config, 'wf.json');
    assert.equal(parsed.flags.concurrency, '4');
    assert.equal(parsed.flags['dry-run'], true);
    assert.equal(parsed.flags.reporter, 'tree');
    assert.deepEqual(parsed.positionals, ['build', 'test']);
  });

  it('formatHelp lists all subcommands', () => {
    const help = formatHelp();
    for (const cmd of ['run', 'graph', 'list', 'validate', 'explain', 'cache', 'matrix', 'init', 'doctor']) {
      assert.ok(help.includes(cmd));
    }
  });

  it('init, validate, list, graph, cache, and doctor execute cleanly', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'ff-cli-'));
    try {
      const lines = [];
      const out = (s) => lines.push(s);
      assert.equal(await cmdInit({ cwd: dir, out }), 0);
      assert.equal(await cmdInit({ cwd: dir, out }), 1);
      assert.equal(await cmdValidate({ flags: {}, cwd: dir, out }), 0);
      assert.equal(await cmdList({ flags: {}, cwd: dir, out }), 0);
      assert.equal(await cmdGraph({ flags: { format: 'mermaid' }, cwd: dir, out }), 0);
      assert.equal(await cmdCache({ flags: {}, positionals: ['stats'], cwd: dir, out }), 0);
      assert.equal(await cmdDoctor({ out }), 0);
      assert.ok(lines.some((l) => l.includes('Valid workflow')));
      assert.ok(lines.some((l) => l.includes('flowchart LR')));
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
