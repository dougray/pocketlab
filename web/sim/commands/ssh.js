// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Pretend SSH: no cryptography and no network, just the steps and the messages.
import { no, ok, options, pathOf } from '../shell.js';
import { reaches } from './net.js';

const ROOT = { name: 'root', groups: ['root'] };

// Finds the machine and account for user@host, checking the host is answering.
function target(ctx, name, args) {
  const [where] = options(name, args).rest;
  const m = /^(?:([a-z_][a-z0-9_-]*)@)?([A-Za-z0-9.-]+)$/.exec(where ?? '');
  if (!m) return { error: no(`usage: ${name} USER@HOST`, 255) };
  const user = m[1] ?? ctx.session.user;
  const host = m[2].toLowerCase();
  const { server } = ctx.world;
  if (host !== server.hostname && host !== server.address) {
    return { error: no(`ssh: Could not resolve hostname ${host}: Name or service not known`, 255) };
  }
  if (ctx.machine === server) return { error: no('Pocketlab does not pretend that yet: ssh from the server to itself', 2) };
  if (!reaches(server, 22, ctx.machine.address)) return { error: no(`ssh: connect to host ${host} port 22: Connection timed out`, 255) };
  if (!server.services.ssh?.active) return { error: no(`ssh: connect to host ${host} port 22: Connection refused`, 255) };
  return { user, host };
}

// The first visit to a host asks you to check it is the one you expect.
function trusted(ctx, host, then) {
  if (ctx.machine.known.includes(host)) return then();
  return ctx.ask(
    `The authenticity of host '${host}' can't be established.\nED25519 key fingerprint is SHA256:pretend.\nAre you sure you want to continue connecting (yes/no)? `,
    {},
    answer => {
      if (answer.trim().toLowerCase() !== 'yes') return no('Host key verification failed.', 255);
      ctx.machine.known.push(host);
      return then();
    });
}

function publicKey(ctx) {
  const path = pathOf(ctx, '~/.ssh/id_ed25519.pub');
  return ctx.machine.fs.exists(path) ? ctx.machine.fs.read(path, ctx.actor).trim() : null;
}

function hasKey(ctx, user) {
  const key = publicKey(ctx);
  const { fs, users } = ctx.world.server;
  const file = users.home(user) + '/.ssh/authorized_keys';
  return Boolean(key) && fs.exists(file) && fs.read(file, ROOT).split('\n').includes(key);
}

const rootRefused = (ctx, user) => user === 'root' && !ctx.world.server.services.ssh.rootLogin;
const denied = (user, host) => no(`${user}@${host}: Permission denied (publickey,password).`, 255);

function password(ctx, user, host, then, tries = 3) {
  return ctx.ask(`${user}@${host}'s password: `, { secret: true }, typed => {
    if (ctx.world.server.users.checkPassword(user, typed)) return then();
    if (tries > 1) return password(ctx, user, host, then, tries - 1);
    return denied(user, host);
  });
}

function login(ctx, user) {
  const { server } = ctx.world;
  if (!server.services.ssh?.active) return no(`ssh: connect to host ${server.hostname} port 22: Connection refused`, 255);
  if (user === 'root' && !server.services.ssh.rootLogin) return no(`root@${server.hostname}: Permission denied (publickey,password).`, 255);
  const stack = ctx.world.screens[ctx.screen];
  if (stack.length >= 8) return no('ssh: too many logins inside logins', 255);
  stack.push({ machine: 'server', user, cwd: server.users.home(user), history: [] });
  return ok(`Linux ${server.hostname} (pretend)\nYou are now on the server.`);
}

// Gets as far as being let in as user@host, then carries on. Used by commands that travel over SSH.
export function connect(ctx, name, where, then) {
  const laptop = ctx.world.laptop;
  const host = where.slice(where.indexOf('@') + 1);
  // the laptop runs no SSH server, so nothing can reach in to it
  if (ctx.machine !== laptop && (host === laptop.hostname || host === laptop.address)) {
    return no(`ssh: connect to host ${host} port 22: Connection refused`, 255);
  }
  const t = target(ctx, name, [where]);
  if (t.error) return t.error;
  return trusted(ctx, t.host, () => {
    const { server } = ctx.world;
    if (!server.services.ssh?.active) return no(`ssh: connect to host ${t.host} port 22: Connection refused`, 255);
    if (hasKey(ctx, t.user) && server.users.has(t.user) && !rootRefused(ctx, t.user)) return then(t.user);
    if (!server.services.ssh.passwords) return no(`${t.user}@${t.host}: Permission denied (publickey).`, 255);
    return password(ctx, t.user, t.host, () => (rootRefused(ctx, t.user) ? denied(t.user, t.host) : then(t.user)));
  });
}

function ssh(ctx, args) {
  const t = target(ctx, 'ssh', args);
  if (t.error) return t.error;
  return trusted(ctx, t.host, () => {
    const { server } = ctx.world;
    if (!server.services.ssh?.active) return no(`ssh: connect to host ${t.host} port 22: Connection refused`, 255);
    if (hasKey(ctx, t.user) && server.users.has(t.user)) return login(ctx, t.user);
    if (!server.services.ssh.passwords) return no(`${t.user}@${t.host}: Permission denied (publickey).`, 255);
    return password(ctx, t.user, t.host, () => login(ctx, t.user));
  });
}

function keygen(ctx) {
  const { fs } = ctx.machine;
  const dir = pathOf(ctx, '~/.ssh');
  const file = dir + '/id_ed25519';
  const make = () => ctx.ask('Enter passphrase (empty for no passphrase): ', { secret: true }, first =>
    ctx.ask('Enter same passphrase again: ', { secret: true }, second => {
      if (first !== second) return no('Passphrases do not match.');
      if (!fs.exists(dir)) fs.mkdir(dir, ctx.actor, 0o700);
      fs.write(file, 'PRETEND PRIVATE HALF - keep it to yourself\n', ctx.actor);
      fs.chmod(file, 0o600, ctx.actor);
      fs.write(file + '.pub', `ssh-ed25519 PRETEND${ctx.world.random()} ${ctx.session.user}@${ctx.machine.hostname}\n`, ctx.actor);
      return ok(`Your identification has been saved in ${file}\nYour public key has been saved in ${file}.pub`);
    }));
  if (!fs.exists(file)) return make();
  return ctx.ask(`${file} already exists.\nOverwrite (y/n)? `, {}, answer => (/^y(es)?$/i.test(answer.trim()) ? make() : ok()));
}

function copyId(ctx, args) {
  const key = publicKey(ctx);
  if (!key) return no('/usr/bin/ssh-copy-id: ERROR: No identities found. Make a key first with ssh-keygen.');
  const t = target(ctx, 'ssh-copy-id', args);
  if (t.error) return t.error;
  return trusted(ctx, t.host, () => {
    const { server } = ctx.world;
    if (!server.services.ssh?.active) return no(`ssh: connect to host ${t.host} port 22: Connection refused`, 255);
    if (hasKey(ctx, t.user)) return ok('All keys were skipped because they already exist on the remote system.');
    if (!server.services.ssh.passwords) return no(`${t.user}@${t.host}: Permission denied (publickey).`, 255);
    return password(ctx, t.user, t.host, () => {
      if (rootRefused(ctx, t.user)) return denied(t.user, t.host);
      const { fs, users } = server;
      const actor = users.actor(t.user);
      const dir = users.home(t.user) + '/.ssh';
      if (!fs.exists(dir)) fs.mkdir(dir, actor, 0o700);
      const file = dir + '/authorized_keys';
      // a last line with no newline would otherwise swallow the new key
      const old = fs.exists(file) ? fs.read(file, actor) : '';
      fs.write(file, (old && !old.endsWith('\n') ? '\n' : '') + key + '\n', actor, { append: fs.exists(file) });
      fs.chmod(file, 0o600, actor);
      return ok('Number of key(s) added: 1');
    });
  });
}

export default { ssh, 'ssh-keygen': keygen, 'ssh-copy-id': copyId };
