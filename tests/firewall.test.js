// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { World } from '../web/sim/world.js';

const walled = () => {
  const s = setup();
  s.con('sudo apt update', 'sudo apt install -y nginx openssh-server ufw', 'sudo ufw allow ssh', 'sudo ufw allow 80', 'sudo ufw allow 23', 'sudo ufw enable', 'y');
  return s;
};
const login = lap => lap('ssh learner@pocket', 'yes', 'pocket');

test('rules can be deleted by name or by number', () => {
  const { con } = walled();
  assert.match(con('sudo ufw delete allow 23').out, /Rule deleted/);
  assert.doesNotMatch(con('sudo ufw status').out, /^23 /m);
  assert.match(con('sudo ufw delete allow 23').out, /non-existent/);
  assert.match(con('sudo ufw status numbered').out, /\[ 2\] 80\s+ALLOW IN\s+Anywhere/);
  assert.match(con('sudo ufw delete 2').out, /Deleting:\s+allow 80[\s\S]*\(y\|n\)/);
  assert.match(con('y').out, /Rule deleted/);
  assert.doesNotMatch(con('sudo ufw status').out, /^80 /m);
  assert.match(con('sudo ufw delete 9').out, /non-existent/);
  con('sudo ufw delete 1', 'n');
  assert.match(con('sudo ufw status').out, /^22 /m);
});

test('a rule can be for one address only', () => {
  const { con, lap, world } = walled();
  assert.match(con('sudo ufw allow from 192.0.2.99 to any port 22').out, /Rule added/);
  con('sudo ufw delete allow ssh');
  assert.match(lap('ssh learner@pocket').out, /timed out/);
  con('sudo ufw allow from 192.0.2.20 to any port 22', 'sudo ufw delete allow from 192.0.2.99 to any port 22');
  assert.match(con('sudo ufw status').out, /^22\s+ALLOW\s+192\.0\.2\.20$/m);
  login(lap);
  assert.equal(world.session('laptop').machine, 'server');
  const again = World.from(JSON.parse(JSON.stringify(world)));
  assert.deepEqual(again.server.firewall, world.server.firewall);
});

test('deleting a rule keeps the open login but refuses new ones, and a repeat is skipped', () => {
  const { con, lap, world } = walled();
  login(lap);
  assert.equal(lap('sudo ufw delete allow ssh').out, 'Rule deleted');
  assert.equal(world.session('laptop').machine, 'server');
  lap('exit');
  assert.match(lap('ssh learner@pocket').out, /timed out/);
  assert.match(con('sudo ufw allow 80').out, /Skipping adding existing rule/);
});

test('the first rule that matches wins, and verbose status shows the default', () => {
  const { con, lap } = walled();
  con('sudo ufw deny 80', 'sudo ufw allow from 192.0.2.20 to any port 80');
  assert.match(lap('curl pocket').out, /timed out/);
  assert.match(con('sudo ufw status verbose').out, /Default: deny \(incoming\)/);
  assert.match(con('sudo ufw allow from nowhere to any port 22').out, /ERROR/);
  assert.match(con('sudo ufw delete').out, /usage|ERROR/);
});
