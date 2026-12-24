// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { needRoot, no, ok, options } from '../shell.js';
import { daemonReload, startService } from './services.js';

const ROOT = { name: 'root', groups: ['root'] };
export const SSHD_CONFIG = 'Port 22\nPermitRootLogin no\nPasswordAuthentication yes\n';

const PACKAGES = new Map([
  ['nginx', machine => {
    const { fs } = machine;
    for (const dir of ['/etc/nginx', '/var/www/html']) if (!fs.exists(dir)) fs.mkdir(dir, ROOT);
    if (!fs.exists('/etc/nginx/nginx.conf')) fs.write('/etc/nginx/nginx.conf', 'server {\n  listen 80;\n  root /var/www/html;\n}\n', ROOT);
    if (!fs.exists('/var/www/html/index.html')) fs.write('/var/www/html/index.html', '<h1>Welcome to nginx!</h1>\n', ROOT);
    return 'nginx';
  }],
  ['openssh-server', machine => {
    const { fs } = machine;
    if (!fs.exists('/etc/ssh')) fs.mkdir('/etc/ssh', ROOT);
    if (!fs.exists('/etc/ssh/sshd_config')) fs.write('/etc/ssh/sshd_config', SSHD_CONFIG, ROOT);
    return 'ssh';
  }],
  ['ufw', () => null],
]);

function install(ctx, names) {
  const { machine } = ctx;
  const lines = ['Reading package lists... Done'];
  for (const name of names) {
    if (machine.installed.includes(name)) {
      lines.push(`${name} is already the newest version.`);
      continue;
    }
    const service = PACKAGES.get(name)(machine);
    machine.installed.push(name);
    lines.push(`Setting up ${name} ...`);
    if (service) {
      machine.services[service] = { active: false, enabled: true, log: [], broken: null };
      // installing reads the units again, so settings left from before apply
      daemonReload(machine);
      startService(machine, service);
    }
  }
  return ok(lines.join('\n'));
}

const NOTHING = '0 upgraded, 0 newly installed, 0 to remove.';

// Newer versions waiting to be installed. Nobody knows about them until the list is refreshed.
const waiting = machine => (machine.updated ? machine.updates ?? [] : []);

function upgrade(machine) {
  const done = machine.updates;
  machine.updates = [];
  // a new kernel is only used after a restart, and Debian leaves this file to say so
  if (done.some(u => u.name.startsWith('linux-image'))) {
    const { fs } = machine;
    for (const dir of ['/var', '/var/run']) if (!fs.exists(dir)) fs.mkdir(dir, ROOT);
    fs.write('/var/run/reboot-required', '*** System restart required ***\n', ROOT);
  }
  return ok([...done.map(u => `Setting up ${u.name} (${u.to}) ...`), `${done.length} upgraded, 0 newly installed, 0 to remove.`].join('\n'));
}

function apt(ctx, args) {
  const { flags, rest } = options('apt', args, { y: 'yes', yes: 'yes', upgradable: 'upgradable' });
  const [action, ...names] = rest;
  if (!['update', 'install', 'remove', 'upgrade', 'list'].includes(action)) return no('usage: apt update | upgrade | list --upgradable | install NAME | remove NAME', 2);
  if (action === 'list') {
    if (!flags.has('upgradable')) return no('usage: apt list --upgradable', 2);
    return ok(['Listing... Done', ...waiting(ctx.machine).map(u => `${u.name}/stable ${u.to} arm64 [upgradable from: ${u.from}]`)].join('\n'));
  }
  const blocked = needRoot(ctx, 'E: Could not open lock file - open (13: Permission denied)\nE: Are you root?');
  if (blocked) return blocked;
  const { machine } = ctx;
  if (action === 'update') {
    machine.updated = true;
    const count = waiting(machine).length;
    const news = count ? `${count} packages can be upgraded. Run 'apt list --upgradable' to see them.` : 'All packages are up to date.';
    return ok(`Hit: pretend Debian stable InRelease\nReading package lists... Done\n${news}`);
  }
  if (action === 'upgrade') {
    const list = waiting(machine);
    if (!list.length) return ok(NOTHING);
    if (flags.has('yes')) return upgrade(machine);
    return ctx.ask(`The following packages will be upgraded:\n  ${list.map(u => u.name).join(' ')}\nDo you want to continue? [Y/n] `, {}, answer =>
      (/^(y|yes)?$/i.test(answer.trim()) ? upgrade(machine) : no('Abort.')));
  }
  if (!names.length) return ok(NOTHING);
  for (const name of names) {
    if (!PACKAGES.has(name) || !machine.updated) return no(`Reading package lists... Done\nE: Unable to locate package ${name}`, 100);
  }
  if (action === 'remove') {
    for (const name of names) {
      machine.installed = machine.installed.filter(n => n !== name);
      if (name === 'nginx') delete machine.services.nginx;
      if (name === 'openssh-server') delete machine.services.ssh;
      if (name === 'ufw') machine.firewall.enabled = false;
    }
    return ok(names.map(n => `Removing ${n} ...`).join('\n'));
  }
  if (flags.has('yes') || names.every(n => machine.installed.includes(n))) return install(ctx, names);
  return ctx.ask(`The following NEW packages will be installed:\n  ${names.join(' ')}\nDo you want to continue? [Y/n] `, {}, answer =>
    (/^(y|yes)?$/i.test(answer.trim()) ? install(ctx, names) : no('Abort.')));
}

export default { apt, 'apt-get': apt };
