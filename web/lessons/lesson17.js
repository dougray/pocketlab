// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { ROOT, WORDS, choice, content, prepare, ran } from './checks.js';
import { parseArchive } from '../sim/commands/tar.js';
import { sha256 } from '../sim/sha256.js';

const SERVER = '/home/learner/';
const LAPTOP = '/home/you/';

// What a file says, to the last character, or null when there is none.
const raw = (machine, path) => (content(machine, path) === null ? null : machine.fs.read(path, ROOT));

// Does the archive at this path hold every one of the directory's files?
function holds(machine, path, v) {
  const text = raw(machine, path);
  const entries = text === null ? null : parseArchive(text);
  return Boolean(entries) && v.files.every(f => entries.some(e => e.p === `${v.dir}/${f.name}` && e.c?.trim() === f.text));
}
// Is there a fingerprint beside it that matches it, naming the file alone so it still works elsewhere?
const summed = (machine, dir, v) => {
  const archive = raw(machine, dir + v.archive);
  if (archive === null) return false;
  const line = new RegExp(`^${sha256(archive)} [ *](\\./)?${v.archive.replace('.', '\\.')}$`, 'm');
  return line.test(content(machine, dir + v.sums) ?? '');
};
// The laptop's home and every folder in it.
function folders(world, dir = LAPTOP) {
  const { fs } = world.laptop;
  return [dir, ...fs.list(dir.slice(0, -1), ROOT)
    .filter(name => fs.stat(dir + name, ROOT).type === 'dir')
    .flatMap(name => folders(world, `${dir}${name}/`))];
}
const onServer = (world, v) => holds(world.server, SERVER + v.archive, v);
// the copy that survives whatever happens to the server
const away = (world, v) => folders(world).some(dir => holds(world.laptop, dir + v.archive, v));
const checkable = (world, v) => folders(world).some(dir => holds(world.laptop, dir + v.archive, v) && summed(world.laptop, dir, v));
const restored = (world, v) => v.files.every(f => content(world.server, `${SERVER}${v.dir}/${f.name}`) === f.text);

export default {
  id: 'lesson17',
  title: 'Backups on another machine',
  screen: 'console',
  setup(world, pick) {
    const dir = pick(['notes', 'recipes', 'projects', 'garden']);
    const files = [pick(WORDS), pick(WORDS)].map((word, i) => ({ name: `${word}${i}.txt`, text: `keep the ${pick(WORDS)} safe` }));
    prepare(world, ['sudo apt update', 'sudo apt install -y openssh-server']);
    // the laptop's key is already on the server, so copying asks for no password
    for (const line of ['ssh-keygen', '', '', 'ssh-copy-id learner@pocket', 'yes', 'pocket']) world.run('laptop', line);
    const { fs, users } = world.server;
    const learner = users.actor('learner');
    fs.mkdir(SERVER + dir, learner);
    for (const f of files) fs.write(`${SERVER}${dir}/${f.name}`, f.text + '\n', learner);
    return { dir, files, archive: `${dir}.tar.gz`, sums: `${dir}.sha256` };
  },
  steps: [
    {
      task: v => `A copy on the same disk is not much of a backup. Start on the server: pack the directory ${v.dir} into an archive called ${v.archive}.`,
      hint: () => 'tar, with the options c, z and f: the archive name first, then what to pack.',
      why: 'One file is easy to move, and easy to check.',
      check: (world, v) => onServer(world, v) || away(world, v),
    },
    {
      task: v => `Before it travels, take its fingerprint: save the SHA-256 checksum of ${v.archive} into a file called ${v.sums}.`,
      hint: () => 'The command is sha256sum, followed by the file. The > sign sends what it prints into another file. Run it from your home and give just the file\'s name, not a full path.',
      why: 'The same file always gives the same fingerprint. Change one letter and it is completely different.',
      check: (world, v) => summed(world.server, SERVER, v) || checkable(world, v),
    },
    {
      task: v => `Switch to the laptop. Copy both ${v.archive} and ${v.sums} from the server to the laptop.`,
      hint: () => 'scp copies over SSH: the source first, then where to put it. A file on the server is written learner@pocket:name, and a single dot means "here". Nothing left on the server to copy? Press Start over.',
      why: 'The laptop reaches in and takes the copy. The server has no way into the laptop to delete it. Keep older copies too, so a bad one cannot overwrite a good one.',
      check: checkable,
    },
    {
      task: () => 'Still on the laptop, check that what arrived is exactly what left.',
      hint: () => 'sha256sum again, with c for check, and the name of the fingerprint file.',
      why: 'OK means the copy matches, character for character. Check when you make a backup, not on the day you need it.',
      check: (world, v) => away(world, v) && ran(world, /^sha256sum\s/, e => e.machine === 'laptop' && e.exit === 0 && e.out.includes(`${v.archive}: OK`)),
    },
    {
      task: v => `Now the disaster. Go back to the server and delete both the directory ${v.dir} and the archive ${v.archive}.`,
      hint: () => 'The remove command needs its recursive option for a directory. If the only copies are gone already, that is how it goes for real: press Start over.',
      why: 'As far as the server is concerned, it is all gone. This is the moment a backup is for.',
      check: (world, v) => away(world, v) && !world.server.fs.exists(SERVER + v.dir) && !world.server.fs.exists(SERVER + v.archive),
    },
    {
      task: () => 'Send the archive from the laptop back to your home on the server.',
      hint: () => 'scp again, the other way round: the file here first, then learner@pocket: with nothing after the colon, which means your home there.',
      why: 'A backup only counts once you can get it back.',
      check: (world, v) => away(world, v) && (onServer(world, v) || restored(world, v)),
    },
    {
      task: () => 'On the server, unpack it and get your files back.',
      hint: () => 'tar once more, with x (extract) in place of c.',
      why: 'Your files are back, from a machine the disaster never touched.',
      check: restored,
      question: choice('The server\'s disk dies completely. Which copy still helps?', ['one in /tmp on the server', 'the one on the laptop', 'the archive beside the files'], 'b'),
    },
  ],
};
