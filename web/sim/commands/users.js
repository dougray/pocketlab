// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { SimError } from '../fs.js';
import { execute, needRoot, no, ok, options, pathOf } from '../shell.js';

const ROOT = { name: 'root', groups: ['root'] };
const validName = name => /^[a-z_][a-z0-9_-]{0,31}$/.test(name);

function sudo(ctx, args) {
  if (!args.length) return no('usage: sudo COMMAND');
  if (args[0].startsWith('-')) return no('Pocketlab does not pretend that yet: sudo ' + args[0], 2);
  if (!ctx.machine.users.canSudo(ctx.session.user)) return no(`${ctx.session.user} is not in the sudoers file.`);
  if (['cd', 'exit', 'logout', 'history'].includes(args[0])) return no(`sudo: ${args[0]}: command not found`);
  const elevated = () => execute({ ...ctx, actor: ctx.machine.users.actor('root') }, args);
  // As on Raspberry Pi OS: the first account is not asked, anyone added later gives their own password.
  const { user } = ctx.session;
  if (ctx.machine !== ctx.world.server || user === 'learner' || user === 'root' || ctx.session.sudoOk) return elevated();
  const ask = tries => ({
    ...ctx.ask(`[sudo] password for ${user}: `, { secret: true }, typed => {
      if (ctx.machine.users.checkPassword(user, typed)) {
        ctx.session.sudoOk = true;
        const result = ctx.world.guard(elevated);
        if (!ctx.session.pending) ctx.world.record(ctx.screen, ctx.session, ctx.line, result);
        return result;
      }
      if (tries <= 1) return no('sudo: 3 incorrect password attempts');
      const again = ask(tries - 1);
      return { ...again, out: 'Sorry, try again.\n' + again.out };
    }),
    waiting: true,
  });
  return ask(3);
}

function newPassword(ctx, name, done) {
  return ctx.ask('New password: ', { secret: true }, first =>
    ctx.ask('Retype new password: ', { secret: true }, second => {
      if (!first || first !== second) return no('Sorry, passwords do not match.\npasswd: password unchanged');
      ctx.machine.users.setPassword(name, first);
      return done();
    }));
}

function adduser(ctx, args) {
  const blocked = needRoot(ctx, 'adduser: Only root may add a user or group to the system.');
  if (blocked) return blocked;
  const [name, group] = options('adduser', args).rest;
  if (name && group) {
    if (!ctx.machine.users.has(name)) return no(`adduser: The user '${name}' does not exist.`);
    ctx.machine.users.addToGroup(name, group);
    return ok(`Adding user '${name}' to group '${group}' ...`);
  }
  if (!name || !validName(name)) return no('adduser: give a name in small letters, digits, - or _');
  const { users, fs } = ctx.machine;
  if (users.has(name)) return no(`adduser: The user '${name}' already exists.`);
  return ctx.ask('New password: ', { secret: true }, first =>
    ctx.ask('Retype new password: ', { secret: true }, second => {
      if (!first || first !== second) return no('Sorry, passwords do not match. No user was added.');
      users.add(name);
      users.setPassword(name, first);
      const home = '/home/' + name;
      if (!fs.exists(home)) fs.mkdir(home, ROOT, 0o700);
      fs.chown(home, name, name, ROOT);
      return ok(`Adding user '${name}' ...\nCreating home directory '${home}' ...`);
    }));
}

function deluser(ctx, args) {
  const blocked = needRoot(ctx, 'deluser: Only root may remove a user or group from the system.');
  if (blocked) return blocked;
  const { flags, rest: [name] } = options('deluser', args, { 'remove-home': 'home' });
  const { users, fs } = ctx.machine;
  if (!name || !users.has(name)) return no(`deluser: The user '${name ?? ''}' does not exist.`);
  if (name === 'root') return no('deluser: root cannot be removed.');
  const open = Object.values(ctx.world.screens).some(stack => stack.some(s => ctx.world[s.machine] === ctx.machine && s.user === name));
  if (open) return no(`deluser: user ${name} is currently logged in`);
  if (users.canSudo(name) && !users.names().some(n => n !== name && n !== 'root' && users.canSudo(n))) {
    return no('deluser: that is the only user who can use sudo; you would lock yourself out.');
  }
  const jobs = '/var/spool/cron/crontabs/' + name;
  if (fs.exists(jobs)) fs.remove(jobs, ROOT);
  const home = users.home(name);
  const removeHome = flags.has('home') && fs.exists(home);
  if (removeHome) fs.remove(home, ROOT, { recursive: true });
  users.remove(name);
  return ok((removeHome ? `Removing files ...\n` : '') + `Removing user '${name}' ...`);
}

// The lower-level twin of deluser. It says nothing when it works.
function userdel(ctx, args) {
  const { flags, rest } = options('userdel', args, { r: 'remove', remove: 'remove' });
  const result = deluser(ctx, [...(flags.has('remove') ? ['--remove-home'] : []), ...rest]);
  return result.exit ? no(result.out.replace('deluser:', 'userdel:')) : ok();
}

function groups(ctx, args) {
  const name = args[0] ?? ctx.actor.name;
  if (!ctx.machine.users.has(name)) return no(`groups: '${name}': no such user`);
  const list = ctx.machine.users.actor(name).groups.join(' ');
  return ok(args[0] ? `${name} : ${list}` : list);
}

function usermod(ctx, args) {
  const blocked = needRoot(ctx, 'usermod: Permission denied.');
  if (blocked) return blocked;
  if (args[0] === '-L' || args[0] === '-U') {
    if (!ctx.machine.users.has(args[1])) return no(`usermod: user '${args[1] ?? ''}' does not exist`);
    ctx.machine.users.setLocked(args[1], args[0] === '-L');
    return ok();
  }
  const { flags, rest } = options('usermod', args, { a: 'append', G: 'groups' });
  const [group, name] = rest;
  if (!flags.has('append') || !flags.has('groups') || !name) return no('usage: usermod -aG GROUP USER');
  if (!ctx.machine.users.has(name)) return no(`usermod: user '${name}' does not exist`);
  ctx.machine.users.addToGroup(name, group);
  return ok();
}

function passwd(ctx, args) {
  const { flags, rest } = options('passwd', args, { l: 'lock', u: 'unlock', lock: 'lock', unlock: 'unlock' });
  if (flags.size) {
    if (ctx.actor.name !== 'root') return no('passwd: Permission denied.');
    if (flags.size > 1 || !rest[0]) return no('usage: passwd -l USER (lock) or passwd -u USER (unlock)');
    if (!ctx.machine.users.has(rest[0])) return no(`passwd: user '${rest[0]}' does not exist`);
    ctx.machine.users.setLocked(rest[0], flags.has('lock'));
    return ok('passwd: password expiry information changed.');
  }
  const name = rest[0] ?? ctx.actor.name;
  if (!ctx.machine.users.has(name)) return no(`passwd: user '${name}' does not exist`);
  if (name !== ctx.actor.name && ctx.actor.name !== 'root') return no(`passwd: You may not view or modify password information for ${name}.`);
  return newPassword(ctx, name, () => ok('passwd: password updated successfully'));
}

function su(ctx, args) {
  const name = args.filter(a => a !== '-')[0] ?? 'root';
  const { users } = ctx.machine;
  if (!users.has(name)) return no(`su: user ${name} does not exist`);
  const become = () => {
    const stack = ctx.world.screens[ctx.screen];
    if (stack.length >= 8) return no('su: too many logins inside logins');
    stack.push({ machine: ctx.session.machine, user: name, cwd: args.includes('-') ? users.home(name) : ctx.session.cwd, history: [] });
    return ok();
  };
  if (ctx.actor.name === 'root') return become();
  return ctx.ask('Password: ', { secret: true }, typed => (users.checkPassword(name, typed) ? become() : no('su: Authentication failure')));
}

function exit(ctx) {
  const stack = ctx.world.screens[ctx.screen];
  if (stack.length === 1) return no(`There is nowhere to exit to: this is the ${ctx.session.machine === 'server' ? "server's own screen" : 'laptop'}.`);
  const left = stack.pop();
  const back = ctx.world.session(ctx.screen);
  return ok(left.machine === back.machine ? '' : `logout\nConnection to ${ctx.world[left.machine].hostname} closed.`);
}

function parseMode(spec, current) {
  if (/^[0-7]{3,4}$/.test(spec)) return parseInt(spec, 8) & 0o777;
  let mode = current;
  for (const part of spec.split(',')) {
    const m = /^([ugoa]*)([+=-])([rwx]*)$/.exec(part);
    if (!m) return null;
    const who = m[1] && !m[1].includes('a') ? m[1] : 'ugo';
    const bits = (m[3].includes('r') ? 4 : 0) | (m[3].includes('w') ? 2 : 0) | (m[3].includes('x') ? 1 : 0);
    for (const c of who) {
      const shift = c === 'u' ? 6 : c === 'g' ? 3 : 0;
      if (m[2] === '+') mode |= bits << shift;
      else if (m[2] === '-') mode &= ~(bits << shift);
      else mode = (mode & ~(7 << shift)) | (bits << shift);
    }
  }
  return mode;
}

function walk(fs, path, actor, action) {
  action(path);
  if (fs.stat(path, actor).type !== 'dir') return;
  for (const name of fs.list(path, actor)) walk(fs, path + '/' + name, actor, action);
}

function change(ctx, name, args, apply) {
  // modes such as -x start with a dash, so only -R is treated as an option here
  const recursive = args.includes('-R');
  const rest = args.filter(a => a !== '-R');
  if (rest.length < 2) return no(`${name}: missing operand`);
  const [spec, ...names] = rest;
  const errors = [];
  for (const target of names) {
    try {
      const path = pathOf(ctx, target);
      const one = p => apply(p, spec);
      if (recursive) walk(ctx.machine.fs, path, ctx.actor, one);
      else one(path);
    } catch (e) {
      if (!(e instanceof SimError)) throw e;
      errors.push(`${name}: changing '${target}': ${e.message}`);
    }
  }
  return errors.length ? no(errors.join('\n')) : ok();
}

function chmod(ctx, args) {
  const { fs } = ctx.machine;
  const spec = args.find(a => a !== '-R');
  if (spec !== undefined && parseMode(spec, 0) === null) return no(`chmod: invalid mode: '${spec}'`);
  return change(ctx, 'chmod', args, path => fs.chmod(path, parseMode(spec, fs.stat(path, ctx.actor).mode), ctx.actor));
}

function chown(ctx, args) {
  const { fs, users } = ctx.machine;
  const spec = args.find(a => a !== '-R') ?? '';
  const [owner, group] = spec.split(':');
  if (owner && !users.has(owner)) return no(`chown: invalid user: '${spec}'`);
  return change(ctx, 'chown', args, path => fs.chown(path, owner, group, ctx.actor));
}

export default {
  sudo,
  adduser,
  deluser,
  userdel,
  groups,
  usermod,
  passwd,
  su,
  exit,
  logout: exit,
  chmod,
  chown,
  whoami: ctx => ok(ctx.actor.name),
  id: (ctx, args) => {
    const names = args[0] === '-Gn';
    const name = args[names ? 1 : 0] ?? ctx.actor.name;
    if (!ctx.machine.users.has(name)) return no(`id: '${name}': no such user`);
    if (names) return ok(ctx.machine.users.actor(name).groups.join(' '));
    return ok(`user=${name} groups=${ctx.machine.users.actor(name).groups.join(',')}`);
  },
};
