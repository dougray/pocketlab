// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import test from 'node:test';
import assert from 'node:assert/strict';
import { setup } from './helpers.js';

const file = () => {
  const s = setup();
  s.con('echo "one apple" > f', 'echo "two Pears" >> f', 'echo "three apples" >> f', 'echo four >> f');
  return s;
};

test('head and tail show the two ends of a file', () => {
  const { con } = file();
  assert.equal(con('tail -n 2 f').out, 'three apples\nfour');
  assert.equal(con('tail -n2 f').out, 'three apples\nfour');
  assert.equal(con('tail -2 f').out, 'three apples\nfour');
  assert.equal(con('head -n 1 f').out, 'one apple');
  assert.equal(con('tail f').out.split('\n').length, 4);
  assert.equal(con('tail -n 0 f').out, '');
  assert.equal(con('tail nothing').exit, 1);
  assert.equal(con('tail -n lots f').exit, 1);
  assert.equal(con('tail').exit, 1);
});

test('grep keeps the lines that hold a word', () => {
  const { con } = file();
  assert.equal(con('grep apple f').out, 'one apple\nthree apples');
  assert.equal(con('grep -i pears f').out, 'two Pears');
  assert.equal(con('grep -c apple f').out, '2');
  assert.equal(con('grep -n four f').out, '4:four');
  assert.equal(con('grep banana f').exit, 1);
  assert.equal(con('grep apple nothing').exit, 2);
  assert.equal(con('grep apple').exit, 2);
});

test('reading a file you may not read is refused', () => {
  const { con } = setup();
  con('sudo touch /tmp/s', 'sudo chmod 600 /tmp/s');
  assert.match(con('tail /tmp/s').out, /Permission denied/);
  assert.match(con('grep a /tmp/s').out, /Permission denied/);
});

test('a bad listen line stops nginx, and the logs say which line', () => {
  for (const [line, why] of [['listen 80x;', /invalid port in "80x"/], ['listen 70000;', /invalid port/], ['listen 80', /not terminated/]]) {
    const { con, world } = setup();
    con('sudo apt update', 'sudo apt install -y nginx');
    world.server.fs.write('/etc/nginx/nginx.conf', `server {\n  ${line}\n}\n`, { name: 'root', groups: ['root'] });
    assert.match(con('sudo systemctl restart nginx').out, /failed/, line);
    assert.match(con('systemctl status nginx').out, /Active: failed/, line);
    assert.match(con('tail /var/log/nginx/error.log').out, why, line);
    assert.match(con('journalctl -u nginx').out, why, line);
    assert.match(con('tail -n 1 /var/log/nginx/error.log').out, /nginx\.conf:2/, line);
    world.server.fs.write('/etc/nginx/nginx.conf', 'server {\n  listen 8080 default_server; # the web\n}\n', { name: 'root', groups: ['root'] });
    assert.equal(con('sudo systemctl start nginx').exit, 0);
    assert.match(con('systemctl status nginx').out, /active \(running\)/);
    assert.equal(world.server.services.nginx.port, 8080);
  }
});
