// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { encoding: 'utf8' }).split('\n').filter(Boolean);

test('every source file carries the licence and credit header', () => {
  const missing = files.filter(f => /\.(js|sh|css|html|yml|svg)$/.test(f)).filter(f => {
    const head = readFileSync(f, 'utf8').split('\n').slice(0, 6).join('\n');
    return !head.includes('SPDX-License-Identifier: AGPL-3.0-only') || !head.includes('Copyright (C) 2026 dugcanlift');
  });
  assert.deepEqual(missing, []);
});

test('nothing is installed from outside', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.deepEqual(Object.keys(pkg).sort(), ['private', 'type']);
});
