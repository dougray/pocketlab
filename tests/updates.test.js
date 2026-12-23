// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

const stale = () => {
  const s = setup();
  s.con('sudo apt update', 'sudo apt install -y nginx openssh-server');
  s.world.server.updated = false;
  s.world.server.updates = [{ name: 'openssl', from: '3.0.1', to: '3.0.2' }, { name: 'linux-image', from: '6.1.1', to: '6.1.2' }];
  return s;
};

test('nothing shows as upgradable until the list is refreshed', () => {
  const { con, world } = stale();
  assert.doesNotMatch(con('apt list --upgradable').out, /upgradable from/);
  assert.match(con('sudo apt upgrade -y').out, /0 upgraded/);
  assert.equal(world.server.updates.length, 2);
  assert.match(con('sudo apt update').out, /2 packages can be upgraded/);
  assert.match(con('apt list --upgradable').out, /openssl\/stable 3\.0\.2 .*upgradable from: 3\.0\.1/);
});

test('upgrade asks first, and a new kernel asks for a restart', () => {
  const { con, world } = stale();
  con('sudo apt update');
  assert.match(con('apt upgrade').out, /Permission denied/);
  assert.match(con('sudo apt upgrade').out, /Do you want to continue/);
  assert.match(con('n').out, /Abort/);
  assert.equal(world.server.updates.length, 2);
  assert.match(con('sudo apt upgrade', 'y').out, /2 upgraded/);
  assert.equal(world.server.updates.length, 0);
  assert.match(con('cat /var/run/reboot-required').out, /restart required/);
  assert.match(con('sudo apt upgrade').out, /0 upgraded/);
  assert.match(con('apt list --upgradable').out, /^Listing\.\.\. Done$/);
});

test('a restart brings back only what is enabled', () => {
  const { con, lap, world } = stale();
  con('sudo apt update', 'sudo apt upgrade -y', 'sudo systemctl disable nginx', 'cd /tmp');
  lap('ssh learner@pocket', 'yes', 'pocket');
  assert.equal(world.session('laptop').machine, 'server');
  assert.match(con('reboot').out, /authentication required/i);
  assert.match(con('sudo reboot').out, /restart/i);
  assert.equal(world.server.boots, 1);
  assert.equal(world.server.services.nginx.active, false);
  assert.equal(world.server.services.ssh.active, true);
  assert.equal(world.session('laptop').machine, 'laptop');
  assert.equal(world.session('console').cwd, '/home/learner');
  assert.ok(!world.server.fs.exists('/var/run/reboot-required'));
});

test('a restart typed over ssh ends that login', () => {
  const { lap, world } = stale();
  const out = lap('ssh learner@pocket', 'yes', 'pocket', 'sudo reboot').out;
  assert.match(out, /closed/);
  assert.equal(world.session('laptop').machine, 'laptop');
  assert.match(lap('sudo reboot').out, /laptop/);
});

test('asking reboot for help does not restart the server', () => {
  const { con, world } = stale();
  assert.notEqual(con('sudo reboot --help').exit, 0);
  assert.equal(world.server.boots, 0);
  assert.match(con('systemctl reboot').out, /authentication required/i);
});
