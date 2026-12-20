// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { WORDS, choice, content } from './checks.js';

const at = (v, name) => `/home/learner/${v.dir}/${name}`;

export default {
  id: 'lesson2',
  title: 'Files',
  screen: 'console',
  setup(world, pick) {
    const word = pick(WORDS);
    return { dir: pick(['project', 'garden', 'kitchen', 'workshop']), file: `${word}.txt`, copy: `${word}.bak`, renamed: `${word}-final.txt`, text: `remember the ${pick(WORDS)}` };
  },
  steps: [
    {
      task: v => `Make a new directory called ${v.dir} in your home.`,
      hint: () => 'The command is short for "make directory".',
      why: 'Keeping related files in one directory makes them easy to copy or remove together.',
      check: (world, v) => world.server.fs.exists(`/home/learner/${v.dir}`),
    },
    {
      task: v => `Inside ${v.dir}, create a file named ${v.file} containing exactly: ${v.text}`,
      hint: () => 'Either use the nano editor, or print the text with echo and send it into the file with a > sign.',
      why: 'A single > replaces a file; >> adds to the end. Mixing them up is a classic way to lose work.',
      check: (world, v) => content(world.server, at(v, v.file)) === v.text,
    },
    {
      task: v => `Make a copy of it in the same directory, called ${v.copy}.`,
      hint: () => 'The copy command is two letters. It takes what to copy, then the new name.',
      why: 'Copy a configuration file before changing it, and you can always go back.',
      check: (world, v) => content(world.server, at(v, v.copy)) === v.text,
    },
    {
      task: v => `Rename ${v.file} to ${v.renamed}.`,
      hint: () => 'Renaming and moving are the same command, short for "move".',
      why: 'On Linux a rename is just a move to a new name.',
      check: (world, v) => content(world.server, at(v, v.renamed)) !== null && content(world.server, at(v, v.file)) === null,
    },
    {
      task: v => `Delete the copy, ${v.copy}.`,
      hint: () => 'The command is short for "remove".',
      why: 'There is no waste bin. Read the line twice before you press Enter.',
      check: (world, v) => content(world.server, at(v, v.renamed)) !== null && content(world.server, at(v, v.copy)) === null,
      question: {
        ask: () => 'Can you get a removed file back from a waste bin? (yes or no)',
        accept: answer => answer === 'no' || answer === 'n',
      },
    },
  ],
};
