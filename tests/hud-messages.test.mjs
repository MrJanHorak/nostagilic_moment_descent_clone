import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageStack, MESSAGE_STACK_LIMIT } from '../src/js/ui/MessageStack.js';

/** A manual clock: schedule() records callbacks and advance() runs the due ones. */
function clock() {
  let now = 0; const pending = [];
  return {
    schedule: (callback, delay) => pending.push({ at: now + delay, callback }),
    advance(ms) {
      const end = now + ms;
      for (;;) {
        pending.sort((a, b) => a.at - b.at);
        if (!pending.length || pending[0].at > end) break;
        const next = pending.shift(); now = next.at; next.callback();
      }
      now = end;
    },
  };
}

test('simultaneous notices stack instead of sharing one spot', () => {
  const time = clock(), stack = new MessageStack({ schedule: time.schedule });
  stack.push('Shoot striped doors to open', 3500, '#ffce77');
  stack.push('Click the game view to capture mouse controls.', 2500, '#ffcc66');
  assert.deepEqual(stack.visible().map(item => item.text), ['Shoot striped doors to open', 'Click the game view to capture mouse controls.']);
});

test('a repeated notice refreshes its line rather than adding another', () => {
  const time = clock(), stack = new MessageStack({ schedule: time.schedule });
  stack.push('NO AMMO', 1500, '#f60'); stack.push('Door opening', 1800, '#fc7');
  time.advance(1000); stack.push('NO AMMO', 1500, '#f60');
  assert.deepEqual(stack.visible().map(item => item.text), ['Door opening', 'NO AMMO']);
  time.advance(1000); // The first NO AMMO timer has passed but the refresh keeps it.
  assert.equal(stack.visible().find(item => item.text === 'NO AMMO')?.fading, false);
  time.advance(2000);
  assert.deepEqual(stack.visible(), []);
});

test('only the newest few notices show and expired ones fade then go', () => {
  const time = clock(), stack = new MessageStack({ schedule: time.schedule });
  for (let index = 0; index < MESSAGE_STACK_LIMIT + 2; index++) stack.push(`notice ${index}`, 1000, '#fff');
  assert.equal(stack.visible().length, MESSAGE_STACK_LIMIT);
  assert.equal(stack.visible().at(-1)?.text, `notice ${MESSAGE_STACK_LIMIT + 1}`);
  time.advance(1000);
  assert.ok(stack.visible().every(item => item.fading));
  time.advance(500);
  assert.equal(stack.visible().length, 0);
});
