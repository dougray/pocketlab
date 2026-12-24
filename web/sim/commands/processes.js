// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// What is running, how busy it keeps the machine, and how to stop it. The numbers are pretend.
import { Unknown, no, ok } from '../shell.js';
import { mainPid, signalService } from './services.js';

const MEMORY = 2.0; // GiB, about what an old phone has
const SYSTEM_MEMORY = 0.2;
const DAEMONS = {
  ssh: { user: 'root', cpu: 0, mem: 0.4, name: 'sshd', cmd: 'sshd: /usr/sbin/sshd -D' },
  nginx: { user: 'root', cpu: 0, mem: 0.5, name: 'nginx', cmd: 'nginx: master process /usr/sbin/nginx' },
};

// Everything running: the system's own, one program per active service, this login's shell, and anything extra.
function processes(ctx) {
  const { machine, session, screen, world } = ctx;
  const shell = 1500 + world.screens[screen].length;
  return [
    { pid: 1, user: 'root', cpu: 0, mem: 0.6, name: 'systemd', cmd: '/sbin/init', system: true },
    { pid: 431, user: 'root', cpu: 0, mem: 0.1, name: 'cron', cmd: '/usr/sbin/cron -f', system: true },
    ...Object.entries(DAEMONS).filter(([service]) => machine.services[service]?.active)
      .map(([service, p]) => ({ ...p, pid: mainPid(machine, service), service })),
    ...(machine.procs ?? []),
    { pid: shell, user: session.user, cpu: 0, mem: 0.2, name: 'bash', cmd: '-bash', system: true, shell: true },
  ];
}

const busiest = list => [...list].sort((a, b) => b.cpu - a.cpu || a.pid - b.pid);

function load(ctx) {
  const now = processes(ctx).reduce((sum, p) => sum + p.cpu, 0) / 100 + 0.02;
  return [now, now * 0.98, now * 0.95].map(n => n.toFixed(2)).join(', ');
}

const header = ctx => `14:02:11 up ${ctx.machine.boots ? '1 min' : '12 days,  3:04'},  1 user,  load average: ${load(ctx)}`;

const used = ctx => SYSTEM_MEMORY + processes(ctx).reduce((sum, p) => sum + p.mem, 0) / 100 * MEMORY;

const table = (titles, rows) => [titles, ...rows].join('\n');
const pad = (value, width) => String(value).padStart(width);
const full = list => table('USER       PID %CPU %MEM COMMAND',
  list.map(p => `${p.user.padEnd(8)} ${pad(p.pid, 5)} ${pad(p.cpu.toFixed(1), 4)} ${pad(p.mem.toFixed(1), 4)} ${p.cmd}`));

function ps(ctx, args) {
  let sorted = false;
  let user = null;
  const words = [];
  for (let i = 0; i < args.length; i++) {
    const sort = /^--sort(?:=(.*))?$/.exec(args[i]);
    if (sort) sorted = /^-%?p?cpu$/.test(sort[1] ?? args[++i] ?? '');
    else if (args[i] === '-u' && args[i + 1]) user = args[++i];
    else words.push(args[i]);
  }
  const form = words.join(' ');
  const everyone = processes(ctx);
  const all = user ? everyone.filter(p => p.user === user) : everyone;
  const list = sorted ? busiest(all) : all;
  if (form === '' && !user) {
    return ok(table('    PID TTY          CMD', [...all.filter(p => p.shell).map(p => `${pad(p.pid, 7)} pts/0        bash`), '   2001 pts/0        ps']));
  }
  if (/^-?(aux|axu|uax|ax)$/.test(form) || form === 'u' || (form === '' && user)) return ok(full(list));
  if (/^-(e|A|ef|fe|f -e|e -f)$/.test(form)) {
    return ok(table('UID        PID CMD', list.map(p => `${p.user.padEnd(8)} ${pad(p.pid, 5)} ${p.cmd}`)));
  }
  throw new Unknown('ps ' + args.join(' '));
}

function top(ctx, args) {
  if (args.some(a => !['-b', '-n', '1', '-n1', '-bn1'].includes(a))) throw new Unknown('top ' + args.join(' '));
  return ok(`top - ${header(ctx)}\nMiB Mem : ${(MEMORY * 1024).toFixed(0)} total, ${(used(ctx) * 1024).toFixed(0)} used\n\n`
    + `${full(busiest(processes(ctx)))}\n\n(Real top keeps refreshing until you press q. This is one look, so there is nothing to quit.)`);
}

function free(ctx, args) {
  if (args.some(a => !['-h', '-m'].includes(a))) throw new Unknown('free ' + args.join(' '));
  const show = gib => pad(args.includes('-h') ? `${gib.toFixed(1)}Gi` : Math.round(gib * 1024 * (args.includes('-m') ? 1 : 1024)), 12);
  const busy = used(ctx);
  // buff/cache is memory Linux borrows to remember files; it gives it back when asked
  const spare = Math.max(MEMORY - busy, 0);
  const cache = Math.min(0.4, spare);
  return ok(`               total        used        free  buff/cache   available\n`
    + `Mem:    ${[MEMORY, busy, spare - cache, cache, spare].map(show).join('')}\nSwap:   ${[0, 0, 0].map(show).join('')}`);
}

// Ends one program if the asker may. Returns why not, or null.
function signal(ctx, p, sig) {
  const force = sig === 'KILL' || sig === 'SEGV';
  if (ctx.actor.name !== 'root' && ctx.actor.name !== p.user) return 'Operation not permitted';
  if (p.system) {
    // init and an interactive shell shrug off the polite request; the rest is more than we pretend
    if (!force) return null;
    throw new Unknown('forcing ' + p.name + ' to stop', 1);
  }
  if (p.service) {
    signalService(ctx.machine, p.service, sig);
  } else if (force || !p.stubborn) {
    ctx.machine.procs = ctx.machine.procs.filter(other => other.pid !== p.pid);
  }
  return null;
}

const SIGNAL = /^-(9|KILL|SIGKILL|15|TERM|SIGTERM|1|HUP|SIGHUP|2|INT|SIGINT|11|SEGV|SIGSEGV)$/;
const NAMES = { 9: 'KILL', 15: 'TERM', 1: 'HUP', 2: 'INT', 11: 'SEGV' };
// "-9", "-SIGKILL" and "-KILL" are all the same signal
const signalName = word => {
  const bare = word.replace(/^-(SIG)?/, '');
  return NAMES[bare] ?? bare;
};

function kill(ctx, args) {
  let rest = args;
  let sig = 'TERM';
  if (rest[0] === '-s' && rest[1]) rest = ['-' + rest[1], ...rest.slice(2)];
  if (rest[0]?.startsWith('-')) {
    if (!SIGNAL.test(rest[0])) throw new Unknown('kill ' + rest[0]);
    sig = signalName(rest[0]);
    rest = rest.slice(1);
  }
  if (!rest.length) return no('kill: usage: kill [-9] PID ...', 2);
  const errors = [];
  for (const word of rest) {
    const p = /^\d+$/.test(word) && processes(ctx).find(other => other.pid === Number(word));
    const fault = !/^\d+$/.test(word) ? `${word}: arguments must be process or job IDs`
      : !p ? `(${word}) - No such process`
        : (why => why && `(${word}) - ${why}`)(signal(ctx, p, sig));
    if (fault) errors.push('kill: ' + fault);
  }
  return errors.length ? no(errors.join('\n')) : ok();
}

// The programs whose name (or, with -f, whole command line) matches the pattern.
function matching(ctx, name, args) {
  const flags = new Set();
  let user = null;
  const rest = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-u' && args[i + 1]) user = args[++i];
    else if (/^-[fla]+$/.test(args[i])) for (const f of args[i].slice(1)) flags.add(f);
    else rest.push(args[i]);
  }
  if (rest.length !== 1 || rest[0].startsWith('-') || (name === 'pkill' && (flags.has('l') || flags.has('a')))) {
    throw new Unknown(`${name} ${args.join(' ')}`);
  }
  let pattern;
  try {
    pattern = new RegExp(rest[0]);
  } catch {
    return { error: no(`${name}: invalid regular expression`, 2) };
  }
  const found = processes(ctx).filter(p => (!user || p.user === user) && pattern.test(flags.has('f') ? p.cmd : p.name));
  return { found, flags };
}

function pgrep(ctx, args) {
  const { found, flags, error } = matching(ctx, 'pgrep', args);
  if (error) return error;
  const line = p => (flags.has('a') ? `${p.pid} ${p.cmd}` : flags.has('l') ? `${p.pid} ${p.name}` : String(p.pid));
  return found.length ? ok(found.map(line).join('\n')) : no('', 1);
}

function pkill(ctx, args) {
  const given = args.find(a => SIGNAL.test(a));
  const sig = given ? signalName(given) : 'TERM';
  const { found, error } = matching(ctx, 'pkill', args.filter(a => a !== given));
  if (error) return error;
  // refuse before ending anything, so a refusal never leaves half the work done
  const shell = (sig === 'KILL' || sig === 'SEGV') && found.find(p => p.system);
  if (shell) throw new Unknown('forcing ' + shell.name + ' to stop', 1);
  const errors = [];
  for (const p of found) {
    const why = signal(ctx, p, sig);
    if (why) errors.push(`pkill: killing pid ${p.pid} failed: ${why}`);
  }
  return errors.length || !found.length ? no(errors.join('\n'), 1) : ok();
}

const uptime = ctx => ok(' ' + header(ctx));

export default { ps, top, free, kill, pgrep, pkill, uptime, w: uptime, nproc: () => ok('1') };
