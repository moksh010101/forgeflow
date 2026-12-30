import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from '../src/utils/emitter.mjs';

describe('EventEmitter', () => {
  it('supports on, off, unsubscribe, and once', () => {
    const emitter = new EventEmitter();
    const seen = [];
    const off = emitter.on('task', (id) => seen.push(`on:${id}`));
    emitter.once('task', (id) => seen.push(`once:${id}`));
    emitter.emit('task', 'a');
    emitter.emit('task', 'b');
    off();
    emitter.emit('task', 'c');
    assert.deepEqual(seen, ['on:a', 'once:a', 'on:b']);
    assert.equal(emitter.listenerCount(), 0);
  });

  it('supports wildcard subscriptions and async emission order', async () => {
    const emitter = new EventEmitter();
    const log = [];
    emitter.on('task:*', async (name) => {
      await new Promise((r) => setTimeout(r, 10));
      log.push(`wild:${name}`);
    });
    emitter.on('*', (name) => log.push(`all:${name}`));
    await emitter.emitAsync('task:start', 'build');
    assert.deepEqual(log, ['wild:build', 'all:build']);
  });

  it('resolves waitFor and rejects on timeout', async () => {
    const emitter = new EventEmitter();
    setTimeout(() => emitter.emit('ready', 42, 'ok'), 10);
    const args = await emitter.waitFor('ready', { timeoutMs: 200 });
    assert.deepEqual(args, [42, 'ok']);

    await assert.rejects(() => emitter.waitFor('never', { timeoutMs: 20 }), /Timed out/);
    emitter.removeAllListeners();
    assert.equal(emitter.listenerCount(), 0);
  });
});
