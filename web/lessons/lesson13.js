// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PAGE, ROOT, WORDS, choice, content, mode, prepare, ran } from './checks.js';

const CONFIG = '/etc/nginx/nginx.conf';
const REQUIRED = '/var/run/reboot-required';

const upgraded = world => world.server.updated && world.server.updates.length === 0;
const restarted = world => world.server.boots > 0 && mode(world.server, REQUIRED) === 0;

// The page was fetched, and it was after the last restart.
const served = (world, v) => {
  const boot = world.log.map(e => e.exit === 0 && /\breboot( now)?$/.test(e.line.trim())).lastIndexOf(true);
  return world.log.slice(boot + 1).some(e => /^(sudo\s+)?curl\b/.test(e.line.trim()) && e.out.includes(v.message));
};

export default {
  id: 'lesson13',
  title: 'Updating the server',
  screen: 'console',
  setup(world, pick) {
    const v = { message: `The ${pick(WORDS)} library is open` };
    prepare(world, ['sudo apt update', 'sudo apt install -y nginx', 'sudo systemctl disable nginx']);
    world.server.fs.write(PAGE, `<h1>${v.message}</h1>\n`, ROOT);
    const patch = pick([3, 5, 7]);
    world.server.updates = [
      { name: 'openssl', from: `3.0.${patch}`, to: `3.0.${patch + 1}` },
      { name: 'curl', from: `7.88.${patch}`, to: `7.88.${patch + 1}` },
      { name: 'linux-image', from: `6.1.${patch}`, to: `6.1.${patch + 1}` },
    ];
    world.server.updated = false;
    return v;
  },
  steps: [
    {
      task: () => 'This server runs a small website and has not been updated in a while. First, refresh the list of software it knows about.',
      hint: () => 'The same first step as before installing anything: apt, with sudo.',
      why: 'Until the list is refreshed, the server does not know that anything newer exists.',
      check: world => world.server.updated,
    },
    {
      task: () => 'See which programs have a newer version waiting, before you change anything.',
      hint: () => 'apt can "list" software. Add the option --upgradable to see only what has a newer version.',
      why: 'Look first. You should know what is about to change on your server.',
      check: world => upgraded(world) || ran(world, /^(sudo )?apt list\b/, e => e.out.includes('upgradable from')),
    },
    {
      task: () => `Keep a copy of the web server's settings, ${CONFIG}, in your home, named nginx.conf.bak.`,
      hint: () => 'The copy command takes the file, then the new name.',
      why: 'If an update breaks something, you want the settings that worked.',
      check: world => content(world.server, CONFIG) !== null && content(world.server, '/home/learner/nginx.conf.bak') === content(world.server, CONFIG),
    },
    {
      task: () => 'Install the newer versions.',
      hint: () => 'apt again, with the action "upgrade". It changes the system, so it needs sudo, and it asks before it starts.',
      why: 'Most updates fix mistakes that someone could use to break in. That is why servers are updated often.',
      check: upgraded,
    },
    {
      task: () => `Some updates, such as a new kernel, only work after a restart. This server leaves a note about it in ${REQUIRED}. Read it.`,
      hint: () => 'Use the same command you use to read any file.',
      why: 'The kernel is the core of Linux: the old one keeps running until the server restarts. Not every system leaves this note, so after a new kernel, restart anyway.',
      check: world => ran(world, /reboot-required/, e => e.out.includes('restart required')) || (upgraded(world) && restarted(world)),
    },
    {
      task: () => 'Before you restart: make sure the web server will start again by itself.',
      hint: () => 'It is running now, but look at its status: is it enabled? systemctl can enable it.',
      why: 'The classic mistake: a service started by hand, gone after the next restart.',
      check: world => Boolean(world.server.services.nginx?.enabled),
    },
    {
      task: () => 'Now restart the server.',
      hint: () => 'The command is short for "boot again": re, then boot. It needs sudo.',
      why: 'Every login ends and every service stops. Real admins warn people first, and pick a quiet time.',
      check: restarted,
    },
    {
      task: () => 'The server is back. Prove the website came back too, by fetching its page.',
      hint: () => 'curl, and the name a machine uses for itself. If it is refused, look at the web server\'s status.',
      why: 'An update is not finished until you have checked that everything still works.',
      check: served,
      question: choice('Why update a server often?', ['to make its disk bigger', 'to fix security holes and bugs before someone uses them', 'so that it never needs restarting'], 'b'),
    },
  ],
};
