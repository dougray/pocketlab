// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { SimError } from '../fs.js';
import { needRoot, no, ok, options } from '../shell.js';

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
  return {
    out: `* ${name}.service\n     Loaded: loaded (${s.enabled ? 'enabled' : 'disabled'})\n     Active: ${state}\n` + s.log.slice(-3).join('\n'),
    exit: s.active ? 0 : 3,
  };
}

function systemctl(ctx, args) {
  const { flags, rest } = options('systemctl', args, { now: 'now' });
  const [action, given] = rest;
  if (action === 'reboot' && !given) return reboot(ctx, []);
  const changes = ['start', 'stop', 'restart', 'reload', 'enable', 'disable'];
  if (!given || ![...changes, 'status', 'is-active', 'is-enabled'].includes(action)) {
    return no('usage: systemctl status|start|stop|restart|enable|disable SERVICE', 2);
  }
  const name = unit(ctx, given);
  if (!name) return no(`Unit ${given.replace(/\.service$/, '')}.service could not be found.`, 4);
  const s = ctx.machine.services[name];
  if (action === 'status') return status(ctx, name);
  if (action === 'is-active') return s.active ? ok('active') : no('inactive', 3);
  if (action === 'is-enabled') return s.enabled ? ok('enabled') : no('disabled');
  const blocked = needRoot(ctx, `Failed to ${action} ${name}.service: Interactive authentication required.`);
  if (blocked) return blocked;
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
  const { flags, rest } = options('journalctl', args, { u: 'unit' });
  if (!flags.has('unit') || !rest[0]) return no('usage: journalctl -u SERVICE', 2);
  const name = unit(ctx, rest[0]);
  return ok(name ? ctx.machine.services[name].log.join('\n') : '-- No entries --');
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
