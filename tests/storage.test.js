// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadProgress, saveProgress, needsWelcome } from '../web/ui/storage.js';
import { plainText, celebration } from '../web/ui/text.js';

const store = (value) => ({ getItem: () => value, setItem(k, v) { value = v; } });

test('saved progress comes back', () => {
  const s = store(null);
  assert.equal(loadProgress(s).warning, '');
  assert.ok(saveProgress(s, { v: 1, done: { lesson1: { hints: true } }, runs: {} }));
  assert.deepEqual(loadProgress(s).data.done, { lesson1: { hints: true } });
});

test('corrupt, old or blocked storage starts fresh and says so', () => {
  const blocked = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('denied'); } };
  for (const s of [store('{not json'), store('{"v":0,"done":{},"runs":{}}'), store('null'), store('{"v":1,"done":5,"runs":{}}'), blocked, null]) {
    const got = loadProgress(s);
    assert.deepEqual(got.data, { v: 1, done: {}, runs: {} });
    assert.notEqual(got.warning, '');
  }
  assert.equal(saveProgress(blocked, { v: 1, done: {}, runs: {} }), false);
});

test('the laptop browser shows a page without its tags', () => {
  assert.equal(plainText('<h1>Hello <b>you</b></h1>\n'), 'Hello you\n');
  assert.equal(plainText('<<a>script>x'), 'script>x');
});

test('the welcome shows once, and never to someone who already has progress', () => {
  assert.equal(needsWelcome({ v: 1, done: {}, runs: {} }), true);
  assert.equal(needsWelcome({ v: 1, done: {}, runs: {}, welcomed: true }), false);
  assert.equal(needsWelcome({ v: 1, done: { lesson1: { hints: false } }, runs: {} }), false);
  assert.equal(needsWelcome({ v: 1, done: {}, runs: { lesson2: {} } }), false);
});

test('the celebration says how it went and what is left', () => {
  assert.match(celebration({ finished: 3, total: 9, hints: false, last: false }), /without any hints/);
  assert.match(celebration({ finished: 3, total: 9, hints: true, last: false }), /hints/);
  assert.match(celebration({ finished: 3, total: 9, hints: false, last: false }), /3 of 9/);
  assert.match(celebration({ finished: 9, total: 9, hints: false, last: true }), /all 9 lessons/);
});
