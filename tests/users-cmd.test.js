// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

test('root-only work needs sudo, and sudo needs the sudo group', () => {
  const { con } = setup();
  assert.match(con('adduser zed').out, /only root/i);
  const asked = con('sudo adduser zed');
  assert.equal(asked.secret, true);
  assert.equal(con('pw-one', 'pw-one').exit, 0);
  assert.equal(con('su zed', 'pw-one').exit, 0);
  assert.equal(con('whoami').out, 'zed');
  assert.match(con('sudo whoami').out, /zed is not in the sudoers file/);
  con('exit');
  con('sudo usermod -aG sudo zed');
  con('su zed', 'pw-one');
  assert.equal(con('sudo whoami', 'pw-one').out, 'root');
});

test('mismatched passwords create no user', () => {
  const { con, world } = setup();
  con('sudo adduser zed', 'one', 'two');
  assert.ok(!world.server.users.has('zed'));
});

test('typed passwords never reach the log or the save', () => {
  const { con, world } = setup();
  con('sudo adduser zed', 'sup3r-s3cret', 'sup3r-s3cret');
  assert.ok(!JSON.stringify(world).includes('sup3r-s3cret'));
});

test('chmod takes numbers and letters', () => {
  const { con, world } = setup();
  const mode = () => world.server.fs.stat('/home/learner/f', { name: 'root', groups: ['root'] }).mode;
  con('touch f', 'chmod 640 f');
  assert.equal(mode(), 0o640);
  con('chmod u+x,o+r f');
  assert.equal(mode(), 0o744);
  con('sudo chown root:root f');
  assert.match(con('chmod 777 f').out, /Operation not permitted/);
});

test('the last sudo user and root cannot be deleted', () => {
  const { con, world } = setup();
  assert.equal(con('sudo deluser learner').exit, 1);
  assert.equal(con('sudo deluser root').exit, 1);
  assert.ok(world.server.users.has('learner'));
});
