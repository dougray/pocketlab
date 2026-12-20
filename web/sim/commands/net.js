// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { needRoot, no, ok, options } from '../shell.js';

const WWW = { name: 'www-data', groups: ['www-data'] };

// Whether the server's firewall lets a connection from another computer reach a port.
export function reaches(machine, port) {
  if (!machine.firewall.enabled) return true;
  return machine.firewall.rules.some(r => r.port === port && r.action === 'allow');
}

// What `from` sees when it asks the server for a web page.
export function visit(world, from, port, path = '/') {
  const server = world.server;
  const web = server.services.nginx;
  const wanted = port ?? web?.port ?? 80;
  if (from !== server && !reaches(server, wanted)) return { ok: false, reason: 'timeout' };
  if (!web?.active || web.port !== wanted) return { ok: false, reason: 'refused' };
  const file = '/var/www/html' + (path.endsWith('/') ? path + 'index.html' : path);
  if (file.split('/').includes('..')) return { ok: false, reason: 'missing' };
  try {
    return { ok: true, body: server.fs.read(file, WWW) };
  } catch (e) {
    return { ok: false, reason: e.code === 'EACCES' ? 'forbidden' : 'missing' };
  }
}

function curl(ctx, args) {
  const { rest } = options('curl', args, { s: 'silent' });
  const url = /^(?:http:\/\/)?([A-Za-z0-9.-]+)(?::(\d{1,5}))?(\/.*)?$/.exec(rest[0] ?? '');
  if (!url) return no("curl: try 'curl http://HOST/'", 3);
  const [, typedHost, givenPort, path] = url;
  const host = typedHost.toLowerCase();
  const { server } = ctx.world;
  const local = host === 'localhost' || host === '127.0.0.1';
  let target = local ? ctx.machine : null;
  if (host === server.hostname || host === server.address) target = server;
  if (host === ctx.world.laptop.hostname || host === ctx.world.laptop.address) target = ctx.world.laptop;
  if (!target) return no(`curl: (6) Could not resolve host: ${host}`, 6);
  const port = givenPort ? Number(givenPort) : 80;
  const refused = no(`curl: (7) Failed to connect to ${host} port ${port}: Connection refused`, 7);
  if (target !== server) return refused;
  const got = visit(ctx.world, ctx.machine, port, path || '/');
  if (got.ok) return ok(got.body.replace(/\n$/, ''));
  if (got.reason === 'refused') return refused;
  if (got.reason === 'timeout') return no(`curl: (28) Failed to connect to ${host} port ${port}: Connection timed out`, 28);
  const title = got.reason === 'forbidden' ? '403 Forbidden' : '404 Not Found';
  return ok(`<html><head><title>${title}</title></head><body><h1>${title}</h1></body></html>`);
}

function ss(ctx, args) {
  options('ss', args, { t: 't', l: 'l', n: 'n', p: 'p', u: 'u' });
  const rows = ['State   Local Address:Port   Process'];
  for (const [name, s] of Object.entries(ctx.machine.services)) {
    if (!s.active) continue;
    const owner = ctx.actor.name === 'root' ? `users:(("${name === 'ssh' ? 'sshd' : name}"))` : '';
    rows.push(`LISTEN  0.0.0.0:${s.port}           ${owner}`);
  }
  return ok(rows.join('\n'));
}

const NAMED = new Map([['ssh', 22], ['openssh', 22], ['http', 80], ['nginx http', 80], ['https', 443]]);

function ufw(ctx, args) {
  const blocked = needRoot(ctx, 'ERROR: You need to be root to run this script');
  if (blocked) return blocked;
  const { machine } = ctx;
  if (!machine.installed.includes('ufw')) return no('bash: ufw: command not found', 127);
  const fw = machine.firewall;
  const [action, what] = args;
  if (action === 'status') {
    if (!fw.enabled) return ok('Status: inactive');
    const rows = fw.rules.map(r => `${String(r.port).padEnd(10)} ${r.action.toUpperCase().padEnd(8)} Anywhere`);
    return ok(['Status: active', '', 'To         Action   From', ...rows].join('\n'));
  }
  if (action === 'allow' || action === 'deny') {
    const port = NAMED.get(String(what).toLowerCase()) ?? Number(/^(\d{1,5})(\/tcp)?$/.exec(what ?? '')?.[1]);
    if (!port || port > 65535) return no('ERROR: give a port number, or ssh or http');
    fw.rules = fw.rules.filter(r => r.port !== port);
    fw.rules.push({ port, action });
    const lockedOut = fw.enabled && !reaches(machine, 22) && port === 22;
    const out = fw.enabled ? 'Rule added' : 'Rules updated';
    return ok(lockedOut ? out + cutOff(ctx) : out);
  }
  if (action === 'disable') {
    fw.enabled = false;
    return ok('Firewall stopped and disabled on system startup');
  }
  if (action === 'enable') {
    return ctx.ask('Command may disrupt existing ssh connections. Proceed with operation (y|n)? ', {}, answer => {
      if (!/^(y|yes)$/i.test(answer.trim())) return no('Aborted');
      fw.enabled = true;
      return ok('Firewall is active and enabled on system startup' + (reaches(machine, 22) ? '' : cutOff(ctx)));
    });
  }
  return no('usage: ufw allow|deny PORT, ufw enable|disable|status', 2);
}

// The firewall now blocks SSH: whoever is logged in from outside is gone.
function cutOff(ctx) {
  if (ctx.machine !== ctx.world.server) return '';
  const stack = ctx.world.screens[ctx.screen];
  const remote = ctx.screen === 'laptop' && stack.some(s => s.machine === 'server');
  ctx.world.dropRemote('laptop');
  return remote ? '\nclient_loop: send disconnect: Broken pipe\nConnection to pocket closed.' : '';
}

export default { curl, ss, ufw };
