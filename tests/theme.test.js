// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

// theme.js is a plain script that runs before the page is drawn, so it is run the same way here.
function load(saved, { blocked = false } = {}) {
  const store = new Map(saved === undefined ? [] : [['pocketlab-theme', saved]]);
  const root = { attributes: {}, setAttribute(k, v) { this.attributes[k] = v; }, removeAttribute(k) { delete this.attributes[k]; } };
  const localStorage = {
    getItem: k => { if (blocked) throw new Error('denied'); return store.get(k) ?? null; },
    setItem: (k, v) => { if (blocked) throw new Error('denied'); store.set(k, v); },
  };
  const window = { localStorage };
  vm.runInNewContext(readFileSync('web/theme.js', 'utf8'), { window, document: { documentElement: root } });
  return { theme: window.pocketlabTheme, root, store };
}

test('by default the phone decides', () => {
  const { theme, root } = load();
  assert.equal(theme.get(), 'system');
  assert.deepEqual(root.attributes, {});
});

test('a choice is applied, remembered and can be undone', () => {
  const { theme, root, store } = load();
  theme.set('light');
  assert.equal(root.attributes['data-theme'], 'light');
  assert.equal(store.get('pocketlab-theme'), 'light');
  assert.equal(load('dark').root.attributes['data-theme'], 'dark');
  theme.set('system');
  assert.deepEqual(root.attributes, {});
});

test('nonsense and blocked storage fall back without breaking', () => {
  assert.equal(load('purple').theme.get(), 'system');
  const { theme, root } = load(undefined, { blocked: true });
  theme.set('dark');
  assert.equal(root.attributes['data-theme'], 'dark');
  assert.equal(theme.get(), 'dark');
});

test('the style sheet honours the choice over the phone', () => {
  const css = readFileSync('web/style.css', 'utf8');
  assert.match(css, /:root\[data-theme="dark"\]/);
  assert.match(css, /:root:not\(\[data-theme="light"\]\)/);
});
