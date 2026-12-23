// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PAGE, ROOT, WORDS, ran } from './checks.js';

export default {
  id: 'lesson1',
  title: 'Looking around',
  screen: 'console',
  setup(world, pick) {
    const v = { dir: pick(['notes', 'papers', 'inbox', 'attic']), file: pick(['readme.txt', 'welcome.txt', 'letter.txt']), word: pick(WORDS) };
    const { fs } = world.server;
    const actor = world.server.users.actor('learner');
    fs.mkdir(`/home/learner/${v.dir}`, actor);
    fs.write(`/home/learner/${v.dir}/${v.file}`, `Well found. The word is ${v.word}.\n`, actor);
    return v;
  },
  steps: [
    {
      task: () => 'You are at the keyboard of your server. Find out which directory (folder) you are in.',
      hint: () => 'The command is short for "print working directory".',
      why: 'Every command runs from somewhere. /home/learner is your own space, also written ~.',
      check: world => ran(world, /^pwd$/),
    },
    {
      task: () => 'See what is here.',
      hint: () => 'Two letters, short for "list".',
      why: 'Listing before acting is the habit that keeps you out of trouble.',
      check: world => ran(world, /^ls\b/),
    },
    {
      task: v => `Move into the directory called ${v.dir}.`,
      hint: () => 'The command is short for "change directory"; give it the name.',
      why: 'Typed with two dots (..) it goes up one directory. Typed on its own it takes you home.',
      check: (world, v) => world.session('console').cwd === `/home/learner/${v.dir}`,
    },
    {
      task: v => `Read what is inside ${v.file}.`,
      hint: () => 'The command is the first three letters of "catalogue". Give it the file name.',
      why: 'Most of a Linux server is plain text files you can read like this.',
      check: (world, v) => ran(world, /^cat\b/, e => e.exit === 0 && e.out.includes(v.word)),
      question: { ask: () => 'What is the word in the file?', accept: (answer, v) => answer === v.word },
    },
    {
      task: () => 'Look up how the listing command works, in the built-in manual.',
      hint: () => 'The manual command is three letters; follow it with the name of the command you want to read about.',
      why: 'The manual is on the server itself, so it works with no internet.',
      check: world => ran(world, /^man \S+/),
    },
  ],
};
