/**
 * Tests for the first real input of a page view (lib/first-input.js).
 *
 *   npm test
 *
 * The rule runs as the text the page gets, in a fresh context per page view,
 * with plain event objects. The cases are musicainfo.net's, where the rule was
 * first in use.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { inputTypes, realInput } from '../lib/first-input.js';

/** A trusted pointer move: position on the screen, position in the window (the same unless given). */
const move = (screenX, screenY, more = {}) => ({
  type: 'pointermove', isTrusted: true, screenX, screenY, clientX: screenX, clientY: screenY, ...more,
});
/** The same in a browser that reports no position on the screen. */
const noScreen = (clientX, clientY) => move(0, 0, { clientX, clientY });
const other = (type, isTrusted = true) => ({ type, isTrusted });
/** The answers of one page view to these events, in order. */
const view = (...events) => {
  const real = vm.runInNewContext(realInput);
  return events.map((e) => real(e));
};

test('the six types, not scroll', () => {
  assert.deepEqual([...vm.runInNewContext(inputTypes)], ['pointermove', 'pointerdown', 'touchstart', 'wheel', 'keydown', 'click']);
});

test('a press, a touch, the wheel, a key and a click are input at once', () => {
  for (const type of ['pointerdown', 'touchstart', 'wheel', 'keydown', 'click']) {
    assert.deepEqual(view(other(type)), [true], type);
    assert.deepEqual(view(move(0, 0), other(type)), [false, true], `${type} after a move that did not count`);
  }
});

test('the same events made by a script are not', () => {
  for (const type of vm.runInNewContext(inputTypes)) assert.deepEqual(view(other(type, false)), [false], type);
  // ... and a scripted move is not the first position either.
  assert.deepEqual(
    view(move(1, 1, { isTrusted: false }), move(2, 2, { isTrusted: false }), move(2, 2), move(2, 2), move(3, 2)),
    [false, false, false, false, true]
  );
});

test('a pointer move counts only at a second position', () => {
  assert.deepEqual(view(move(960, 540)), [false]);
  assert.deepEqual(view(move(0, 0), move(0, 0), move(0, 0)), [false, false, false]);
  assert.deepEqual(view(move(300, 200), move(320, 210)), [false, true]);
  assert.deepEqual(view(move(5, 5), move(6, 5)), [false, true]);
  assert.deepEqual(view(move(5, 5), move(5, 6)), [false, true]);
  assert.deepEqual(view(move(0, 0), move(0, 0), move(300, 200)), [false, false, true]);
});

test('a window that moves under a pointer at rest is not input', () => {
  assert.deepEqual(view(move(960, 540, { clientX: 900, clientY: 413 }), move(960, 540, { clientX: 560, clientY: 253 })), [false, false]);
  assert.deepEqual(view(move(0, 540, { clientX: 5 }), move(0, 540, { clientX: 50 })), [false, false]);
});

test('without a position on the screen, the one in the window decides', () => {
  assert.deepEqual(view(noScreen(300, 200), noScreen(300, 200)), [false, false]);
  assert.deepEqual(view(noScreen(300, 200), noScreen(320, 210)), [false, true]);
  assert.deepEqual(view(noScreen(300, 200), move(300, 200)), [false, true]);
});

test('each page view has a memory of its own', () => {
  assert.deepEqual(view(move(1, 1)), [false]);
  assert.deepEqual(view(move(9, 9)), [false]);
});

test('text that can never close its tag', () => {
  assert.doesNotMatch(inputTypes + realInput, /</);
});
