// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

function server(seed) {
  const s = setup(seed);
  s.con('sudo apt update', 'sudo apt install -y nginx openssh-server ufw');
  return s;
}

test('a firewalled port times out from the laptop but answers locally', () => {
  const { con, lap, world } = server();
  con('sudo ufw allow ssh', 'sudo ufw enable', 'y');
  assert.match(con('curl localhost').out, /Welcome to nginx/);
  assert.deepEqual(world.visit(), { ok: false, reason: 'timeout' });
  assert.match(lap('curl pocket').out, /timed out/);
  con('sudo ufw allow 80');
  assert.equal(world.visit().ok, true);
  assert.match(lap('curl http://pocket/').out, /Welcome to nginx/);
});

test('stopped and unreadable give different failures', () => {
  const { con, world } = server();
  con('sudo systemctl stop nginx');
  assert.equal(world.visit().reason, 'refused');
  con('sudo systemctl start nginx', 'sudo chmod 600 /var/www/html/index.html');
  assert.equal(world.visit().reason, 'forbidden');
});

test('ssh needs the server package', () => {
  const { lap } = setup();
  assert.match(lap('ssh learner@pocket').out, /Connection refused/);
});

test('ssh with a password, with a host check, and three strikes', () => {
  const { lap, world } = server();
  assert.match(lap('ssh learner@pocket').out, /authenticity/);
  assert.equal(lap('yes').secret, true);
  assert.match(lap('wrong', 'wrong', 'wrong').out, /Permission denied/);
  assert.equal(world.prompt('laptop'), 'you@laptop:~$ ');
  lap('ssh learner@pocket', 'pocket');
  assert.equal(world.prompt('laptop'), 'learner@pocket:~$ ');
  lap('exit');
  assert.equal(world.prompt('laptop'), 'you@laptop:~$ ');
});

test('after copying a key no password is asked, and passwords can be turned off', () => {
  const { lap, con, world } = server();
  lap('ssh-keygen', '', '');
  lap('ssh-copy-id learner@pocket', 'yes', 'pocket');
  lap('ssh learner@pocket');
  assert.equal(world.prompt('laptop'), 'learner@pocket:~$ ');
  lap('exit');
  con('sudo nano /etc/ssh/sshd_config');
  world.save('console', '/etc/ssh/sshd_config', 'Port 22\nPasswordAuthentication no\n');
  con('sudo systemctl restart ssh');
  lap('ssh learner@pocket');
  assert.equal(world.prompt('laptop'), 'learner@pocket:~$ ');
});

test('with passwords off and no key you are shut out', () => {
  const { lap, con, world } = server();
  con('sudo nano /etc/ssh/sshd_config');
  world.save('console', '/etc/ssh/sshd_config', 'PasswordAuthentication no\n');
  con('sudo systemctl restart ssh');
  assert.match(lap('ssh learner@pocket', 'yes').out, /Permission denied \(publickey\)/);
});

test('enabling the firewall without allowing ssh cuts the session but not the console', () => {
  const { lap, con, world } = server();
  lap('ssh learner@pocket', 'yes', 'pocket');
  assert.match(lap('sudo ufw enable').out, /may disrupt existing ssh connections/);
  assert.match(lap('y').out, /Connection to pocket closed/);
  assert.equal(world.prompt('laptop'), 'you@laptop:~$ ');
  assert.match(lap('ssh learner@pocket').out, /timed out/);
  assert.equal(con('whoami').out, 'learner');
});

test('ss lists what is listening', () => {
  const { con } = server();
  const out = con('sudo ss -tlnp').out;
  assert.match(out, /0\.0\.0\.0:22/);
  assert.match(out, /0\.0\.0\.0:80/);
});
