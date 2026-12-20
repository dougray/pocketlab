// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

test('installing before apt update fails as on Debian', () => {
  const { con } = setup();
  assert.match(con('sudo apt install -y nginx').out, /Unable to locate package nginx/);
});

test('installing nginx creates the page and starts the service', () => {
  const { con, world } = setup();
  con('sudo apt update', 'sudo apt install nginx', 'y');
  assert.ok(world.server.fs.exists('/var/www/html/index.html'));
  assert.equal(world.server.services.nginx.active, true);
  assert.equal(world.server.services.nginx.enabled, true);
  assert.match(con('systemctl status nginx').out, /active \(running\)/);
});

test('stopping a service shows in its log', () => {
  const { con } = setup();
  con('sudo apt update', 'sudo apt install -y nginx');
  assert.match(con('systemctl stop nginx').out, /Permission denied|Access denied|authentication required/i);
  con('sudo systemctl stop nginx');
  assert.match(con('journalctl -u nginx').out, /Stopped/);
  assert.match(con('systemctl status nginx').out, /inactive \(dead\)/);
});

test('a broken service fails to start and the log says why', () => {
  const { con, world } = setup();
  con('sudo apt update', 'sudo apt install -y nginx', 'sudo systemctl stop nginx');
  world.server.services.nginx.broken = 'bad line in the config';
  assert.match(con('sudo systemctl start nginx').out, /failed/);
  assert.match(con('journalctl -u nginx').out, /bad line in the config/);
});

test('an unknown package and unit are reported', () => {
  const { con } = setup();
  con('sudo apt update');
  assert.match(con('sudo apt install -y __proto__').out, /Unable to locate package/);
  assert.match(con('systemctl status toString').out, /could not be found/);
});
