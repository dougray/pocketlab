// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Two pretend machines on one pretend network. No page access: this is pure logic.

import { FileSystem, SimError } from './fs.js';
import { Users } from './users.js';
import { Unknown, execute, no, ok, pathOf, tokenize } from './shell.js';
import files from './commands/files.js';
import users from './commands/users.js';
import packages from './commands/packages.js';
import services, { daemonReload } from './commands/services.js';
import net, { logVisit, visit } from './commands/net.js';
import ssh from './commands/ssh.js';
import cron from './commands/cron.js';
import tar from './commands/tar.js';
import logs from './commands/logs.js';
import disk from './commands/disk.js';
import copy from './commands/copy.js';
import processes from './commands/processes.js';

const COMMANDS = new Map(Object.entries({ ...files, ...users, ...packages, ...services, ...net, ...ssh, ...cron, ...tar, ...logs, ...disk, ...copy, ...processes }));
const ROOT = { name: 'root', groups: ['root'] };

function machine(hostname, address, user, password) {
  const fs = new FileSystem();
  const accounts = new Users();
  accounts.add(user);
  accounts.add('www-data'); // the account web servers run as, present on every Debian
  accounts.setPassword(user, password);
  for (const dir of ['/etc', '/home', '/root', '/tmp', '/var', '/var/www', '/var/log']) fs.mkdir(dir, ROOT, dir === '/root' ? 0o700 : 0o755);
  fs.chmod('/tmp', 0o777, ROOT);
  fs.write('/etc/hostname', hostname + '\n', ROOT);
  fs.write('/etc/os-release', 'PRETTY_NAME="Pocketlab pretend Linux (Debian style)"\nID=debian\n', ROOT);
  fs.mkdir('/home/' + user, ROOT, 0o755);
  fs.chown('/home/' + user, user, user, ROOT);
  return { hostname, address, fs, users: accounts, updated: false, updates: [], boots: 0, installed: [], procs: [], services: {}, firewall: { enabled: false, rules: [] }, known: [] };
}

export class World {
  constructor({ seed = 1 } = {}) {
    this.seed = seed;
    this.counter = 0;
    this.commands = COMMANDS;
    this.server = machine('pocket', '192.0.2.10', 'learner', 'pocket');
    this.server.users.addToGroup('learner', 'sudo');
    this.laptop = machine('laptop', '192.0.2.20', 'you', 'laptop');
    this.laptop.users.addToGroup('you', 'sudo');
    this.screens = {
      console: [{ machine: 'server', user: 'learner', cwd: '/home/learner', history: [] }],
      laptop: [{ machine: 'laptop', user: 'you', cwd: '/home/you', history: [] }],
    };
    this.log = [];
  }

  session(screen) {
    const stack = this.screens[screen];
    return stack[stack.length - 1];
  }

  context(screen) {
    const session = this.session(screen);
    const m = this[session.machine];
    return {
      world: this,
      screen,
      session,
      machine: m,
      actor: m.users.actor(session.user),
      ask: (question, { secret = false } = {}, then) => {
        session.pending = { then, secret };
        return { out: question, exit: 0, secret };
      },
    };
  }

  run(screen, line) {
    const session = this.session(screen);
    const pending = session.pending;
    if (pending) {
      session.pending = null;
      const result = this.guard(() => pending.then(line));
      if (!pending.secret) this.record(screen, session, line, result);
      return result;
    }
    const result = this.guard(() => {
      const { words, redirect } = tokenize(line.slice(0, 1000));
      if (!words.length && !redirect) return ok();
      session.history.push(line);
      if (session.history.length > 100) session.history.shift();
      const ctx = this.context(screen);
      ctx.line = line;
      let done = words.length ? execute(ctx, words) : ok();
      // a command that is still asking something has no output to put in a file yet
      if (redirect && !session.pending) done = this.redirect(ctx, done, redirect);
      return done;
    });
    if (!result.waiting) this.record(screen, session, line, result);
    return result;
  }

  // Anything Linux would report as an error is reported, never thrown at the page.
  guard(action) {
    try {
      return action();
    } catch (e) {
      if (e instanceof Unknown) return no(e.message, e.exit);
      if (e instanceof SimError) return no('bash: ' + e.message);
      throw e;
    }
  }

  redirect(ctx, result, { append, target }) {
    if (result.exit !== 0) return result;
    const path = pathOf(ctx, target);
    try {
      let text = result.out;
      if (append && ctx.machine.fs.exists(path)) {
        const old = ctx.machine.fs.read(path, ctx.actor);
        if (old) text = old.replace(/\n$/, '') + '\n' + text;
      }
      ctx.machine.fs.write(path, text, ctx.actor, { keepBulk: append });
    } catch (e) {
      if (e instanceof SimError) return no(`bash: ${target}: ${e.message}`);
      throw e;
    }
    return ok();
  }

  record(screen, session, line, result) {
    this.log.push({ screen, machine: session.machine, user: session.user, line, exit: result.exit, out: result.out.slice(0, 2000) });
    if (this.log.length > 200) this.log.shift();
  }

  prompt(screen) {
    const session = this.session(screen);
    if (session.pending) return '';
    const m = this[session.machine];
    const home = m.users.home(session.user);
    let cwd = session.cwd;
    if (cwd === home) cwd = '~';
    else if (cwd.startsWith(home + '/')) cwd = '~' + cwd.slice(home.length);
    return `${session.user}@${m.hostname}:${cwd}${session.user === 'root' ? '#' : '$'} `;
  }

  complete(screen, line) {
    if (this.session(screen).pending) return [];
    const start = line.lastIndexOf(' ') + 1;
    const word = line.slice(start);
    const before = line.slice(0, start);
    if (!before.trim() || before.trim() === 'sudo') {
      return [...this.commands.keys()].filter(n => n.startsWith(word)).sort().map(n => before + n);
    }
    const ctx = this.context(screen);
    const slash = word.lastIndexOf('/') + 1;
    const dir = word.slice(0, slash);
    const part = word.slice(slash);
    try {
      const at = pathOf(ctx, dir || '.');
      return ctx.machine.fs.list(at, ctx.actor)
        .filter(n => n.startsWith(part) && (part.startsWith('.') || !n.startsWith('.')))
        .map(n => {
          const isDir = ctx.machine.fs.stat((at === '/' ? '' : at) + '/' + n, ctx.actor).type === 'dir';
          return before + dir + n.replace(/[\\ "'|;&<>*?`$]/g, '\\$&') + (isDir ? '/' : '');
        });
    } catch (e) {
      if (e instanceof SimError) return [];
      throw e;
    }
  }

  // The editor's Save button; it writes with the rights the editor was opened with.
  save(screen, path, text) {
    const session = this.session(screen);
    const editing = session.editing;
    if (!editing || editing.path !== path) return no('nano: nothing is open');
    const m = this[session.machine];
    try {
      m.fs.write(path, text, m.users.actor(editing.as));
    } catch (e) {
      if (!(e instanceof SimError)) throw e;
      const failed = no(`nano: ${path}: ${e.message}`);
      this.record(screen, session, 'save ' + path, failed);
      return failed;
    }
    // systemctl edit makes systemd read the units again by itself
    if (editing.reload) daemonReload(m);
    this.record(screen, session, 'save ' + path, ok());
    return ok();
  }

  // What the laptop's browser gets. Only a real visit is logged, not a lesson looking to see whether one would work.
  visit({ log = false } = {}) {
    const got = visit(this, this.laptop);
    if (log) logVisit(this.server, this.laptop.address, '/', got);
    return got;
  }

  // Ends every remote login into the server, as a firewall or a restart of the network would.
  dropRemote(screen) {
    const stack = this.screens[screen];
    while (stack.length > 1 && stack.some(s => s.machine === 'server')) stack.pop();
  }

  random() {
    this.counter += 1;
    let x = Math.imul(this.seed + this.counter * 0x9e3779b9, 0x85ebca6b) >>> 0;
    x ^= x >>> 13;
    return (Math.imul(x, 0xc2b2ae35) >>> 0).toString(36);
  }

  toJSON() {
    const screens = {};
    for (const [name, stack] of Object.entries(this.screens)) {
      screens[name] = stack.map(({ machine: m, user, cwd, history }) => ({ machine: m, user, cwd, history }));
    }
    // history and log keep typed commands; answers to secret questions are never put in either
    return { seed: this.seed, counter: this.counter, server: this.server, laptop: this.laptop, screens, log: this.log };
  }

  static from(json) {
    const world = new World({ seed: json.seed });
    const load = m => ({ ...m, fs: FileSystem.from(m.fs), users: Users.from(m.users) });
    world.counter = json.counter;
    world.server = load(json.server);
    world.laptop = load(json.laptop);
    world.screens = json.screens;
    world.log = json.log;
    return world;
  }
}
