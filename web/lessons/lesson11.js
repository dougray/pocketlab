// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { ROOT, WORDS, choice, content, ran } from './checks.js';
import { parseArchive } from '../sim/commands/tar.js';

const home = '/home/learner/';

// Does the archive hold every one of the directory's files, with what they said?
const holds = (world, v) => {
  const text = content(world.server, home + v.archive);
  const entries = text === null ? null : parseArchive(world.server.fs.read(home + v.archive, ROOT));
  return Boolean(entries) && v.files.every(f => entries.some(e => e.p === `${v.dir}/${f.name}` && e.c?.trim() === f.text));
};
const restored = (world, v) => v.files.every(f => content(world.server, `${home}${v.dir}/${f.name}`) === f.text);

export default {
  id: 'lesson11',
  title: 'Backups',
  screen: 'console',
  setup(world, pick) {
    const dir = pick(['notes', 'recipes', 'projects', 'garden']);
    const files = [pick(WORDS), pick(WORDS)].map((word, i) => ({ name: `${word}${i}.txt`, text: `keep the ${pick(WORDS)} safe` }));
    const { fs } = world.server;
    fs.mkdir(home + dir, { name: 'learner', groups: ['learner'] });
    for (const f of files) fs.write(`${home}${dir}/${f.name}`, f.text + '\n', { name: 'learner', groups: ['learner'] });
    return { dir, files, archive: `${dir}.tar.gz` };
  },
  steps: [
    {
      task: v => `Pack the directory ${v.dir}, and everything in it, into one archive file called ${v.archive} in your home.`,
      hint: () => 'tar packs files into one archive. Its options are letters: c (create), z (compress) and f (file). The archive name comes right after f, then what to pack.',
      why: 'One file is easy to copy, move or send somewhere safe. A directory of many files is not.',
      check: (world, v) => holds(world, v),
    },
    {
      task: () => 'Look inside the archive, without unpacking it, to check your files are really in there.',
      hint: () => 'Same tool, with t (list) in place of c.',
      why: 'A backup you have never looked at is only a hope. Always check what went in.',
      check: (world, v) => ran(world, /^tar /, e => e.out.includes(`${v.dir}/${v.files[0].name}`)),
    },
    {
      task: v => `Disaster! Delete the directory ${v.dir}, and everything in it, as if by mistake.`,
      hint: () => 'The remove command needs its recursive option for a directory.',
      why: 'Mistakes like this happen to everyone. This is exactly why backups exist.',
      check: (world, v) => !world.server.fs.exists(home + v.dir) && holds(world, v),
    },
    {
      task: () => 'Get it all back from the archive.',
      hint: () => 'Same tool again, with x (extract) in place of c. Name the same archive.',
      why: 'tar puts everything back where it was, with the same permissions.',
      check: (world, v) => restored(world, v),
    },
    {
      task: v => `Keep a second copy of ${v.archive} in /tmp. Pretend /tmp is a different disk.`,
      hint: () => 'The copy command takes the file, then where it should go.',
      why: 'One copy is not a backup. Keep another somewhere else, ideally on another machine too.',
      check: (world, v) => content(world.server, '/tmp/' + v.archive) === content(world.server, home + v.archive) && content(world.server, home + v.archive) !== null,
      question: choice('If your only backup is on the same disk as the original, which accident does it NOT protect you from?', ['deleting a file by mistake', 'the whole disk failing', 'changing a file the wrong way'], 'b'),
    },
  ],
};
