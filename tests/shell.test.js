// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { World } from '../web/sim/world.js';

test('ls -l shows mode, owner and group like Debian', () => {
  const { con } = setup();
  con('mkdir stuff', 'touch note.txt');
  const out = con('ls -l').out;
  assert.match(out, /drwxr-xr-x .* learner learner .* stuff/);
  assert.match(out, /-rw-r--r-- .* learner learner .* note\.txt/);
});

test('quoted names and phone punctuation work', () => {
  const { con } = setup();
  con('echo “hello there” > "my file"');
  assert.equal(con('cat "my file"').out, 'hello there');
  con('echo again >> "my file"');
  assert.equal(con('cat ‘my file’').out, 'hello there\nagain');
  assert.match(con('ls —all').out, /\.ssh|\./);
});

test('a capital letter is explained', () => {
  const { con } = setup();
  const r = con('Ls');
  assert.equal(r.exit, 127);
  assert.match(r.out, /Linux cares about capitals.*ls/);
});

test('what is not pretended says so', () => {
  const { con } = setup();
  assert.deepEqual([con('foo').out, con('foo').exit], ['Pocketlab does not pretend that yet: foo', 127]);
  assert.deepEqual([con('ls --colour=x').out, con('ls --colour=x').exit], ['Pocketlab does not pretend that yet: ls --colour=x', 2]);
  assert.match(con('ls | wc').out, /does not pretend that yet: \|/);
  assert.match(con('ls *.txt').out, /does not pretend that yet/);
  assert.match(con('constructor').out, /does not pretend that yet: constructor/);
});

test('rm -rf / is refused and long input is harmless', () => {
  const { con, world } = setup();
  assert.match(con('sudo rm -rf /').out, /dangerous to operate recursively on '\/'/);
  assert.ok(world.server.fs.exists('/etc'));
  assert.equal(typeof con('x'.repeat(10000)).out, 'string');
});

test('cd, pwd and permission errors', () => {
  const { con } = setup();
  assert.equal(con('cd /etc', 'pwd').out, '/etc');
  assert.match(con('touch nope').out, /Permission denied/);
  assert.equal(con('cd', 'pwd').out, '/home/learner');
  assert.match(con('cat /nope').out, /cat: \/nope: No such file or directory/);
});

test('nano hands a file to the editor and saving writes it', () => {
  const { con, world } = setup();
  const r = con('nano a.txt');
  assert.equal(r.edit.path, '/home/learner/a.txt');
  assert.equal(world.save('console', r.edit.path, 'typed').exit, 0);
  assert.equal(con('cat a.txt').out, 'typed');
  const locked = con('nano /etc/hostname');
  assert.match(world.save('console', locked.edit.path, 'x').out, /Permission denied/);
});

test('tab completion offers commands and files', () => {
  const { world, con } = setup();
  con('touch zebra');
  assert.deepEqual(world.complete('console', 'pw'), ['pwd']);
  assert.deepEqual(world.complete('console', 'cat ze'), ['cat zebra']);
});

test('a world survives saving and loading', () => {
  const { world, con } = setup();
  con('mkdir kept', 'cd kept');
  const again = World.from(JSON.parse(JSON.stringify(world)));
  assert.equal(again.run('console', 'pwd').out, '/home/learner/kept');
});

test('tab completion escapes every character the shell treats specially', () => {
  const { world, con } = setup();
  con(`touch "odd \\name's"`);
  const [line] = world.complete('console', 'cat od');
  assert.equal(con(line).exit, 0, line);
});
