// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { SimError } from '../fs.js';
import { Unknown, needRoot, no, ok, options } from '../shell.js';

const ROOT = { name: 'root', groups: ['root'] };

function setting(machine, path, pattern, fallback) {
  if (!machine.fs.exists(path)) return fallback;
  const m = pattern.exec(machine.fs.read(path, ROOT));
  return m ? m[1] : fallback;
}

// The words nginx.conf may start a line with here. Anything else is refused, as nginx refuses it.
const DIRECTIVES = new Set(['server', 'listen', 'root', 'index', 'server_name', 'location', 'http', 'events', 'worker_processes',
  'worker_connections', 'user', 'pid', 'error_log', 'access_log', 'try_files', 'return', 'include', 'error_page', 'autoindex', 'charset']);
const PARAMETERS = new Set(['default_server', 'ssl', 'http2', 'reuseport', 'deferred', 'bind']);

// The port in one listen address, or null when nginx would take the text for a host it cannot find.
function address(text) {
  const m = /^(?:(\*|localhost|\[[0-9A-Fa-f:.]*\]|(?:\d{1,3}\.){3}\d{1,3}):)?(\d+)$/.exec(text);
  if (m) return Number(m[2]);
  return /^(\*|localhost|\[[0-9A-Fa-f:.]*\]|(\d{1,3}\.){3}\d{1,3})$/.test(text) ? 80 : null;
}

// What nginx makes of its configuration: the port it would listen on, or why it would refuse to start.
// Only directive names and listen lines are checked, worded as nginx words them.
function readNginx(machine) {
  const path = '/etc/nginx/nginx.conf';
  if (!machine.fs.exists(path)) return { port: 80 };
  const rows = machine.fs.read(path, ROOT).split('\n').map(row => row.replace(/#.*/, ''));
  let port = null;
  for (const [at, row] of rows.entries()) {
    const where = `in ${path}:${at + 1}`;
    for (const [, text, stop] of row.matchAll(/([^;{}]*)([;{}]?)/g)) {
      const [name, ...args] = text.trim().split(/\s+/);
      if (!name) continue;
      if (!DIRECTIVES.has(name)) return { fault: `[emerg] unknown directive "${name}" ${where}` };
      if (name !== 'listen') continue;
      if (stop !== ';' || !args.length) return { fault: `[emerg] directive "listen" is not terminated by ";" ${where}` };
      const [to, ...more] = args;
      const found = address(to);
      if (found === null) return { fault: `[emerg] host not found in "${to}" of the "listen" directive ${where}` };
      if (found < 1 || found > 65535) return { fault: `[emerg] invalid port in "${to}" of the "listen" directive ${where}` };
      const odd = more.find(word => !PARAMETERS.has(word));
      if (odd) return { fault: `[emerg] invalid parameter "${odd}" ${where}` };
      port ??= found;
    }
  }
  return { port: port ?? 80 };
}

// nginx also writes its complaints to its own log file, where real admins look.
export function writeLog(machine, file, line) {
  try {
    append(machine, file, line);
  } catch (e) {
    // a log that cannot be written must not stop the thing being logged
    if (!(e instanceof SimError)) throw e;
  }
}

function append(machine, file, line) {
  const dir = '/var/log/nginx';
  if (!machine.fs.exists(dir)) machine.fs.mkdir(dir, ROOT);
  const path = `${dir}/${file}`;
  const fresh = !machine.fs.exists(path);
  const old = fresh ? '' : machine.fs.read(path, ROOT);
  const kept = old.split('\n').filter(Boolean).slice(-49);
  machine.fs.write(path, [...kept, line].join('\n') + '\n', ROOT);
  // as on Debian: only the web server, the adm group and root may read its logs
  if (fresh) {
    machine.fs.chown(path, 'www-data', 'adm', ROOT);
    machine.fs.chmod(path, 0o640, ROOT);
  }
}

// Records why a service would not start or reload.
function complain(service, name, machine, fault, verb) {
  service.log.push(`${name}: ${fault}`, `${verb} ${name}.service.`);
  if (name === 'nginx') writeLog(machine, 'error.log', `nginx: ${fault}`);
}

// When systemd starts a service again by itself, set by Restart= in the unit and any drop-in files.
const POLICIES = ['no', 'always', 'on-success', 'on-failure', 'on-abnormal', 'on-abort', 'on-watchdog'];
const dropins = name => `/etc/systemd/system/${name}.service.d`;
// Debian's own ssh unit asks for this; its nginx unit does not.
const vendorPolicy = name => (name === 'ssh' ? 'on-failure' : 'no');
export const policy = (machine, name) => (machine.services[name] ? machine.services[name].restart ?? vendorPolicy(name) : 'no');

function dropinFiles(machine, name) {
  const dir = dropins(name);
  if (!machine.fs.exists(dir)) return [];
  return machine.fs.list(dir, ROOT).filter(file => file.endsWith('.conf')).sort().map(file => `${dir}/${file}`)
    .filter(path => machine.fs.stat(path, ROOT).type !== 'dir');
}

// What one drop-in file asks for, saying in the service's log what had to be ignored.
function readDropin(machine, path, service) {
  let restart = null;
  let section = null;
  const ignore = why => service.log.push(`${path}: ${why}`);
  for (const row of machine.fs.read(path, ROOT).split('\n').map(line => line.trim())) {
    if (!row || row.startsWith('#') || row.startsWith(';')) continue;
    const header = /^\[(.*)\]$/.exec(row);
    if (header) {
      section = header[1];
      if (!['Unit', 'Service', 'Install'].includes(section)) ignore(`Unknown section '${section}'. Ignoring.`);
      continue;
    }
    const m = /^([^=]*?)\s*=\s*(.*)$/.exec(row);
    if (!m) ignore(`Missing '=', ignoring line.`);
    else if (section === null) ignore('Assignment outside of section. Ignoring.');
    else if (section !== 'Service' || m[1].toLowerCase() !== 'restart') continue;
    else if (m[1] !== 'Restart') ignore(`Unknown key name '${m[1]}' in section 'Service', ignoring.`);
    else if (POLICIES.includes(m[2])) restart = m[2];
    else ignore(`Failed to parse service restart specifier, ignoring: ${m[2]}`);
  }
  return restart;
}

// Reads the units again, as systemd does only when told to.
export function daemonReload(machine) {
  for (const [name, service] of Object.entries(machine.services)) {
    let restart = vendorPolicy(name);
    for (const path of dropinFiles(machine, name)) restart = readDropin(machine, path, service) ?? restart;
    service.restart = restart;
  }
}

// Signals that end a program as a crash would, and what the log calls them.
const CRASHES = { KILL: '9/KILL', SEGV: '11/SEGV' };

// A signal reaching a service's main process.
export function signalService(machine, name, signal) {
  const service = machine.services[name];
  if (signal === 'HUP') {
    // a request to read the settings again; a file with a mistake leaves the old ones running
    const web = name === 'nginx' ? readNginx(machine) : {};
    if (web.fault) complain(service, name, machine, web.fault, 'Reload failed for');
    else if (web.port) service.port = web.port;
    return;
  }
  const crashed = Object.prototype.hasOwnProperty.call(CRASHES, signal);
  service.active = false;
  service.failed = crashed;
  service.log.push(...(crashed
    ? [`${name}.service: Main process exited, code=killed, status=${CRASHES[signal]}`, `${name}.service: Failed with result 'signal'.`]
    : [`Stopped ${name}.service.`]));
  const wanted = policy(machine, name);
  const again = wanted === 'always' || (crashed ? ['on-failure', 'on-abnormal', 'on-abort'].includes(wanted) : wanted === 'on-success');
  if (!again) return;
  service.autoRestarts = (service.autoRestarts ?? 0) + 1;
  service.log.push(`${name}.service: Scheduled restart job, restart counter is at ${service.autoRestarts}.`);
  if (!startService(machine, name)) service.log.push(`${name}.service: Start request repeated too quickly.`);
}

// The main process gets a new number every time the service starts.
export const mainPid = (machine, name) => ({ ssh: 540, nginx: 612 }[name]) + 7 * ((machine.services[name].starts ?? 1) - 1);

// The override file, opened the way "systemctl edit" opens it.
function edit(ctx, name) {
  const dir = dropins(name);
  for (const path of ['/etc/systemd', '/etc/systemd/system', dir]) {
    if (!ctx.machine.fs.exists(path)) ctx.machine.fs.mkdir(path, ROOT);
  }
  const path = `${dir}/override.conf`;
  const text = ctx.machine.fs.exists(path) ? ctx.machine.fs.read(path, ROOT)
    : `### Editing ${path}\n# Add your own settings below, under a section such as [Service]\n\n`;
  ctx.session.editing = { path, as: 'root', reload: true };
  return { out: '', exit: 0, edit: { path, text } };
}

function cat(machine, name) {
  const unit = `# /lib/systemd/system/${name}.service\n[Service]\nExecStart=/usr/sbin/${name === 'ssh' ? 'sshd -D' : name}\n`
    + (vendorPolicy(name) === 'no' ? '' : `Restart=${vendorPolicy(name)}\n`);
  const more = dropinFiles(machine, name).map(path => `\n# ${path}\n${machine.fs.read(path, ROOT)}`);
  return ok(unit + more.join(''));
}

// Starting a service reads its configuration, so edits take effect on restart, as on real Linux.
export function startService(machine, name) {
  const service = machine.services[name];
  const web = name === 'nginx' ? readNginx(machine) : {};
  const fault = service.broken || web.fault;
  service.failed = Boolean(fault);
  if (fault) {
    service.active = false;
    complain(service, name, machine, fault, 'Failed to start');
    return false;
  }
  if (name === 'nginx') service.port = web.port;
  if (name === 'ssh') {
    service.port = 22;
    service.rootLogin = setting(machine, '/etc/ssh/sshd_config', /^\s*PermitRootLogin\s+(\S+)\s*$/m, 'no') === 'yes';
    service.passwords = setting(machine, '/etc/ssh/sshd_config', /^\s*PasswordAuthentication\s+(yes|no)\s*$/m, 'yes') === 'yes';
  }
  service.active = true;
  service.starts = (service.starts ?? 0) + 1;
  service.log.push(`Started ${name}.service.`);
  return true;
}

function stopService(machine, name) {
  const service = machine.services[name];
  if (service.active) service.log.push(`Stopped ${name}.service.`);
  service.active = false;
}

function unit(ctx, given) {
  let name = given.replace(/\.service$/, '');
  if (name === 'sshd') name = 'ssh';
  return Object.prototype.hasOwnProperty.call(ctx.machine.services, name) ? name : null;
}

function status(ctx, name) {
  const s = ctx.machine.services[name];
  const state = s.active ? 'active (running)' : s.broken || s.failed ? 'failed' : 'inactive (dead)';
  const main = s.active ? `   Main PID: ${mainPid(ctx.machine, name)} (${name === 'ssh' ? 'sshd' : name})\n` : '';
  return {
    out: `* ${name}.service\n     Loaded: loaded (${s.enabled ? 'enabled' : 'disabled'})\n     Active: ${state}\n${main}` + s.log.slice(-3).join('\n'),
    exit: s.active ? 0 : 3,
  };
}

function systemctl(ctx, args) {
  // "show -p Name" takes a value, so it is picked out before the options
  const at = args.findIndex(a => a === '-p' || a === '--property');
  const property = at >= 0 ? args[at + 1] : args.find(a => a.startsWith('--property='))?.slice(11);
  let signal = 'TERM';
  let plainArgs = args.filter((a, i) => (at < 0 || (i !== at && i !== at + 1)) && !a.startsWith('--property=') && a !== '--no-pager');
  // -pRestart, with the name stuck to the letter
  const stuck = plainArgs.find(a => /^-p.+/.test(a));
  plainArgs = plainArgs.filter(a => a !== stuck);
  // "kill" takes the signal to send
  const signalAt = plainArgs.findIndex(a => a === '-s' || a === '--signal' || a.startsWith('--signal='));
  if (signalAt >= 0) {
    const joined = plainArgs[signalAt].startsWith('--signal=');
    signal = (joined ? plainArgs[signalAt].slice(9) : plainArgs[signalAt + 1] ?? '').replace(/^SIG/, '').replace(/^9$/, 'KILL');
    plainArgs = plainArgs.filter((_, i) => i !== signalAt && (joined || i !== signalAt + 1));
  }
  const { flags, rest } = options('systemctl', plainArgs, { now: 'now' });
  const [action, given] = rest;
  if (action === 'reboot' && !given) return reboot(ctx, []);
  if (action === 'daemon-reload' && !given) {
    const refused = needRoot(ctx, 'Failed to reload daemon: Interactive authentication required.');
    if (refused) return refused;
    daemonReload(ctx.machine);
    return ok();
  }
  const changes = ['start', 'stop', 'restart', 'reload', 'enable', 'disable'];
  if (!given || ![...changes, 'status', 'is-active', 'is-enabled', 'is-failed', 'show', 'cat', 'edit', 'kill'].includes(action)) {
    return no('usage: systemctl status|start|stop|restart|enable|disable|edit SERVICE', 2);
  }
  const name = unit(ctx, given);
  if (!name) return no(`Unit ${given.replace(/\.service$/, '')}.service could not be found.`, 4);
  const s = ctx.machine.services[name];
  if (action === 'status') return status(ctx, name);
  if (action === 'is-active') return s.active ? ok('active') : no('inactive', 3);
  if (action === 'is-enabled') return s.enabled ? ok('enabled') : no('disabled');
  if (action === 'is-failed') return !s.active && (s.broken || s.failed) ? ok('failed') : no(s.active ? 'active' : 'inactive');
  if (action === 'cat') return cat(ctx.machine, name);
  if (action === 'show') {
    if ((property ?? stuck?.slice(2)) !== 'Restart') throw new Unknown('systemctl show, except -p Restart');
    return ok('Restart=' + policy(ctx.machine, name));
  }
  if (action === 'kill') {
    const denied = needRoot(ctx, `Failed to kill unit ${name}.service: Interactive authentication required.`);
    if (denied) return denied;
    if (!['KILL', 'SEGV', 'TERM', 'HUP', 'INT'].includes(signal)) throw new Unknown('systemctl kill with signal ' + signal);
    if (s.active) signalService(ctx.machine, name, signal);
    return ok();
  }
  const blocked = needRoot(ctx, `Failed to ${action} ${name}.service: Interactive authentication required.`);
  if (blocked) return blocked;
  if (action === 'edit') return edit(ctx, name);
  if (action === 'enable') s.enabled = true;
  if (action === 'disable') s.enabled = false;
  if (action === 'stop' || (action === 'disable' && flags.has('now'))) stopService(ctx.machine, name);
  if (action === 'reload') {
    if (!s.active) return no(`${name}.service is not active, cannot reload.`);
    // a reload that cannot read the new file leaves the running service as it was
    const fault = s.broken || (name === 'nginx' ? readNginx(ctx.machine).fault : null);
    if (fault) {
      complain(s, name, ctx.machine, fault, 'Reload failed for');
      return no(`Job for ${name}.service failed. See "journalctl -u ${name}" for details.`);
    }
  }
  const starting = action === 'start' ? !s.active : action === 'restart' || action === 'reload' || (action === 'enable' && flags.has('now') && !s.active);
  if (starting && !startService(ctx.machine, name)) {
    return no(`Job for ${name}.service failed. See "journalctl -u ${name}" for details.`);
  }
  return ok();
}

function journalctl(ctx, args) {
  let unitName = null;
  let count = null;
  for (let i = 0; i < args.length; i++) {
    const long = /^--unit=(.+)$/.exec(args[i]);
    if (long) unitName = long[1];
    else if (args[i] === '-u' || args[i] === '-xeu' || args[i] === '-eu' || args[i] === '-xu') unitName = args[++i];
    else if (args[i] === '-n' && /^\d+$/.test(args[i + 1] ?? '')) count = Number(args[++i]);
    else if (!['-x', '-e', '-xe', '--no-pager'].includes(args[i])) throw new Unknown('journalctl ' + args[i]);
  }
  if (!unitName) return no('usage: journalctl -u SERVICE', 2);
  const name = unit(ctx, unitName);
  if (!name) return ok('-- No entries --');
  const rows = ctx.machine.services[name].log;
  return ok((count === null ? rows : rows.slice(rows.length - Math.min(count, rows.length))).join('\n'));
}

function scheduled(machine, p) {
  const path = '/var/spool/cron/crontabs/' + p.user;
  return machine.fs.exists(path) && machine.fs.read(path, ROOT).split('\n').some(line => !line.trim().startsWith('#') && line.includes(p.job));
}

// Restarting the server: logins end, and only the services set to start at boot come back.
function reboot(ctx, args) {
  if (args.join(' ') && args.join(' ') !== 'now') return no('usage: reboot', 2);
  const blocked = needRoot(ctx, 'Failed to reboot the system: Interactive authentication required.');
  if (blocked) return blocked;
  const { machine, world, screen } = ctx;
  if (machine !== world.server) return no('Pocketlab does not restart the laptop. To restart the server, type this on its own screen or after logging in to it.', 2);
  daemonReload(machine);
  for (const [name, service] of Object.entries(machine.services)) {
    stopService(machine, name);
    service.failed = false;
    if (service.enabled) startService(machine, name);
  }
  if (machine.fs.exists('/var/run/reboot-required')) machine.fs.remove('/var/run/reboot-required', ROOT);
  machine.boots = (machine.boots ?? 0) + 1;
  // what cron started is started again if it is still on the schedule; everything else is gone
  machine.procs = (machine.procs ?? []).filter(p => p.job && scheduled(machine, p)).map(p => ({ ...p, pid: p.pid + 1 }));
  world.dropRemote('laptop');
  const [local] = world.screens.console;
  world.screens.console.length = 1;
  Object.assign(local, { cwd: machine.users.home(local.user), sudoOk: false });
  return ok(screen === 'laptop'
    ? 'Connection to pocket closed by remote host.\nThe server is restarting. Log in again when you need it.'
    : 'The server is restarting... done. You are logged in again.');
}

export default { systemctl, journalctl, reboot };
