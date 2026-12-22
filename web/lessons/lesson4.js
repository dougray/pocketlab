// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { ROOT, WORDS, account, mode, ran } from './checks.js';

const home = name => `/home/learner/${name}`;

export default {
  id: 'lesson4',
  title: 'Permissions',
  screen: 'console',
  setup(world, pick) {
    const v = { secret: `${pick(WORDS)}-pin.txt`, script: `${pick(['backup', 'report', 'cleanup'])}.sh`, other: pick(['guest', 'visitor', 'intern']) };
    const { fs, users } = world.server;
    const actor = users.actor('learner');
    fs.write(home(v.secret), 'the safe code is 4821\n', actor);
    fs.write(home(v.script), 'echo tidying up\n', actor);
    account(world, v.other, 'pocket', { sudo: false });
    return v;
  },
  steps: [
    {
      task: () => 'List your home directory in the long form, which shows who may do what.',
      hint: () => 'The listing command takes the option -l, for "long".',
      why: 'In -rw-r--r-- the first three letters are for the owner, the next three for the group, the last three for everyone else.',
      check: world => ran(world, /^ls .*-\S*l/),
    },
    {
      task: v => `Anyone can read ${v.secret}. Make it readable and writable by you only.`,
      hint: () => 'chmod changes a file\'s permissions, also called its mode. Read is 4 and write is 2, and there is one digit each for owner, group and others.',
      why: '600 means read and write for the owner, nothing for anyone else. Private files and keys should look like this.',
      check: (world, v) => mode(world.server, home(v.secret)) === 0o600,
    },
    {
      task: v => `Let yourself run ${v.script} as a program.`,
      hint: () => 'Give the user (u) the execute (+x) permission with chmod.',
      why: 'A file only runs if it has the x permission.',
      check: (world, v) => (mode(world.server, home(v.script)) & 0o100) !== 0,
    },
    {
      task: v => `Hand ${v.secret} over to the user ${v.other}.`,
      hint: () => 'chown changes the owner: give it the new owner, then the file. Only the administrator may.',
      why: 'The owner, not the person who made the file, is who the first three permissions apply to.',
      check: (world, v) => world.server.fs.exists(home(v.secret)) && world.server.fs.stat(home(v.secret), ROOT).owner === v.other,
    },
    {
      task: () => 'Now try to read that file yourself, and see what happens.',
      hint: () => 'Use the same command you use to read any file.',
      why: '"Permission denied" is Linux doing its job. Check who owns the file and its permissions before reaching for sudo.',
      check: (world, v) => world.log.some(e => e.line.includes(v.secret) && /Permission denied/.test(e.out) && /^cat\b/.test(e.line.trim())),
      question: {
        ask: () => 'Name a user who can still read that file.',
        accept: (answer, v) => answer === v.other || answer === 'root',
      },
    },
  ],
};
