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
  for (const [line, why] of [['listen 80x;', /host not found in "80x"/], ['listen eighty;', /host not found/], ['listen 70000;', /invalid port/], ['listen 80', /not terminated/],
    ['lisen 80;', /unknown directive "lisen"/], ['Listen 80;', /unknown directive "Listen"/], ['listen 80;\n  listen 8x;', /host not found/],
    ['listen 80 root /x;', /invalid parameter "root"/]]) {
    const { con, world } = setup();
    con('sudo apt update', 'sudo apt install -y nginx');
    world.server.fs.write('/etc/nginx/nginx.conf', `server {\n  ${line}\n}\n`, { name: 'root', groups: ['root'] });
    assert.match(con('sudo systemctl restart nginx').out, /failed/, line);
    assert.match(con('systemctl status nginx').out, /Active: failed/, line);
    assert.match(con('tail /var/log/nginx/error.log').out, /Permission denied/, line);
    assert.match(con('sudo tail /var/log/nginx/error.log').out, why, line);
    assert.match(con('journalctl -u nginx').out, why, line);
    assert.match(con('sudo tail -n 1 /var/log/nginx/error.log').out, /nginx\.conf:[23]/, line);
    world.server.fs.write('/etc/nginx/nginx.conf', 'server {\n  listen 8080 default_server; # the web\n}\n', { name: 'root', groups: ['root'] });
    assert.equal(con('sudo systemctl start nginx').exit, 0);
    assert.match(con('systemctl status nginx').out, /active \(running\)/);
    assert.equal(world.server.services.nginx.port, 8080);
  }
});

const conf = (world, body) => world.server.fs.write('/etc/nginx/nginx.conf', body, { name: 'root', groups: ['root'] });
const web = () => {
  const s = setup();
  s.con('sudo apt update', 'sudo apt install -y nginx');
  return s;
};

test('the listen lines real nginx accepts are accepted', () => {
  for (const [body, port] of [['server {\n  listen [::]:80;\n}', 80], ['server {\n  listen 127.0.0.1:8000;\n}', 8000],
    ['server {\n  listen *:8080;\n}', 8080], ['server {\n  listen 80 http2;\n}', 80], ['server { listen 81; root /var/www/html; }', 81],
    ['server {\n  listen 82;}', 82], ['server {\n  root /var/www/html;\n}', 80]]) {
    const { con, world } = web();
    conf(world, body + '\n');
    assert.equal(con('sudo systemctl restart nginx').exit, 0, body);
    assert.equal(world.server.services.nginx.port, port, body);
  }
});

test('a reload with a bad file fails and the old site keeps serving', () => {
  const { con, world } = web();
  conf(world, 'server {\n  listen 8x;\n}\n');
  assert.match(con('sudo systemctl reload nginx').out, /failed/);
  assert.match(con('systemctl status nginx').out, /active \(running\)/);
  assert.equal(con('curl localhost').exit, 0);
  con('sudo systemctl stop nginx');
  assert.match(con('sudo systemctl reload nginx').out, /not active/);
  assert.equal(world.server.services.nginx.active, false);
});

test('visits are written in the access log, and lesson checks are not', () => {
  const { con, lap, world } = web();
  con('curl localhost/menu.html');
  lap('curl http://pocket');
  world.visit();
  const log = con('sudo cat /var/log/nginx/access.log').out.split('\n');
  assert.equal(log.length, 2);
  assert.match(log[0], /^127\.0\.0\.1 09:00 "GET \/menu\.html" 404$/);
  assert.match(log[1], /^192\.0\.2\.20 09:01 "GET \/" 200$/);
  world.visit({ log: true });
  assert.equal(con('sudo cat /var/log/nginx/access.log').out.split('\n').length, 3);
  assert.match(con('tail /var/log/nginx/access.log').out, /Permission denied/);
});

test('losing the log directory breaks logging, not the server', () => {
  const { con, world } = web();
  con('sudo rm -r /var/log');
  assert.equal(con('curl localhost').exit, 0);
  assert.doesNotThrow(() => world.visit({ log: true }));
  assert.equal(con('sudo systemctl restart nginx').exit, 0);
});
