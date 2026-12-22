// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PEOPLE, WORDS, choice, ran } from './checks.js';

export default {
  id: 'lesson3',
  title: 'Users and sudo',
  screen: 'console',
  setup(world, pick) {
    return { name: pick(PEOPLE), password: `${pick(WORDS)}-${pick(WORDS)}` };
  },
  steps: [
    {
      task: () => 'Find out which user you are.',
      hint: () => 'Ask it as one word with no spaces: who am I?',
      why: 'What you may do depends on who you are logged in as.',
      check: world => ran(world, /^(whoami|id)$/),
    },
    {
      task: v => `Create a user called ${v.name}. Invent a password for practice, never a real one.`,
      hint: () => 'The command reads "add user". Only the administrator, an account called root, may do this. Putting sudo in front runs a command as root.',
      why: 'One account per person means you can see who did what, and remove one without touching the rest.',
      check: (world, v) => world.server.users.has(v.name),
    },
    {
      task: v => `Let ${v.name} act as administrator by adding them to the sudo group.`,
      hint: () => 'usermod changes a user. You need its options for "append" (-a) and "groups" (-G), then the group, then the user.',
      why: 'Membership of the sudo group is what allows a user to run commands as root. A group is a named list of users. Without -a, their other groups would be replaced.',
      check: (world, v) => world.server.users.has(v.name) && world.server.users.canSudo(v.name),
    },
    {
      task: v => `Become ${v.name}.`,
      hint: () => 'The command is short for "switch user". It asks for that user\'s password.',
      why: 'Your prompt changes to show who you are now.',
      check: (world, v) => world.session('console').user === v.name,
    },
    {
      task: () => 'Prove that this user can act as root: run the "who am I" command with administrator rights.',
      hint: () => 'Put sudo in front of the command from the first step.',
      why: 'sudo runs one command as root and then you are yourself again.',
      check: (world, v) => world.log.some(e => e.user === v.name && /^sudo (whoami|id)$/.test(e.line.trim()) && e.exit === 0),
    },
    {
      task: () => 'Go back to being learner.',
      hint: () => 'Leave this login: the word you would look for on a door.',
      why: 'Leave a login as soon as you are finished with it.',
      check: world => world.session('console').user === 'learner' && world.screens.console.length === 1,
      question: choice('Why not work as root all the time?', ['root is slower', 'one mistake or bad program could damage everything', 'root cannot install software'], 'b'),
    },
  ],
};
