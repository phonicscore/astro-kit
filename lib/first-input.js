// @ts-check
/**
 * The first real input of a page view: Usermaven's script waits for it, so a
 * page that a program only opens is not counted (`lib/usermaven-loader.js`).
 * The rule has been in use on another site of ours since 23 December 2026.
 *
 * An event is real input when the browser says a person caused it
 * (`isTrusted`) and it is
 *   - a pointerdown, touchstart, wheel, keydown or click, or
 *   - a pointermove at another position than the first one of this page view.
 * Some browsers send a pointer move by themselves when a window is shown or
 * moved, with the pointer where it was. The position is the one on the screen
 * (`screenX`, `screenY`): the one in the window changes when the window moves
 * under a pointer at rest. Only when both moves say 0,0 on the screen, as in a
 * browser that reports no position there, the position in the window decides.
 * Not `scroll`: it happens without a person too, and programs scroll by script.
 *
 * Both are strings, not functions turned into text, for the reason given in
 * lib/usermaven-guard.js: the page gets exactly the code the tests run
 * (test/first-input.test.mjs). They store and send nothing, and hold no "<".
 */

/** The event types to listen for: an array, as text. */
export const inputTypes = '["pointermove","pointerdown","touchstart","wheel","keydown","click"]';

/** One function per page view, as text: takes an event, true when it is real input. */
export const realInput = [
  '(function(){var first=null;return function(e){',
  'if(!e.isTrusted)return!1;',
  'if(e.type!=="pointermove")return!0;',
  // The first move only sets the position the later ones are held against.
  'if(!first){first={screenX:e.screenX,screenY:e.screenY,clientX:e.clientX,clientY:e.clientY};return!1}',
  'if(e.screenX||e.screenY||first.screenX||first.screenY)',
  'return e.screenX!==first.screenX||e.screenY!==first.screenY;',
  'return e.clientX!==first.clientX||e.clientY!==first.clientY}})()',
].join('');
