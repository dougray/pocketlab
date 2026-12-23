// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { PEOPLE, ROOT, WORDS, account, choice, content, prepare, ran } from './checks.js';
import { parseArchive } from '../sim/commands/tar.js';

const KEYS = '/home/learner/.ssh/authorized_keys';

const gone = (world, v) => !world.server.users.has(v.name);
const keyLines = world => (content(world.server, KEYS) ?? '').split('\n').map(line => line.trim());
// A key is its second word; the name after it is only a label.
const keyOf = line => line.split(/\s+/)[1];
// Their key is out of your account, and the one your laptop has now is in it.
function clean(world, v) {
  const mine = content(world.laptop, '/home/you/.ssh/id_ed25519.pub');
  const words = keyLines(world).flatMap(line => line.split(/\s+/));
  return !words.includes(keyOf(v.theirs)) && mine !== null && keyLines(world).some(line => keyOf(line) === keyOf(mine));
}

// An archive anywhere under your own home that holds their work.
function packed(world, v, dir = '/home/learner') {
  const { fs } = world.server;
  return fs.list(dir, ROOT).some(name => {
    const path = `${dir}/${name}`;
    if (fs.stat(path, ROOT).type === 'dir') return packed(world, v, path);
    return Boolean(parseArchive(fs.read(path, ROOT))?.some(e => e.c === v.work));
  });
}

// What was typed on the laptop since the keys file was last changed.
function since(world) {
  const changed = /^((sudo\s+)?(nano|rm|mv|cp|truncate)\b|save\b|.*>).*authorized_keys/;
  const last = world.log.map(e => changed.test(e.line.trim())).lastIndexOf(true);
  return world.log.slice(last + 1).filter(e => e.machine === 'laptop');
}

export default {
  id: 'lesson16',
  title: 'When someone leaves',
  screen: 'console',
  setup(world, pick) {
    const name = pick(PEOPLE);
    const password = `${pick(WORDS)}-${pick(WORDS)}`;
    const v = { name, work: `The ${pick(WORDS)} project notes by ${name}\n` };
    prepare(world, ['sudo apt update', 'sudo apt install -y openssh-server']);
    for (const line of ['ssh-keygen', '', '', 'ssh-copy-id learner@pocket', 'yes', 'pocket']) world.run('laptop', line);
    const { fs } = world.server;
    v.mine = fs.read(KEYS, ROOT).trim();
    // while they worked here, their own key was let into your account to "save time"
    v.theirs = `ssh-ed25519 PRETEND${world.random()} ${name}@oldphone`;
    fs.write(KEYS, v.theirs + '\n', ROOT, { append: true });
    account(world, name, password);
    fs.write(`/home/${name}/project-notes.txt`, v.work, ROOT);
    fs.chown(`/home/${name}/project-notes.txt`, name, name, ROOT);
    prepare(world, [`su ${name}`, password, 'crontab -e']);
    world.save('console', `/var/spool/cron/crontabs/${name}`, `0 2 * * * /home/${name}/send-files.sh\n`);
    prepare(world, ['exit']);
    return v;
  },
  steps: [
    {
      task: v => `Your teammate ${v.name} has left. Before you touch anything, find out what their account is allowed to do.`,
      hint: () => 'The command is "id", followed by the account name.',
      why: 'Know what an account can do before you remove it: that tells you how much to check afterwards.',
      check: (world, v) => gone(world, v) || ran(world, new RegExp(`^(sudo\\s+)?(id(\\s+-Gn)?|groups)\\s+${v.name}\\b`)),
      question: {
        ask: v => `Which group lets ${v.name} act as root? (type its name)`,
        accept: answer => answer === 'sudo',
      },
    },
    {
      task: v => `Shut the front door first, without deleting anything: lock ${v.name}'s password.`,
      hint: () => '"passwd" has an option for locking: a small L. It needs sudo, and the account name.',
      why: 'Locking is quick and can be undone. It stops the password only; SSH keys still work.',
      check: (world, v) => gone(world, v) || world.server.users.isLocked(v.name),
    },
    {
      task: v => `The team will still need their work. Pack their whole home directory (/home/${v.name}) into an archive in your own home.`,
      hint: () => 'tar, with the options c, z and f: first the archive name, then the directory. Their files are private, so use sudo. If you already removed the files they are gone for good, as on a real server: press Start over.',
      why: 'Deleting is permanent. Take the copy first, and agree who may read it.',
      check: packed,
    },
    {
      task: v => `An account can leave work running behind it. Look at ${v.name}'s scheduled jobs, then remove them.`,
      hint: () => 'crontab takes -u and a name to work on another account (with sudo): -l lists, -r removes.',
      why: 'A forgotten job keeps sending, copying or deleting long after its owner has gone. Read it before you remove it.',
      check: (world, v) => !world.server.fs.exists(`/var/spool/cron/crontabs/${v.name}`),
    },
    {
      task: v => `Now remove ${v.name}'s account, and their home directory with it.`,
      hint: () => '"deluser" has an option to --remove-home. It needs sudo. If the account is already gone and its directory is not, rm with -r removes it.',
      why: 'With no account there is nothing to log in to, and no sudo rights left behind.',
      check: (world, v) => gone(world, v) && !world.server.fs.exists(`/home/${v.name}`),
    },
    {
      task: () => 'Their account is gone, but are they? Keys that may log in as you are listed in .ssh/authorized_keys in your home. Read it.',
      hint: () => 'cat shows a file. Each line is one key, and ends with who made it.',
      why: 'A key put into another account does not leave with its owner. That login would still work.',
      check: (world, v) => clean(world, v) || ran(world, /^(sudo\s+)?(cat|nano|less|head|tail|grep)\b.*authorized_keys/),
      question: {
        ask: () => 'Whose key is in there that should not be? (type the name)',
        accept: (answer, v) => answer === v.name || answer === `${v.name}@oldphone`,
      },
    },
    {
      task: v => `Take ${v.name}'s key out of that file. Keep your own: it is the line that ends you@laptop.`,
      hint: () => 'Open the file with nano, delete that one line, and save. If you lose your own line, send your key again from the laptop with ssh-copy-id (the password is pocket).',
      why: 'On a real server, check every account that stays for keys, and change any shared password the person knew.',
      check: clean,
    },
    {
      task: () => 'Check you have not shut yourself out: from the laptop, log in over SSH as learner.',
      hint: () => 'ssh, then the user, an @ sign and the server name, pocket. If you are already logged in, type exit and log in again.',
      why: 'Your way in still works, and theirs is gone: password, account, jobs and keys.',
      check: (world, v) => clean(world, v) && world.session('laptop').machine === 'server' && world.session('laptop').user === 'learner'
        && since(world).some(e => /^ssh\b/.test(e.line.trim())),
      question: choice('With only their password locked, could their SSH key still log them in?', ['yes', 'no'], 'a'),
    },
  ],
};
