// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { FileSystem, resolve } from '../web/sim/fs.js';
import { Users } from '../web/sim/users.js';

const root = { name: 'root', groups: ['root'] };
const amy = { name: 'amy', groups: ['amy'] };
const bob = { name: 'bob', groups: ['bob'] };

function fsWithHome() {
  const fs = new FileSystem();
  fs.mkdir('/home', root);
  fs.mkdir('/home/amy', root);
  fs.chown('/home/amy', 'amy', 'amy', root);
  return fs;
}

test('a directory without x for others cannot be read into', () => {
  const fs = fsWithHome();
  fs.write('/home/amy/note', 'hi', amy);
  fs.chmod('/home/amy', 0o700, amy);
  assert.throws(() => fs.read('/home/amy/note', bob), { code: 'EACCES' });
  assert.equal(fs.read('/home/amy/note', root), 'hi');
});

test('a 0600 file is private to its owner and root', () => {
  const fs = fsWithHome();
  fs.write('/home/amy/secret', 's', amy);
  fs.chmod('/home/amy/secret', 0o600, amy);
  assert.throws(() => fs.read('/home/amy/secret', bob), { code: 'EACCES' });
  assert.equal(fs.read('/home/amy/secret', root), 's');
  assert.throws(() => fs.chmod('/home/amy/secret', 0o777, bob), { code: 'EPERM' });
});

test('paths resolve and never climb above the root', () => {
  assert.equal(resolve('../../../..', '/home/amy', '/home/amy'), '/');
  assert.equal(resolve('~/a/./b/../c', '/', '/home/amy'), '/home/amy/a/c');
});

test('a directory cannot be copied or moved into itself', () => {
  const fs = fsWithHome();
  fs.mkdir('/home/amy/d', amy);
  assert.throws(() => fs.move('/home/amy/d', '/home/amy/d/e', amy), { code: 'EINVAL' });
  assert.throws(() => fs.copy('/home/amy', '/home/amy/d/x', amy), { code: 'EINVAL' });
});

test('the disk has a limit', () => {
  const fs = fsWithHome();
  assert.throws(() => fs.write('/home/amy/big', 'x'.repeat(100000), amy), { code: 'ENOSPC' });
  assert.throws(() => { for (let i = 0; i < 5000; i++) fs.write('/home/amy/f' + i, '', amy); }, { code: 'ENOSPC' });
});

test('a filesystem survives being saved and loaded, including odd names', () => {
  const fs = fsWithHome();
  fs.write('/home/amy/__proto__', 'x', amy);
  const again = FileSystem.from(JSON.parse(JSON.stringify(fs)));
  assert.equal(again.read('/home/amy/__proto__', amy), 'x');
  assert.equal(again.stat('/home/amy', amy).owner, 'amy');
});

test('typed passwords are never stored as typed', () => {
  const users = new Users();
  users.add('amy');
  users.setPassword('amy', 'hunter2-secret');
  assert.ok(!JSON.stringify(users).includes('hunter2-secret'));
  const again = Users.from(JSON.parse(JSON.stringify(users)));
  assert.ok(again.checkPassword('amy', 'hunter2-secret'));
  assert.ok(!again.checkPassword('amy', 'other'));
});
