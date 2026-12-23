// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { ROOT, WORDS, choice, content, prepare, ran } from './checks.js';

const LOG = '/var/log/camera/debug.log';
const CONFIG = '/etc/camera.conf';
const NOTE = '/home/learner/note.txt';
const PHOTOS = '/var/backups/photos.tar.gz';

const full = world => world.server.fs.used() >= world.server.fs.capacity;
// the big log has not been dealt with yet
const piled = world => world.server.fs.huge(LOG);
const quiet = world => {
  const text = content(world.server, CONFIG) ?? '';
  return /^\s*level\s*=\s*(error|warn|info)\s*(#.*)?$/m.test(text) && !/^\s*level\s*=\s*debug\b/m.test(text);
};

export default {
  id: 'lesson14',
  title: 'A full disk',
  screen: 'console',
  setup(world, pick) {
    const v = { note: pick(WORDS) };
    const { fs } = world.server;
    for (const dir of ['/var/backups', '/var/log/camera']) fs.mkdir(dir, ROOT, dir === '/var/backups' ? 0o755 : 0o750);
    fs.write(CONFIG, '# how much the door camera writes to its log: error, warn, info or debug\nlevel=debug\n', ROOT);
    const frame = () => `DEBUG frame ${pick([1041, 2318, 5077, 8803])} checked, nothing moved`;
    fs.write(LOG, [frame(), frame(), frame(), frame()].join('\n') + '\n', ROOT);
    fs.write(PHOTOS, 'family photos\n', ROOT);
    fs.inflate(PHOTOS, 2 * 1024 ** 3);
    // the log has taken every last byte that was left
    fs.inflate(LOG, fs.capacity - fs.used());
    prepare(world, ['cd ~']);
    return v;
  },
  steps: [
    {
      task: v => `This server has started misbehaving. Try to save a note: put the word "${v.note}" in a file called note.txt in your home.`,
      hint: () => 'echo prints text, and > sends what it prints into a file.',
      why: '"No space left on device" means the disk is full. Programs that cannot write start failing in odd ways.',
      check: world => ran(world, /./, e => e.out.includes('No space left')) || !full(world),
    },
    {
      task: () => 'See how full the disk is.',
      hint: () => 'The command is short for "disk free". The option -h gives sizes you can read.',
      why: 'Use% says how full it is, and Avail how much room is left.',
      check: world => ran(world, /^(sudo\s+)?df\b/) || !piled(world),
    },
    {
      task: () => 'Find what is taking the room. Look through the directories under /var, where logs and backups live.',
      hint: () => 'The command is short for "disk usage". Use -h again. Some directories are private, so put sudo in front.',
      why: 'Each line is a directory and everything in it. Follow the biggest number downwards.',
      check: world => ran(world, /^(sudo\s+)?du\b/, e => e.exit === 0 && e.out.includes('camera')) || !piled(world),
    },
    {
      task: () => 'Look inside the directory that takes the most, and see which file is so big.',
      hint: () => 'List it with details and readable sizes: ls takes the options -l and -h together.',
      why: 'Know what a file is before you touch it. A big file is not always a useless one: the photos are big too.',
      check: world => ran(world, /^(sudo\s+)?(ls|du)\b/, e => e.exit === 0 && e.out.includes('debug.log')) || !piled(world),
    },
    {
      task: () => 'It is a log full of chatter. Empty it, and give the room back.',
      hint: () => 'truncate cuts a file to a size. Ask for size 0 with -s, then name the file. It needs sudo.',
      why: 'Emptying is the safer habit than removing: if a program still has a file open, removing it does not give the room back until that program restarts.',
      check: world => !full(world) && !world.server.fs.huge(LOG),
    },
    {
      task: () => `It will fill up again unless the camera writes less. Change its settings in ${CONFIG} from debug to info.`,
      hint: () => 'Edit the file with nano. It belongs to root.',
      why: 'Fix the cause, not only the symptom. On a real server you would then restart the program so it reads the change.',
      check: quiet,
    },
    {
      task: v => `Prove the server can save again: put "${v.note}" in note.txt in your home.`,
      hint: () => 'The same as your first try.',
      why: 'Always check that the thing that was broken now works.',
      check: (world, v) => Boolean(content(world.server, NOTE)?.includes(v.note)),
      question: choice('The disk is full. What do you do first?', ['delete the biggest thing you see', 'find out what is using the room', 'buy a new server'], 'b'),
    },
  ],
};
