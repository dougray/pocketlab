// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { setup } from './helpers.js';
import { sha256 } from '../web/sim/sha256.js';

const ROOT = { name: 'root', groups: ['root'] };
const make = () => {
  const s = setup();
  s.con('sudo apt update', 'sudo apt install -y openssh-server');
  s.world.server.fs.write('/home/learner/a.txt', 'alpha\n', ROOT);
  s.world.server.fs.chown('/home/learner/a.txt', 'learner', 'learner', ROOT);
  return s;
};
const read = (machine, path) => machine.fs.read(path, ROOT);

test('sha256 agrees with the real one at every length that changes the padding', () => {
  for (const n of [0, 1, 55, 56, 63, 64, 65, 1000]) {
    for (const text of ['x'.repeat(n), 'é'.repeat(n)]) {
      assert.equal(sha256(text), createHash('sha256').update(text, 'utf8').digest('hex'), `${n}`);
    }
  }
});

test('sha256sum prints a line, and -c checks it', () => {
  const { con, world } = make();
  assert.equal(con('sha256sum a.txt').out, `${sha256('alpha\n')}  a.txt`);
  con('sha256sum a.txt > a.sha256');
  assert.equal(con('sha256sum -c a.sha256').out, 'a.txt: OK');
  world.server.fs.write('/home/learner/a.txt', 'changed\n', ROOT);
  const bad = con('sha256sum --check a.sha256');
  assert.equal(bad.exit, 1);
  assert.match(bad.out, /a\.txt: FAILED[\s\S]*did NOT match/);
  con('rm a.txt');
  assert.match(con('sha256sum -c a.sha256').out, /FAILED open or read/);
  assert.equal(con('sha256sum -c nothing').exit, 1);
  assert.equal(con('echo hello > junk', 'sha256sum -c junk').exit, 1);
});

test('scp pulls from the server after the usual SSH questions', () => {
  const { lap, world } = make();
  assert.match(lap('scp learner@pocket:a.txt .').out, /continue connecting/);
  const asked = lap('yes');
  assert.equal(asked.secret, true);
  assert.equal(lap('pocket').exit, 0);
  assert.equal(read(world.laptop, '/home/you/a.txt'), 'alpha\n');
});

test('scp pushes back, takes several files, and renames', () => {
  const { lap, world } = make();
  lap('ssh-keygen', '', '', 'ssh-copy-id learner@pocket', 'yes', 'pocket');
  lap('echo one > one', 'echo two > two');
  assert.equal(lap('scp one two learner@pocket:').exit, 0);
  assert.equal(read(world.server, '/home/learner/two'), 'two');
  assert.equal(world.server.fs.stat('/home/learner/two', ROOT).owner, 'learner');
  assert.equal(lap('scp learner@pocket:/home/learner/one learner@pocket:two .').exit, 0);
  assert.equal(lap('scp learner@pocket:a.txt copy.txt').exit, 0);
  assert.equal(read(world.laptop, '/home/you/copy.txt'), 'alpha\n');
});

test('scp refuses what real scp would, and what Pocketlab does not pretend', () => {
  const { con, lap, world } = make();
  lap('ssh-keygen', '', '', 'ssh-copy-id learner@pocket', 'yes', 'pocket');
  assert.match(lap('scp learner@pocket:nothing .').out, /No such file/);
  assert.match(lap('scp learner@pocket:/root/x .').out, /Permission denied|No such file/);
  assert.match(lap('scp learner@pocket:/home/learner .').out, /not a regular file/);
  assert.match(lap('scp -r learner@pocket:x .').out, /does not pretend/);
  assert.match(lap('scp a b').out, /does not pretend/);
  assert.match(lap('scp onlyone').out, /usage/);
  assert.match(con('scp a.txt you@laptop:').out, /port 22: Connection refused/);
  con('sudo systemctl stop ssh');
  assert.match(lap('scp learner@pocket:a.txt .').out, /Connection refused/);
  assert.ok(!world.laptop.fs.exists('/home/you/a.txt'));
});

const keyed = () => {
  const s = make();
  s.lap('ssh-keygen', '', '', 'ssh-copy-id learner@pocket', 'yes', 'pocket');
  return s;
};

test('root cannot get in over scp when it cannot over ssh', () => {
  const { con, lap, world } = keyed();
  con('sudo passwd root', 'secretx', 'secretx');
  lap('echo mine > x');
  const result = lap('scp x root@pocket:/etc/hostname', 'secretx');
  assert.match(result.out, /Permission denied/);
  assert.equal(read(world.server, '/etc/hostname'), 'pocket\n');
  assert.match(lap('ssh-copy-id root@pocket', 'secretx').out, /Permission denied/);
});

test('a trailing slash means a directory that must be there', () => {
  const { lap, world } = keyed();
  assert.match(lap('scp learner@pocket:a.txt newdir/').out, /No such file or directory/);
  assert.ok(!world.laptop.fs.exists('/home/you/newdir'));
  assert.match(lap('scp learner@pocket:a.txt/ .').out, /Not a directory/);
  lap('echo y > y');
  assert.match(lap('scp y learner@pocket:nodir/').out, /No such file or directory/);
  assert.ok(!world.server.fs.exists('/home/learner/nodir'));
});

test('a private file stays private when it is copied', () => {
  const { con, lap, world } = keyed();
  con('echo s > sec', 'chmod 600 sec');
  lap('scp learner@pocket:sec .');
  assert.equal(world.laptop.fs.stat('/home/you/sec', ROOT).mode, 0o600);
});

test('-p and -q are accepted, and a forgotten colon is pointed out', () => {
  const { lap } = keyed();
  assert.equal(lap('scp -q learner@pocket:a.txt .').out, '');
  assert.equal(lap('scp -p learner@pocket:a.txt b.txt').exit, 0);
  assert.match(lap('scp b.txt learner@pocket').out, /colon after learner@pocket/);
});

test('sha256sum names the file it cannot read and carries on', () => {
  const { con } = make();
  const got = con('sha256sum nothing a.txt');
  assert.equal(got.exit, 1);
  assert.match(got.out, /sha256sum: nothing: No such file or directory/);
  assert.match(got.out, /  a\.txt$/);
});
