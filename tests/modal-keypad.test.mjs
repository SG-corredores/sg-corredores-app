import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../Index.html', import.meta.url), 'utf8');
const script = html.match(/<script id="sg-numeric-keypad">([\s\S]*?)<\/script>/)[1];

function boot({ android = true } = {}) {
  class Input {
    constructor(inDialog = false) { this.inDialog = inDialog; this.inputMode = 'decimal'; this.dataset = {}; this.nodeType = 1; }
    getAttribute(name) { return name === 'inputmode' ? this.inputMode : null; }
    closest(selector) { return selector === 'dialog' && this.inDialog ? {} : null; }
    matches(selector) { return selector === 'input'; }
  }
  const ordinary = new Input(), modal = new Input(true);
  const listeners = {};
  let mutate;
  const body = { nodeType: 1, querySelectorAll: () => [ordinary, modal], append() {} };
  const doc = { body, createElement: () => ({ setAttribute() {}, addEventListener() {} }), addEventListener: (type, fn) => { listeners[type] = fn; } };
  vm.runInNewContext(script, {
    navigator: { userAgent: android ? 'Android' : 'iPhone' }, window: { matchMedia: () => ({ matches: true }) },
    HTMLInputElement: Input, document: doc, MutationObserver: class { constructor(cb) { mutate = cb; } observe() {} },
  });
  return { Input, ordinary, modal, listeners, mutate };
}

test('Android modal quantities retain the usable native decimal keyboard', () => {
  const { ordinary, modal } = boot();
  assert.equal(ordinary.inputMode, 'none'); // Normal app screens retain custom keypad.
  assert.equal(ordinary.dataset.sgPad, '1');
  assert.equal(modal.inputMode, 'decimal');
  assert.equal(modal.dataset.sgPad, undefined);
});

test('dynamically opened modal inputs are never redirected to the inert body keypad', () => {
  const { Input, mutate, listeners } = boot();
  const amount = new Input(true);
  mutate([{type: 'childList', addedNodes: [{nodeType: 1, querySelectorAll: () => [amount]}]}]);
  listeners.focusin({target: amount});
  listeners.click({target: amount});
  assert.equal(amount.inputMode, 'decimal');
  assert.equal(amount.dataset.sgPad, undefined);
});

test('moving an already-prepared input into a dialog restores the native keyboard', () => {
  const { ordinary, mutate, listeners } = boot();
  ordinary.inDialog = true;
  mutate([{type: 'childList', addedNodes: [ordinary]}]);
  listeners.focusin({target: ordinary});
  assert.equal(ordinary.inputMode, 'decimal');
  assert.equal(ordinary.dataset.sgPad, undefined);
});

test('non-Android keeps native decimal keyboard everywhere', () => {
  const { ordinary, modal } = boot({android:false});
  assert.equal(ordinary.inputMode, 'decimal');
  assert.equal(modal.inputMode, 'decimal');
});

test('split quantities accept whole and half pallets, including Spanish decimals', async () => {
  // The shared browser module initializes native-FCM state on window at import.
  const previousWindow = globalThis.window;
  globalThis.window = {};
  const { readPallets } = await import('../sg10/common.js').finally(() => {
    if (previousWindow === undefined) delete globalThis.window; else globalThis.window = previousWindow;
  });
  for(const [input, expected] of [['1',1],['12',12],['0,5',.5],['1,5',1.5],['1.5',1.5],['½',.5],['2½',2.5]]) {
    assert.equal(readPallets(input), expected);
  }
  for(const input of ['', '0', '-1', '1,2', 'abc']) assert.ok(Number.isNaN(readPallets(input)));
});
