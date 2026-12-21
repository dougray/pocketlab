// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

const garden = () => {
  const s = setup();
  s.con('mkdir garden', 'echo "tomatoes" > garden/plan.txt', 'mkdir garden/seeds', 'echo "basil" > garden/seeds/list.txt');
  return s;
};

test('an archive lists what it holds', () => {
  const { con } = garden();
  assert.equal(con('tar -czf garden.tar.gz garden').exit, 0);
  const listed = con('tar -tzf garden.tar.gz');
  assert.equal(listed.exit, 0);
  assert.deepEqual(listed.out.split('\n'), ['garden/', 'garden/plan.txt', 'garden/seeds/', 'garden/seeds/list.txt']);
});

test('the option letters work with or without the dash, and verbose names each file', () => {
  const { con } = garden();
  assert.equal(con('tar czf a.tgz garden').exit, 0);
  assert.equal(con('tar -tf a.tgz').exit, 0);
  assert.match(con('tar -cvzf b.tgz garden').out, /garden\/plan\.txt/);
});

test('a removed directory comes back from its archive, contents and permissions too', () => {
  const { world, con } = garden();
  con('chmod 600 garden/plan.txt', 'tar -czf garden.tar.gz garden', 'rm -r garden');
  assert.ok(!world.server.fs.exists('/home/learner/garden'));
  assert.equal(con('tar -xzf garden.tar.gz').exit, 0);
  assert.equal(con('cat garden/seeds/list.txt').out, 'basil');
  assert.match(con('ls -l garden').out, /-rw------- .*plan\.txt/);
});

test('mistakes get Linux-style messages', () => {
  const { con } = garden();
  assert.notEqual(con('tar garden').exit, 0);
  assert.notEqual(con('tar -czf').exit, 0);
  assert.notEqual(con('tar -cxf a.tgz garden').exit, 0);
  assert.match(con('tar -tzf nothing.tgz').out, /No such file or directory/);
  con('echo "just words" > plain.txt');
  assert.match(con('tar -tzf plain.txt').out, /does not look like/);
  assert.notEqual(con('tar -czf a.tgz missing').exit, 0);
  assert.notEqual(con('tar -czf a.tgz ../x').exit, 0);
  assert.notEqual(con('tar -C /tmp -xzf a.tgz').exit, 0);
});

test('a leading slash is dropped, as real tar does', () => {
  const { con } = garden();
  con('tar -czf a.tgz /home/learner/garden');
  assert.match(con('tar -tzf a.tgz').out, /^home\/learner\/garden\/$/m);
});

test('an archive never packs itself', () => {
  const { con } = garden();
  con('tar -czf garden/self.tgz garden');
  assert.doesNotMatch(con('tar -tzf garden/self.tgz').out, /self\.tgz/);
});

test('files you may not read are not packed, and an unsafe archive is refused', () => {
  const { world, con } = garden();
  con('chmod 000 garden/plan.txt');
  assert.match(con('tar -czf a.tgz garden').out, /Permission denied/);
  // an archive made by hand with a path that climbs out of the folder
  const evil = 'pocketlab-tar 1\n' + JSON.stringify([{ p: '../evil.txt', c: 'x', m: 420 }]);
  world.server.fs.write('/home/learner/evil.tgz', evil, { name: 'learner', groups: ['learner'] });
  assert.notEqual(con('tar -xzf evil.tgz').exit, 0);
  assert.ok(!world.server.fs.exists('/home/evil.txt'));
  for (const bad of ['pocketlab-tar 1\n[{"p":5}]', 'pocketlab-tar 1\n{', 'pocketlab-tar 1\n[{"p":"a","c":"x","m":99999}]']) {
    world.server.fs.write('/home/learner/bad.tgz', bad, { name: 'learner', groups: ['learner'] });
    assert.notEqual(con('tar -tzf bad.tgz').exit, 0);
  }
});

test('tar is in the manual', () => {
  assert.match(setup().con('man tar').out, /tar/);
});
