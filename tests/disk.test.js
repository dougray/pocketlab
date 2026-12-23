// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';
import { World } from '../web/sim/world.js';

const ROOT = { name: 'root', groups: ['root'] };
const BIG = '/var/log/camera/debug.log';

// A server whose disk has been filled to the last byte by one log.
const full = () => {
  const s = setup();
  const { fs } = s.world.server;
  fs.mkdir('/var/log/camera', ROOT, 0o750);
  fs.write(BIG, 'DEBUG frame\n', ROOT);
  fs.inflate(BIG, fs.capacity - fs.used());
  return s;
};

test('df shows how full the disk is', () => {
  const { con } = setup();
  assert.match(con('df -h').out, /Size\s+Used\s+Avail\s+Use%.*\n\/dev\/root\s+16G\s+3\.0G\s+13G\s+19%\s+\//);
  assert.match(full().con('df -h').out, /16G\s+16G\s+0\s+100% \//);
});

test('df takes a path, as people often type it', () => {
  const { con } = setup();
  assert.match(con('df -h /').out, /\/dev\/root/);
  assert.match(con('df -h nowhere').out, /No such file/);
});

test('a full disk has no room for a directory, and nano checks permission first', () => {
  const { con } = full();
  assert.match(con('mkdir x').out, /No space left on device/);
  assert.match(con(`nano ${BIG}`).out, /Permission denied/);
});

test('du adds up directories and needs permission to look inside', () => {
  const { con } = full();
  const out = con('sudo du -h /var').out;
  assert.match(out, /^13G\t\/var\/log\/camera$/m);
  assert.match(out, /^13G\t\/var$/m);
  assert.match(con('du -h /var').out, /cannot read directory '\/var\/log\/camera': Permission denied/);
  assert.match(con('sudo du -sh /var/log').out, /^13G\t\/var\/log$/);
  assert.match(con('du -sh nowhere').out, /No such file/);
});

test('ls -lh gives sizes people can read', () => {
  const { con } = full();
  assert.match(con('sudo ls -lh /var/log/camera').out, /13G debug\.log/);
});

test('a full disk refuses anything that needs more room', () => {
  const { con, world } = full();
  const note = con('echo milk > note.txt');
  assert.notEqual(note.exit, 0);
  assert.match(note.out, /No space left on device/);
  assert.match(con('cp /etc/hostname copy').out, /No space left on device/);
  assert.ok(!world.server.fs.exists('/home/learner/copy') || world.server.fs.read('/home/learner/copy', ROOT) === '');
});

test('emptying the big file frees the room', () => {
  const { con, world } = full();
  assert.match(con(`truncate -s 0 ${BIG}`).out, /Permission denied/);
  assert.equal(con(`sudo truncate -s 0 ${BIG}`).exit, 0);
  assert.equal(world.server.fs.stat(BIG, ROOT).size, 0);
  assert.equal(con('echo milk > note.txt').exit, 0);
  assert.match(con('df -h').out, /19%/);
});

test('adding to a big file or saving the game keeps its size', () => {
  const { con, world } = full();
  const before = world.server.fs.stat(BIG, ROOT).size;
  con('sudo su', `echo more >> ${BIG}`, 'exit');
  assert.ok(world.server.fs.stat(BIG, ROOT).size >= before);
  const again = World.from(JSON.parse(JSON.stringify(world)));
  assert.equal(again.server.fs.stat(BIG, ROOT).size, world.server.fs.stat(BIG, ROOT).size);
  assert.match(con(`sudo nano ${BIG}`).out, /too large/);
});

test('truncate only empties files, and says so otherwise', () => {
  const { con } = full();
  assert.notEqual(con(`sudo truncate -s 5G ${BIG}`).exit, 0);
  assert.notEqual(con('truncate note.txt').exit, 0);
  assert.match(con('sudo truncate -s 0 /var/log').out, /Is a directory/);
});
