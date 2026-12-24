// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { World } from '../web/sim/world.js';

const DROPIN = '/etc/systemd/system/nginx.service.d/override.conf';
const make = () => {
  const s = setup();
  s.con('sudo apt update', 'sudo apt install -y nginx openssh-server');
  s.nginx = () => s.world.server.services.nginx;
  s.pid = () => Number(s.con('pgrep nginx').out);
  s.override = text => {
    s.con('sudo systemctl edit nginx');
    return s.world.save('console', DROPIN, text);
  };
  return s;
};

test('status shows the main process, and each start gets a new number', () => {
  const { con, pid } = make();
  const first = pid();
  assert.match(con('systemctl status nginx').out, new RegExp(`Main PID: ${first} \\(nginx\\)`));
  con('sudo systemctl restart nginx');
  assert.notEqual(pid(), first);
});

test('a killed service stays down unless systemd is told to restart it', () => {
  const { con, nginx, pid } = make();
  con(`sudo kill -9 ${pid()}`);
  assert.equal(nginx().active, false);
  assert.equal(con('systemctl is-failed nginx').out, 'failed');
  assert.match(con('journalctl -u nginx').out, /code=killed, status=9\/KILL/);
});

test('systemctl edit makes the drop-in and applies it on saving', () => {
  const { con, nginx, pid, override } = make();
  assert.match(con('systemctl edit nginx').out, /authentication required/);
  assert.equal(override('[Service]\nRestart=on-failure\n').exit, 0);
  assert.equal(con('systemctl show -p Restart nginx').out, 'Restart=on-failure');
  assert.match(con('systemctl cat nginx').out, /override\.conf[\s\S]*Restart=on-failure/);
  const before = pid();
  con(`sudo kill -9 ${before}`);
  assert.equal(nginx().active, true);
  assert.notEqual(pid(), before);
  assert.match(con('journalctl -u nginx').out, /restart counter is at 1/);
});

test('on-failure leaves a clean stop alone, and HUP only reloads', () => {
  const { con, nginx, pid, override } = make();
  override('[Service]\nRestart=on-failure\n');
  con(`sudo kill -HUP ${pid()}`);
  assert.equal(nginx().active, true);
  con(`sudo kill ${pid()}`);
  assert.equal(nginx().active, false);
  con('sudo systemctl start nginx', 'sudo systemctl stop nginx');
  assert.equal(nginx().active, false);
  override('[Service]\nRestart=always\n');
  con('sudo systemctl start nginx', `sudo kill ${pid()}`);
  assert.equal(nginx().active, true);
});

test('a file written by hand waits for daemon-reload, and nonsense is ignored', () => {
  const { con, world } = make();
  const show = () => con('systemctl show -p Restart nginx').out;
  con('sudo mkdir /etc/systemd', 'sudo mkdir /etc/systemd/system', 'sudo mkdir /etc/systemd/system/nginx.service.d', `sudo nano ${DROPIN}`);
  world.save('console', DROPIN, '[Service]\nRestart=on-failure\n');
  assert.equal(show(), 'Restart=no');
  assert.equal(con('systemctl daemon-reload').exit, 1);
  assert.equal(con('sudo systemctl daemon-reload').exit, 0);
  assert.equal(show(), 'Restart=on-failure');
  for (const text of ['Restart=always\n', '[Service]\nRestart=sometimes\n', '[Service]\n# Restart=always\n']) {
    world.server.fs.write(DROPIN, text, { name: 'root', groups: ['root'] });
    con('sudo systemctl daemon-reload');
    assert.equal(show(), 'Restart=no', text);
  }
});

test('a service that cannot start again gives up, and the policy survives saving and reboot', () => {
  const { con, world, nginx, pid, override } = make();
  override('[Service]\nRestart=on-failure\n');
  assert.equal(World.from(JSON.parse(JSON.stringify(world))).server.services.nginx.restart, 'on-failure');
  con('sudo systemctl enable nginx', 'sudo reboot');
  assert.equal(con('systemctl show -p Restart nginx').out, 'Restart=on-failure');
  world.server.fs.write('/etc/nginx/nginx.conf', 'nonsense;\n', { name: 'root', groups: ['root'] });
  con(`sudo kill -9 ${pid()}`);
  assert.equal(nginx().active, false);
  assert.match(con('journalctl -u nginx').out, /repeated too quickly/);
});

test('ssh already restarts after a crash, as Debian sets it up', () => {
  const { con, world } = make();
  assert.equal(con('systemctl show -p Restart ssh').out, 'Restart=on-failure');
  con(`sudo kill -9 ${con('pgrep sshd').out}`);
  assert.equal(world.server.services.ssh.active, true);
});

test('installing again picks the drop-in back up, as installing reloads the units', () => {
  const { con, override } = make();
  override('[Service]\nRestart=on-failure\n');
  con('sudo apt remove -y nginx', 'sudo apt install -y nginx');
  assert.equal(con('systemctl show -p Restart nginx').out, 'Restart=on-failure');
});

test('mistakes in the override file are reported in the log', () => {
  const { con, override } = make();
  const cases = [
    ['Restart=on-failure\n', /outside of section/],
    ['[service]\nRestart=on-failure\n', /Unknown section 'service'/],
    ['[Service]\nrestart=on-failure\n', /Unknown key name 'restart'/],
    ['[Service]\nRestart=on-failure # keep up\n', /ignoring: on-failure # keep up/],
  ];
  for (const [text, said] of cases) {
    override(text);
    assert.match(con('journalctl -u nginx').out, said, text);
    assert.equal(con('systemctl show -p Restart nginx').out, 'Restart=no', text);
  }
});

test('the usual other forms work too', () => {
  const { con, nginx, pid, override } = make();
  for (const form of ['journalctl -xeu nginx', 'journalctl -u nginx.service --no-pager', 'journalctl -u nginx -n 2',
    'journalctl --unit=nginx', 'systemctl status nginx --no-pager', 'systemctl show -pRestart nginx',
    'systemctl show --property=Restart nginx']) assert.equal(con(form).exit, 0, form);
  assert.equal(con('journalctl -u nginx -n 1').out.split('\n').length, 1);
  override('[Service]\nRestart=on-failure\n');
  for (const [n, form] of ['sudo systemctl kill -s KILL nginx', 'sudo systemctl kill --signal=SIGKILL nginx', `sudo kill -SEGV PID`].entries()) {
    assert.equal(con(form.replace('PID', pid())).exit, 0, form);
    assert.equal(nginx().autoRestarts, n + 1, form);
  }
});

test('HUP makes nginx read its settings again', () => {
  const { con, nginx, world, pid } = make();
  world.server.fs.write('/etc/nginx/nginx.conf', 'server {\n  listen 8080;\n}\n', { name: 'root', groups: ['root'] });
  con(`sudo kill -HUP ${pid()}`);
  assert.equal(nginx().port, 8080);
  assert.equal(nginx().active, true);
});

test('a directory among the drop-in files is not read', () => {
  const { con, override } = make();
  con('sudo systemctl edit nginx', 'sudo mkdir /etc/systemd/system/nginx.service.d/x.conf');
  assert.equal(override('[Service]\nRestart=always\n').exit, 0);
  assert.equal(con('sudo systemctl daemon-reload').exit, 0);
  assert.equal(con('systemctl cat nginx').exit, 0);
});
