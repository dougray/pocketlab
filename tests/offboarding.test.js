// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { World } from '../web/sim/world.js';

const ROOT = { name: 'root', groups: ['root'] };
const make = () => {
  const s = setup();
  s.con('sudo adduser zed', 'pw-zed', 'pw-zed');
  return s;
};

test('passwd -l locks the password, -u unlocks it, and a save remembers', () => {
  const { con, world } = make();
  assert.equal(con('passwd -l zed').exit, 1);
  assert.equal(con('sudo passwd -l zed').exit, 0);
  assert.match(con('su zed', 'pw-zed').out, /Authentication failure/);
  const saved = World.from(JSON.parse(JSON.stringify(world)));
  assert.equal(saved.server.users.isLocked('zed'), true);
  assert.equal(con('sudo passwd -u zed').exit, 0);
  assert.equal(con('su zed', 'pw-zed').exit, 0);
});

test('setting a new password unlocks the account', () => {
  const { con, world } = make();
  con('sudo passwd -l zed', 'sudo passwd zed', 'new-pw', 'new-pw');
  assert.equal(world.server.users.isLocked('zed'), false);
});

test('a locked password does not stop an SSH key', () => {
  const { con, lap, world } = make();
  con('sudo apt update', 'sudo apt install -y openssh-server');
  lap('ssh-keygen', '', '', 'ssh-copy-id zed@pocket', 'yes', 'pw-zed');
  con('sudo passwd -l zed');
  lap('ssh zed@pocket');
  assert.equal(world.session('laptop').user, 'zed');
});

test('deluser keeps the home directory unless asked, and takes scheduled jobs with it', () => {
  const { con, world } = make();
  con('su zed', 'pw-zed', 'crontab -e');
  world.save('console', '/var/spool/cron/crontabs/zed', '* * * * * /home/zed/x.sh\n');
  con('exit');
  assert.equal(con('sudo deluser zed').exit, 0);
  assert.ok(world.server.fs.exists('/home/zed'));
  assert.ok(!world.server.fs.exists('/var/spool/cron/crontabs/zed'));
});

test('deluser --remove-home removes the files too', () => {
  const { con, world } = make();
  assert.equal(con('sudo deluser --remove-home zed').exit, 0);
  assert.ok(!world.server.fs.exists('/home/zed'));
});

test('root can read and remove another account\'s jobs', () => {
  const { con, world } = make();
  con('su zed', 'pw-zed', 'crontab -e');
  world.save('console', '/var/spool/cron/crontabs/zed', '0 2 * * * /home/zed/x.sh\n');
  con('exit');
  assert.match(con('crontab -u zed -l').out, /must be privileged/);
  assert.match(con('sudo crontab -u zed -l').out, /x\.sh/);
  assert.equal(con('sudo crontab -u zed -r').exit, 0);
  assert.match(con('sudo crontab -u zed -l').out, /no crontab for zed/);
  assert.match(con('sudo crontab -u nobody-here -l').out, /unknown/);
});

test('a home directory can be packed by its full path', () => {
  const { con, world } = make();
  world.server.fs.write('/home/zed/notes.txt', 'keep me\n', ROOT);
  assert.equal(con('sudo tar -czf zed.tar.gz /home/zed').exit, 0);
  assert.match(con('tar -tzf zed.tar.gz').out, /home\/zed\/notes\.txt/);
});

test('ssh-copy-id starts a new line even when the file does not end with one', () => {
  const { con, lap, world } = make();
  con('sudo apt update', 'sudo apt install -y openssh-server');
  con('mkdir .ssh', 'echo old > .ssh/authorized_keys');
  world.server.fs.write('/home/learner/.ssh/authorized_keys', 'ssh-ed25519 OLD someone', ROOT);
  lap('ssh-keygen', '', '', 'ssh-copy-id learner@pocket', 'yes', 'pocket');
  const lines = world.server.fs.read('/home/learner/.ssh/authorized_keys', ROOT).trim().split('\n');
  assert.equal(lines.length, 2);
  assert.equal(lines[0], 'ssh-ed25519 OLD someone');
});

test('the other usual commands work too', () => {
  const { con, world } = make();
  assert.equal(con('sudo usermod -L zed').exit, 0);
  assert.equal(world.server.users.isLocked('zed'), true);
  assert.equal(con('sudo usermod -U zed').exit, 0);
  assert.equal(con('sudo passwd --lock zed').exit, 0);
  assert.equal(con('sudo passwd --unlock zed').exit, 0);
  assert.match(con('groups zed').out, /^zed : zed/);
  assert.equal(con('id -Gn zed').out, 'zed');
  con('su zed', 'pw-zed', 'crontab -e');
  world.save('console', '/var/spool/cron/crontabs/zed', '0 2 * * * /x.sh\n');
  con('exit');
  assert.equal(con('sudo crontab -ru zed').exit, 0);
  assert.ok(!world.server.fs.exists('/var/spool/cron/crontabs/zed'));
  world.server.fs.write('/home/zed/notes.txt', 'keep\n', ROOT);
  assert.equal(con('sudo tar -czf zed.tar.gz -C /home zed').exit, 0);
  assert.match(con('tar -tzf zed.tar.gz').out, /^zed\/notes\.txt$/m);
  assert.equal(con('sudo userdel -r zed').exit, 0);
  assert.ok(!world.server.users.has('zed') && !world.server.fs.exists('/home/zed'));
});
