// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { needRoot, no, ok, options } from '../shell.js';

const ROOT = { name: 'root', groups: ['root'] };

function setting(machine, path, pattern, fallback) {
  if (!machine.fs.exists(path)) return fallback;
  const m = pattern.exec(machine.fs.read(path, ROOT));
  return m ? m[1] : fallback;
}

// What stops nginx reading its configuration, or null. Only the listen line is read, and it is worded as nginx words it.
function nginxFault(machine) {
  const path = '/etc/nginx/nginx.conf';
  if (!machine.fs.exists(path)) return null;
  const rows = machine.fs.read(path, ROOT).split('\n').map(row => row.replace(/#.*/, ''));
  const at = rows.findIndex(row => /^\s*listen\b/.test(row));
  if (at < 0) return null;
  const where = `in ${path}:${at + 1}`;
  const m = /^\s*listen\s+([^\s;]*)(?:\s+[A-Za-z_]+)*\s*(;?)\s*$/.exec(rows[at]);
  if (!m || !m[2]) return `[emerg] directive "listen" is not terminated by ";" ${where}`;
  const port = /^\d{1,5}$/.test(m[1]) ? Number(m[1]) : 0;
  return port >= 1 && port <= 65535 ? null : `[emerg] invalid port in "${m[1]}" of the "listen" directive ${where}`;
}

// nginx also writes its complaints to its own log file, where real admins look.
function errorLog(machine, line) {
  const dir = '/var/log/nginx';
  if (!machine.fs.exists(dir)) machine.fs.mkdir(dir, ROOT);
  const path = `${dir}/error.log`;
  const old = machine.fs.exists(path) ? machine.fs.read(path, ROOT) : '';
  const kept = old.split('\n').filter(Boolean).slice(-49);
  machine.fs.write(path, [...kept, line].join('\n') + '\n', ROOT);
}

// Starting a service reads its configuration, so edits take effect on restart, as on real Linux.
export function startService(machine, name) {
  const service = machine.services[name];
  const fault = service.broken || (name === 'nginx' ? nginxFault(machine) : null);
  service.failed = Boolean(fault);
  if (fault) {
    service.active = false;
    service.log.push(`${name}: ${fault}`, `Failed to start ${name}.service.`);
    if (name === 'nginx') errorLog(machine, `nginx: ${fault}`);
    return false;
  }
  if (name === 'nginx') service.port = Number(setting(machine, '/etc/nginx/nginx.conf', /^\s*listen\s+(\d{1,5})(?:\s+[A-Za-z_]+)*\s*;/m, 80));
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
  const starting = action === 'start' ? !s.active : action === 'restart' || action === 'reload' || (action === 'enable' && flags.has('now'));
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

export default { systemctl, journalctl };
