// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
import { needRoot, no, ok, options } from '../shell.js';
import { writeLog } from './services.js';

const WWW = { name: 'www-data', groups: ['www-data'] };

// Whether the server's firewall lets a connection from another computer reach a port.
// The first rule that matches wins, and anything no rule matches is refused.
export function reaches(machine, port, from) {
  if (!machine.firewall.enabled) return true;
  const rule = machine.firewall.rules.find(r => r.port === port && (!r.from || r.from === from));
  return rule?.action === 'allow';
}

const CODES = { forbidden: 403, missing: 404 };

// Writes down a request the web server answered. Its pretend clock moves a minute each time.
export function logVisit(server, from, path, got) {
  if (got.reason === 'refused' || got.reason === 'timeout') return;
  const file = '/var/log/nginx/access.log';
  const old = server.fs.exists(file) ? server.fs.read(file, { name: 'root', groups: ['root'] }) : '';
  const last = [...old.matchAll(/ (\d\d):(\d\d) "/g)].pop();
  const minutes = last ? (Number(last[1]) * 60 + Number(last[2]) + 1) % 1440 : 540;
  const time = [Math.floor(minutes / 60), minutes % 60].map(n => String(n).padStart(2, '0')).join(':');
  writeLog(server, 'access.log', `${from} ${time} "GET ${path.slice(0, 100)}" ${got.ok ? 200 : CODES[got.reason]}`);
}

// What `from` sees when it asks the server for a web page.
export function visit(world, from, port, path = '/') {
  const server = world.server;
  const web = server.services.nginx;
  const wanted = port ?? web?.port ?? 80;
  if (from !== server && !reaches(server, wanted, from.address)) return { ok: false, reason: 'timeout' };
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
  logVisit(server, local ? '127.0.0.1' : ctx.machine.address, path || '/', got);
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

function portOf(what) {
  const port = NAMED.get(String(what).toLowerCase()) ?? Number(/^(\d{1,5})(\/tcp)?$/.exec(what ?? '')?.[1]);
  return port > 0 && port <= 65535 ? port : null;
}

const ADDRESS = /^((25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(25[0-5]|2[0-4]\d|1?\d?\d)$/;

// "PORT", or "from ADDRESS to any port PORT".
function described(words) {
  if (words.length === 1) {
    const port = portOf(words[0]);
    return port ? { port } : null;
  }
  const [from, address, to, any, label, what] = words;
  if (words.length !== 6 || from !== 'from' || to !== 'to' || any !== 'any' || label !== 'port' || !ADDRESS.test(address)) return null;
  const port = portOf(what);
  return port ? { port, from: address } : null;
}

const same = (a, b) => a.port === b.port && a.from === b.from;
const wording = r => (r.from ? `${r.action} from ${r.from} to any port ${r.port}` : `${r.action} ${r.port}`);
const BAD_RULE = 'ERROR: give a port number, ssh or http, or: from ADDRESS to any port NUMBER';

function status(fw, how) {
  if (!fw.enabled) return ok('Status: inactive');
  const numbered = how === 'numbered';
  const rows = fw.rules.map((r, i) => {
    const number = numbered ? `[${String(i + 1).padStart(2)}] ` : '';
    return `${number}${String(r.port).padEnd(8)} ${(r.action.toUpperCase() + (numbered ? ' IN' : '')).padEnd(9)} ${r.from ?? 'Anywhere'}`;
  });
  const head = `${numbered ? '     ' : ''}To       Action    From`;
  const policy = how === 'verbose' ? ['Default: deny (incoming), allow (outgoing)'] : [];
  return ok(['Status: active', ...policy, '', head, ...rows].join('\n'));
}

// Says what changed, and ends the laptop's login if the change shut it out.
function changed(ctx, message) {
  const { machine, world } = ctx;
  const shut = machine.firewall.enabled && !reaches(machine, 22, world.laptop.address);
  return ok(shut ? message + cutOff(ctx) : message);
}

function remove(ctx, words) {
  const fw = ctx.machine.firewall;
  const drop = at => {
    fw.rules.splice(at, 1);
    // as with real ufw, a login that is already open carries on; only new ones are judged
    return ok('Rule deleted');
  };
  const missing = () => no('Could not delete non-existent rule');
  if (words.length === 1 && /^\d+$/.test(words[0])) {
    const rule = fw.rules[Number(words[0]) - 1];
    if (!rule) return missing();
    return ctx.ask(`Deleting:\n ${wording(rule)}\nProceed with operation (y|n)? `, {}, answer => {
      if (!/^(y|yes)$/i.test(answer.trim())) return no('Aborted');
      const at = fw.rules.indexOf(rule);
      return at < 0 ? missing() : drop(at);
    });
  }
  const [action, ...rest] = words;
  const rule = (action === 'allow' || action === 'deny') && described(rest);
  if (!rule) return no('usage: ufw delete NUMBER, or ufw delete allow|deny PORT', 2);
  const at = fw.rules.findIndex(r => r.action === action && same(r, rule));
  return at < 0 ? missing() : drop(at);
}

function ufw(ctx, args) {
  const blocked = needRoot(ctx, 'ERROR: You need to be root to run this script');
  if (blocked) return blocked;
  const { machine } = ctx;
  if (!machine.installed.includes('ufw')) return no('bash: ufw: command not found', 127);
  const fw = machine.firewall;
  const [action, ...words] = args;
  if (action === 'status') return status(fw, words[0]);
  if (action === 'allow' || action === 'deny') {
    const rule = described(words);
    if (!rule) return no(BAD_RULE);
    const at = fw.rules.findIndex(r => same(r, rule));
    if (at >= 0 && fw.rules[at].action === action) return ok('Skipping adding existing rule');
    if (at < 0) fw.rules.push({ ...rule, action });
    else fw.rules[at] = { ...rule, action };
    return changed(ctx, fw.enabled ? 'Rule added' : 'Rules updated');
  }
  if (action === 'delete') return remove(ctx, words);
  if (action === 'disable') {
    fw.enabled = false;
    return ok('Firewall stopped and disabled on system startup');
  }
  if (action === 'enable') {
    return ctx.ask('Command may disrupt existing ssh connections. Proceed with operation (y|n)? ', {}, answer => {
      if (!/^(y|yes)$/i.test(answer.trim())) return no('Aborted');
      fw.enabled = true;
      return changed(ctx, 'Firewall is active and enabled on system startup');
    });
  }
  return no('usage: ufw allow|deny PORT, ufw delete RULE, ufw enable|disable|status', 2);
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
