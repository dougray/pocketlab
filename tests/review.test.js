// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { LessonRun } from '../web/lessons/engine.js';
import { LESSONS } from '../web/lessons/index.js';

test('a failure while answering a question is reported, not thrown', () => {
  const { con } = setup();
  con('sudo apt update', 'sudo rm -r /var/www');
  const r = con('sudo apt install nginx', 'y');
  assert.match(r.out, /No such file or directory|Setting up nginx/);
  assert.equal(con('whoami').out, 'learner');
});

test('sudo asks an added user for their own password, and only then does the work', () => {
  const { con, world } = setup();
  con('sudo adduser zed', 'z-pass', 'z-pass', 'sudo usermod -aG sudo zed', 'su zed', 'z-pass');
  const asked = con('sudo whoami');
  assert.match(asked.out, /\[sudo\] password for zed/);
  assert.equal(asked.secret, true);
  assert.ok(!world.log.some(e => e.line === 'sudo whoami'), 'logged before it ran');
  assert.match(con('wrong').out, /Sorry, try again/);
  assert.equal(con('z-pass').out, 'root');
  assert.ok(world.log.some(e => e.line === 'sudo whoami' && e.out === 'root'));
  assert.equal(con('sudo whoami').out, 'root', 'asked again straight away');
});

test('a question is never written into a redirected file', () => {
  const { con, world } = setup();
  con('sudo apt update', 'sudo apt install nginx > out.txt');
  assert.ok(!world.server.fs.exists('/home/learner/out.txt'));
});

test('ssh survives the server software being removed mid-login', () => {
  const { con, lap } = setup();
  con('sudo apt update', 'sudo apt install -y openssh-server');
  lap('ssh learner@pocket');
  con('sudo apt remove openssh-server');
  assert.match(lap('yes').out, /Connection refused/);
});

test('habits match Debian', () => {
  const { con, lap, world } = setup();
  assert.match(con('sudo cd /root').out, /sudo: cd: command not found/);
  assert.match(con('sudo exit').out, /command not found/);
  assert.match(con('sudo passwd').out, /New password/);
  con('toor-pass', 'toor-pass');
  assert.ok(world.server.users.checkPassword('root', 'toor-pass'));
  assert.ok(world.server.users.checkPassword('learner', 'pocket'));
  con('sudo adduser bob', 'b', 'b', 'sudo adduser bob sudo');
  assert.ok(world.server.users.canSudo('bob'));
  con('sudo apt update', 'sudo apt install -y openssh-server nginx');
  assert.match(lap('curl Pocket').out, /Welcome/);
  assert.match(lap('ssh root@Pocket', 'yes', 'toor-pass').out, /Permission denied/);
  assert.equal(world.prompt('laptop'), 'you@laptop:~$ ');
});

test('lesson 9 accepts any fix that lets the web server read the page', () => {
  const run = new LessonRun(LESSONS[8], { seed: 2 });
  for (const line of [`curl pocket:${run.vars.port}`]) run.world.run('laptop', line);
  run.after();
  run.world.run('console', 'sudo systemctl start nginx');
  run.after();
  run.world.run('console', 'sudo chown www-data /var/www/html/index.html');
  run.after();
  assert.equal(run.step, 3);
});
