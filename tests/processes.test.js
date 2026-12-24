// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { World } from '../web/sim/world.js';

const make = () => {
  const s = setup();
  s.con('sudo apt update', 'sudo apt install -y nginx openssh-server');
  s.world.server.procs = [
    { pid: 900, user: 'learner', cpu: 97, mem: 38, name: 'make-thumbnails', cmd: '/bin/sh /home/learner/make-thumbnails.sh', stubborn: true },
    { pid: 901, user: 'root', cpu: 0, mem: 1, name: 'sleeper', cmd: 'sleeper' },
  ];
  return s;
};
const has = (world, pid) => world.server.procs.some(p => p.pid === pid);
const row = (out, pid) => out.split('\n').find(l => new RegExp(`(^|\\s)${pid}\\s`).test(l));

test('ps lists services and programs, in the usual forms', () => {
  const { con } = make();
  for (const form of ['ps aux', 'ps -ef', 'ps -e', 'ps aux --sort=-%cpu']) {
    const out = con(form).out;
    assert.match(out, /nginx/, form);
    assert.match(out, /sshd/, form);
    assert.ok(row(out, 900), form);
  }
  const own = con('ps').out;
  assert.match(own, /bash/);
  assert.doesNotMatch(own, /nginx/);
});

test('top, uptime and free show how busy the machine is', () => {
  const { con, world } = make();
  const top = con('top').out.split('\n');
  assert.match(top[0], /load average: 0\.99/);
  assert.match(top[top.findIndex(l => l.includes('COMMAND')) + 1], /900.*make-thumbnails/);
  assert.match(con('uptime').out, /up .*load average: 0\.99/);
  assert.match(con('free -h').out, /total\s+used\s+free[\s\S]*Mem:\s+[\d.]+Gi/);
  world.server.procs = [];
  assert.match(con('uptime').out, /load average: 0\.0/);
});

test('kill asks, kill -9 does not, and others need sudo', () => {
  const { con, world } = make();
  assert.equal(con('kill 900').exit, 0);
  assert.ok(has(world, 900), 'a stuck program ignores the polite request');
  assert.equal(con('kill -9 900').exit, 0);
  assert.ok(!has(world, 900));
  assert.match(con('kill 901').out, /Operation not permitted/);
  assert.equal(con('sudo kill 901').exit, 0);
  assert.ok(!has(world, 901));
  assert.match(con('kill 4242').out, /No such process/);
  assert.equal(con('kill abc').exit, 1);
  assert.equal(con('kill').exit, 2);
});

test('pgrep and pkill find programs by name', () => {
  const { con, world } = make();
  assert.equal(con('pgrep make-thumbnails').out, '900');
  assert.equal(con('pgrep -f thumbnails.sh').out, '900');
  assert.equal(con('pgrep nothing').exit, 1);
  assert.equal(con('pkill -KILL make').exit, 0);
  assert.ok(!has(world, 900));
});

test('killing a service stops it, and a restart of the server clears programs', () => {
  const { con, world } = make();
  const pid = Number(con('pgrep nginx').out.split('\n')[0]);
  con(`sudo kill ${pid}`);
  assert.equal(world.server.services.nginx.active, false);
  con('sudo reboot');
  assert.deepEqual(world.server.procs, []);
});

test('programs survive saving, and an old save without them still loads', () => {
  const { world } = make();
  const saved = JSON.parse(JSON.stringify(world));
  assert.equal(World.from(saved).server.procs.length, 2);
  delete saved.server.procs;
  assert.match(World.from(saved).run('console', 'ps aux').out, /bash/);
});

test('the usual other forms work', () => {
  const { con } = make();
  for (const form of ['ps axu', 'ps -fe', 'ps u', 'ps -u learner', 'ps aux --sort -%cpu']) assert.equal(con(form).exit, 0, form);
  assert.match(con('pgrep -l make').out, /^900 make-thumbnails$/);
  assert.match(con('pgrep -a make').out, /^900 \/bin\/sh /);
  assert.equal(con('pgrep -u learner "make.*nails"').out, '900');
  assert.equal(con('pgrep "["').exit, 2);
  for (const form of ['top -n1', 'top -bn1', 'w', 'sudo uptime', 'kill -HUP 900', 'kill -INT 900']) assert.equal(con(form).exit, 0, form);
  assert.equal(con('nproc').out, '1');
  assert.match(con('free -h').out, /available/);
});

test('pkill does nothing at all when part of it cannot be pretended', () => {
  const { con, world } = make();
  assert.match(con('pkill -9 -f sh').out, /does not pretend/);
  assert.ok(has(world, 900));
});
