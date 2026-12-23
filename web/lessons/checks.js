// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// What lessons ask about the pretend machines.

export const ROOT = { name: 'root', groups: ['root'] };
export const PAGE = '/var/www/html/index.html';

// A command that was typed (and, unless told otherwise, worked).
export const ran = (world, pattern, test = e => e.exit === 0) => world.log.some(e => pattern.test(e.line.trim()) && test(e));

// What a file says, or null when there is no file there (a directory is not one).
export const content = (machine, path) => (machine.fs.exists(path) && machine.fs.stat(path, ROOT).type !== 'dir' ? machine.fs.read(path, ROOT).trim() : null);
export const mode = (machine, path) => (machine.fs.exists(path) ? machine.fs.stat(path, ROOT).mode : 0);
// The first rule for this port that applies to the laptop, whether or not the firewall is on yet.
export const allows = (world, port) => world.server.firewall.rules
  .find(r => r.port === port && (!r.from || r.from === world.laptop.address))?.action === 'allow';

// Sets up a lesson's starting point by typing commands on the server's screen.
export function prepare(world, lines) {
  for (const line of lines) world.run('console', line);
}

// An account to work with, made directly.
export function account(world, name, password, { sudo = true } = {}) {
  const { users, fs } = world.server;
  users.add(name);
  users.setPassword(name, password);
  if (sudo) users.addToGroup(name, 'sudo');
  fs.mkdir('/home/' + name, ROOT, 0o700);
  fs.chown('/home/' + name, name, name, ROOT);
}

export const choice = (question, options, right) => ({
  ask: () => `${question} ${options.map((o, i) => `${'abc'[i]}) ${o}`).join('  ')}`,
  accept: answer => answer === right || answer === right + ')',
});

export const PEOPLE = ['ada', 'linus', 'grace', 'alan', 'radia', 'ken', 'barbara', 'dennis'];
export const WORDS = ['otter', 'maple', 'comet', 'harbor', 'pepper', 'quartz', 'willow', 'ember'];

export function webCanRead(machine, path) {
  try {
    machine.fs.read(path, { name: 'www-data', groups: ['www-data'] });
    return true;
  } catch {
    return false;
  }
}
