// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cacheList, cacheName } from '../scripts/sw-files.js';

const sw = readFileSync('web/sw.js', 'utf8');

test('the offline cache lists every file of the app', () => {
  const listed = JSON.parse(/const FILES = (\[[^\]]*\]);/.exec(sw)[1].replace(/'/g, '"'));
  assert.deepEqual(listed, cacheList());
});

test('the cache name changes whenever a file does (run node scripts/stamp-sw.js)', () => {
  assert.equal(/const CACHE = '([^']+)';/.exec(sw)[1], cacheName());
});
