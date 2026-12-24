// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { SimError } from '../fs.js';
import { no, ok, options, pathOf } from '../shell.js';
import { human } from './disk.js';

const MANUAL = {
  pwd: 'pwd - print the name of the working directory (where you are).',
  ls: 'ls [-l] [-a] [-h] [DIR] - list what is in a directory. -l gives details, -a shows hidden names, -h sizes you can read.',
  cd: 'cd [DIR] - change directory. cd .. goes up, cd on its own goes home.',
  cat: 'cat FILE - show what is inside a file.',
  head: 'head [-n NUMBER] FILE - show the first lines of a file.',
  tail: 'tail [-n NUMBER] FILE - show the last lines of a file. New log entries are at the end.',
  grep: 'grep [-i] [-n] WORD FILE - show only the lines that contain a word. -i ignores capitals, -n numbers them.',
  mkdir: 'mkdir [-p] DIR - make a directory.',
  touch: 'touch FILE - make an empty file.',
  cp: 'cp [-r] FROM TO - copy. -r copies a directory and everything in it.',
  mv: 'mv FROM TO - move or rename.',
  rm: 'rm [-r] [-f] NAME - remove. There is no waste bin: it is gone.',
  echo: 'echo TEXT - print text. echo TEXT > FILE writes it to a file, >> adds to the end.',
  nano: 'nano FILE - edit a file.',
  chmod: 'chmod MODE NAME - change permissions, for example u+x or 640.',
  chown: 'chown USER[:GROUP] NAME - change who owns something (needs sudo).',
  adduser: 'adduser NAME - create a user (needs sudo).',
  passwd: 'passwd [USER] - change a password. passwd -l USER locks it, -u unlocks it (needs sudo). SSH keys still work.',
  deluser: 'deluser [--remove-home] USER - remove an account, and with --remove-home its files too (needs sudo).',
  id: 'id [USER] - show which groups an account is in.',
  userdel: 'userdel [-r] USER - remove an account, and with -r its files too (needs sudo).',
  groups: 'groups [USER] - list the groups an account is in.',
  usermod: 'usermod -aG GROUP USER - add a user to a group. usermod -L USER locks the password, -U unlocks it (needs sudo).',
  sudo: 'sudo COMMAND - run one command as root, the all-powerful user.',
  su: 'su USER - become another user; exit comes back.',
  apt: 'apt update | upgrade | list --upgradable | install NAME | remove NAME - manage software (changes need sudo).',
  reboot: 'reboot - restart the server (needs sudo). Only services set to start at boot come back.',
  systemctl: 'systemctl status|start|stop|restart|enable|disable SERVICE - manage services. edit SERVICE changes its settings; cat and show -p Restart read them; daemon-reload reads files changed by hand.',
  journalctl: 'journalctl -u SERVICE - read what a service has logged.',
  curl: 'curl URL - fetch a web page and print it.',
  ss: 'ss -tlnp - show which ports are being listened on.',
  ufw: 'ufw status|enable|disable, ufw allow|deny PORT, ufw allow from ADDRESS to any port PORT, ufw delete allow PORT - the firewall (needs sudo).',
  ssh: 'ssh USER@HOST - log in to another computer.',
  'ssh-keygen': 'ssh-keygen - make a key pair, so you can log in without a password.',
  'ssh-copy-id': 'ssh-copy-id USER@HOST - give a computer your public key.',
  scp: 'scp SOURCE TARGET - copy files between computers over SSH. The far side is written USER@HOST:PATH.',
  sha256sum: 'sha256sum FILE - print a fingerprint of a file. sha256sum -c LIST checks files against saved ones.',
  ps: 'ps aux - list every running program, who runs it and how busy it is. ps -ef also works.',
  top: 'top - the busiest programs first.',
  uptime: 'uptime - how long the machine has run, and its load: roughly how many programs want the processor.',
  free: 'free -h - how much memory is in use.',
  kill: 'kill PID - ask a program to stop. kill -9 PID forces it.',
  nproc: 'nproc - how many processors there are.',
  pgrep: 'pgrep NAME - print the number (PID) of programs with that name.',
  pkill: 'pkill NAME - like kill, but by name.',
  tar: 'tar -czf ARCHIVE NAME... packs files into an archive; -tzf lists one; -xzf unpacks it here.',
  df: 'df [-h] - show how full the disk is. -h gives sizes you can read.',
  du: 'du [-s] [-h] DIR - show how much room each directory takes. -s gives only the total.',
  truncate: 'truncate -s 0 FILE - empty a file without removing it.',
  crontab: 'crontab -l | -e | -r - list, edit or remove your scheduled jobs (cron). -u USER works on another account (needs sudo).',
  exit: 'exit - leave the current login.',
};

function modeString(type, mode) {
  let s = type === 'dir' ? 'd' : '-';
  for (let shift = 6; shift >= 0; shift -= 3) {
    const bits = mode >> shift;
    s += (bits & 4 ? 'r' : '-') + (bits & 2 ? 'w' : '-') + (bits & 1 ? 'x' : '-');
  }
  return s;
}

const reason = (e) => { if (e instanceof SimError) return e.message; throw e; };

// Runs one action for each name, collecting the usual "cmd: cannot ...: why" lines.
function each(names, action, describe) {
  const errors = [];
  for (const name of names) {
    try {
      action(name);
    } catch (e) {
      errors.push(`${describe(name)}: ${reason(e)}`);
    }
  }
  return errors.length ? no(errors.join('\n')) : ok();
}

function ls(ctx, args) {
  const { flags, rest } = options('ls', args, { l: 'long', a: 'all', all: 'all', h: 'human' });
  const { fs } = ctx.machine;
  const out = [];
  const errors = [];
  for (const name of rest.length ? rest : ['.']) {
    try {
      const path = pathOf(ctx, name);
      const info = fs.stat(path, ctx.actor);
      let names = [name];
      if (info.type === 'dir') {
        names = fs.list(path, ctx.actor).filter(n => flags.has('all') || !n.startsWith('.'));
        if (flags.has('all')) names = ['.', '..', ...names];
        if (rest.length > 1) out.push(name + ':');
      }
      if (!flags.has('long')) {
        if (names.length) out.push(names.join('  '));
        continue;
      }
      for (const n of names) {
        const full = info.type === 'dir' ? pathOf({ ...ctx, session: { ...ctx.session, cwd: path } }, n.startsWith('~') ? './' + n : n) : path;
        const s = fs.stat(full, ctx.actor);
        out.push(`${modeString(s.type, s.mode)} 1 ${s.owner} ${s.group} ${String(flags.has('human') ? human(s.size) : s.size).padStart(5)} ${n}`);
      }
    } catch (e) {
      errors.push(`ls: cannot access '${name}': ${reason(e)}`);
    }
  }
  return { out: [...errors, ...out].join('\n'), exit: errors.length ? 2 : 0 };
}

function cd(ctx, args) {
  const target = args[0] ?? '~';
  const path = pathOf(ctx, target);
  try {
    const info = ctx.machine.fs.stat(path, ctx.actor);
    if (info.type !== 'dir') return no(`bash: cd: ${target}: Not a directory`);
    const x = info.owner === ctx.actor.name ? 0o100 : ctx.actor.groups.includes(info.group) ? 0o010 : 0o001;
    if (ctx.actor.name !== 'root' && !(info.mode & x)) return no(`bash: cd: ${target}: Permission denied`);
  } catch (e) {
    return no(`bash: cd: ${target}: ${reason(e)}`);
  }
  ctx.session.cwd = path;
  return ok();
}

function cat(ctx, args) {
  const { rest } = options('cat', args);
  if (!rest.length) return no('cat: give it a file to show');
  const out = [];
  let exit = 0;
  for (const name of rest) {
    try {
      out.push(ctx.machine.fs.read(pathOf(ctx, name), ctx.actor).replace(/\n$/, ''));
    } catch (e) {
      out.push(`cat: ${name}: ${reason(e)}`);
      exit = 1;
    }
  }
  return { out: out.join('\n'), exit };
}

function mkdir(ctx, args) {
  const { flags, rest } = options('mkdir', args, { p: 'parents' });
  if (!rest.length) return no('mkdir: missing operand');
  return each(rest, name => {
    const path = pathOf(ctx, name);
    if (!flags.has('parents')) return ctx.machine.fs.mkdir(path, ctx.actor);
    let sofar = '';
    for (const part of path.split('/').filter(Boolean)) {
      sofar += '/' + part;
      if (!ctx.machine.fs.exists(sofar)) ctx.machine.fs.mkdir(sofar, ctx.actor);
    }
  }, name => `mkdir: cannot create directory '${name}'`);
}

function touch(ctx, args) {
  const { rest } = options('touch', args);
  if (!rest.length) return no('touch: missing file operand');
  return each(rest, name => {
    const path = pathOf(ctx, name);
    if (!ctx.machine.fs.exists(path)) ctx.machine.fs.write(path, '', ctx.actor);
  }, name => `touch: cannot touch '${name}'`);
}

function transfer(ctx, args, name, spec) {
  const { flags, rest } = options(name, args, spec);
  if (rest.length !== 2) return no(`${name}: give it a source and a destination`);
  const { fs } = ctx.machine;
  const [from, to] = rest;
  const source = pathOf(ctx, from);
  let target = pathOf(ctx, to);
  return each([from], () => {
    const info = fs.stat(source, ctx.actor);
    if (fs.exists(target) && fs.stat(target, ctx.actor).type === 'dir') target += '/' + source.split('/').pop();
    if (source === target) throw new SimError('EINVAL', 'they are the same file');
    if (name === 'mv') fs.move(source, target, ctx.actor);
    else if (info.type === 'dir' && !flags.has('recursive')) throw new SimError('EISDIR', '-r not specified; omitting directory');
    else fs.copy(source, target, ctx.actor);
  }, () => `${name}: cannot ${name === 'mv' ? 'move' : 'copy'} '${from}' to '${to}'`);
}

function rm(ctx, args) {
  const { flags, rest } = options('rm', args, { r: 'recursive', R: 'recursive', recursive: 'recursive', f: 'force' });
  if (!rest.length) return flags.has('force') ? ok() : no('rm: missing operand');
  const errors = [];
  for (const name of rest) {
    const path = pathOf(ctx, name);
    if (path === '/') {
      errors.push("rm: it is dangerous to operate recursively on '/'");
      continue;
    }
    try {
      ctx.machine.fs.remove(path, ctx.actor, { recursive: flags.has('recursive') });
    } catch (e) {
      const why = reason(e);
      if (!(flags.has('force') && e.code === 'ENOENT')) errors.push(`rm: cannot remove '${name}': ${why}`);
    }
  }
  return errors.length ? no(errors.join('\n')) : ok();
}

function nano(ctx, args) {
  const { rest } = options('nano', args);
  if (rest.length !== 1) return no('nano: give it one file to edit');
  const path = pathOf(ctx, rest[0]);
  let text = '';
  try {
    text = ctx.machine.fs.read(path, ctx.actor);
    if (ctx.machine.fs.huge(path)) return no(`nano: ${rest[0]}: file too large to edit here`);
  } catch (e) {
    if (reason(e) && e.code !== 'ENOENT') return no(`nano: ${rest[0]}: ${e.message}`);
  }
  ctx.session.editing = { path, as: ctx.actor.name };
  return { out: '', exit: 0, edit: { path, text } };
}

function man(ctx, args) {
  if (!args.length) return no('What manual page do you want? For example: man ls');
  const page = Object.prototype.hasOwnProperty.call(MANUAL, args[0]) ? MANUAL[args[0]] : null;
  return page ? ok(page) : no('No manual entry for ' + args[0]);
}

export default {
  pwd: ctx => ok(ctx.session.cwd),
  ls,
  cd,
  cat,
  mkdir,
  touch,
  cp: (ctx, args) => transfer(ctx, args, 'cp', { r: 'recursive', R: 'recursive', recursive: 'recursive' }),
  mv: (ctx, args) => transfer(ctx, args, 'mv', {}),
  rm,
  nano,
  echo: (ctx, args) => ok(args.join(' ')),
  man,
  help: () => ok('Commands you can use here:\n' + Object.keys(MANUAL).join('  ') + '\nType man NAME to read about one.'),
  clear: () => ({ out: '', exit: 0, clear: true }),
  history: ctx => ok(ctx.session.history.map((line, i) => `${String(i + 1).padStart(4)}  ${line}`).join('\n')),
};
