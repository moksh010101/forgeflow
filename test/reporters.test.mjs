import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  PlainReporter,
  TreeReporter,
  JsonlReporter,
  TableReporter,
  GhaReporter,
  HistogramReporter,
  createReporter,
  colorizeStatus,
} from '../src/reporters/index.mjs';
import { ValidationError } from '../src/errors.mjs';

const sampleSummary = {
  ok: true,
  durationMs: 120,
  speedup: 1.5,
  layers: [['lint'], ['test', 'typecheck'], ['build']],
  order: ['lint', 'test', 'typecheck', 'build'],
  counts: { total: 4, passed: 3, cached: 1, failed: 0, skipped: 0, dryRun: 0 },
  criticalPath: { path: ['lint', 'test', 'build'], durationMs: 100 },
  results: {
    lint: { id: 'lint', status: 'cached', durationMs: 2, attempts: 1 },
    test: { id: 'test', status: 'passed', durationMs: 80, attempts: 1 },
    typecheck: { id: 'typecheck', status: 'passed', durationMs: 60, attempts: 1 },
    build: { id: 'build', status: 'passed', durationMs: 18, attempts: 2 },
  },
};

describe('reporters', () => {
  it('colorizeStatus toggles ANSI sequences', () => {
    assert.equal(colorizeStatus('passed', false), '✓');
    assert.ok(colorizeStatus('failed', true).includes('\x1b[31m'));
  });

  it('PlainReporter formats task and summary output', () => {
    const lines = [];
    const r = new PlainReporter({ write: (l) => lines.push(l) });
    r.onTask(sampleSummary.results.test);
    r.report(sampleSummary);
    assert.ok(lines[0].includes('test [passed]'));
    assert.ok(lines.at(-1).includes('SUCCESS: 3 passed, 1 cached'));
  });

  it('TreeReporter renders layers and critical path', () => {
    const lines = [];
    new TreeReporter({ write: (l) => lines.push(l) }).report(sampleSummary);
    const out = lines.join('\n');
    assert.ok(out.includes('Layer 1'));
    assert.ok(out.includes('lint -> test -> build'));
  });

  it('JsonlReporter emits parseable JSON lines', () => {
    const lines = [];
    const r = new JsonlReporter({ write: (l) => lines.push(l), clock: () => '2026-01-01T00:00:00Z' });
    r.report(sampleSummary);
    const obj = JSON.parse(lines[0]);
    assert.equal(obj.event, 'run:summary');
    assert.equal(obj.ok, true);
    assert.equal(obj.ts, '2026-01-01T00:00:00Z');
  });

  it('TableReporter aligns rows and totals', () => {
    const out = new TableReporter().render(sampleSummary);
    assert.ok(out.includes('TASK'));
    assert.ok(out.includes('typecheck'));
    assert.ok(out.includes('Total: 4'));
  });

  it('GhaReporter emits workflow command annotations', () => {
    const lines = [];
    const r = new GhaReporter({ write: (l) => lines.push(l) });
    r.report(sampleSummary);
    assert.ok(lines[0].startsWith('::group::forgeflow summary'));
    assert.equal(lines.at(-1), '::endgroup::');
  });

  it('HistogramReporter orders tasks by descending duration', () => {
    const out = new HistogramReporter({ barWidth: 10 }).render(sampleSummary);
    assert.ok(out.indexOf('test') < out.indexOf('lint'));
  });

  it('createReporter validates reporter names', () => {
    assert.ok(createReporter('table') instanceof TableReporter);
    assert.throws(() => createReporter('invalid'), ValidationError);
  });
});
