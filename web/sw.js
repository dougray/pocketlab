// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Keeps the whole app for offline use. All files of one version are cached together, so versions never mix.
const CACHE = 'pocketlab-f3cc2c22582d';
const FILES = [
  'icon-180.png',
  'icon-192.png',
  'icon-512.png',
  'index.html',
  'lessons/checks.js',
  'lessons/engine.js',
  'lessons/index.js',
  'lessons/lesson1.js',
  'lessons/lesson10.js',
  'lessons/lesson11.js',
  'lessons/lesson12.js',
  'lessons/lesson13.js',
  'lessons/lesson14.js',
  'lessons/lesson15.js',
  'lessons/lesson16.js',
  'lessons/lesson17.js',
  'lessons/lesson18.js',
  'lessons/lesson19.js',
  'lessons/lesson2.js',
  'lessons/lesson3.js',
  'lessons/lesson4.js',
  'lessons/lesson5.js',
  'lessons/lesson6.js',
  'lessons/lesson7.js',
  'lessons/lesson8.js',
  'lessons/lesson9.js',
  'logo.png',
  'manifest.webmanifest',
  'sim/commands/copy.js',
  'sim/commands/cron.js',
  'sim/commands/disk.js',
  'sim/commands/files.js',
  'sim/commands/logs.js',
  'sim/commands/net.js',
  'sim/commands/packages.js',
  'sim/commands/processes.js',
  'sim/commands/services.js',
  'sim/commands/ssh.js',
  'sim/commands/tar.js',
  'sim/commands/users.js',
  'sim/fs.js',
  'sim/sha256.js',
  'sim/shell.js',
  'sim/users.js',
  'sim/world.js',
  'style.css',
  'theme.js',
  'ui/app.js',
  'ui/storage.js',
  'ui/text.js'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE)
    .then(cache => cache.addAll(['./', ...FILES].map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith('pocketlab-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith(caches.open(CACHE)
    .then(cache => cache.match(event.request, { ignoreSearch: true }))
    .then(hit => hit ?? fetch(event.request)));
});
