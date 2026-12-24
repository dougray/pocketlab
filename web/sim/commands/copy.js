// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 dugcanlift
// Copying between the two machines (scp), and checking that a copy is exact (sha256sum).
import { SimError, resolve } from '../fs.js';
import { Unknown, no, ok, options, pathOf } from '../shell.js';
import { sha256 } from '../sha256.js';
import { connect } from './ssh.js';

const REMOTE = /^(?:([a-z_][a-z0-9_-]*)@)?([A-Za-z0-9.-]+):(.*)$/;

const why = e => { if (e instanceof SimError) return e.message; throw e; };

// One side of a copy: which machine, whose rights, and how a name there becomes a path.
const local = ctx => ({ fs: ctx.machine.fs, actor: ctx.actor, path: name => pathOf(ctx, name) });
function remote(ctx, user) {
  const { fs, users } = ctx.world.server;
  const home = users.home(user);
  return { fs, actor: users.actor(user), path: name => resolve(name || '.', home, home) };
}

const isDir = (side, path) => side.fs.exists(path) && side.fs.stat(path, side.actor).type === 'dir';

function transfer(from, names, to, dest, { quiet, keep }) {
  const target = to.path(dest);
  const intoDir = isDir(to, target);
  // a name ending in a slash must be a directory that is already there
  if (dest.endsWith('/') && !intoDir) return no(`scp: ${dest}: No such file or directory`);
  if (names.length > 1 && !intoDir) return no(`scp: ${dest}: Not a directory`);
  const lines = [];
  let failed = false;
  for (const name of names) {
    let text = dest;
    try {
      const path = from.path(name);
      text = name;
      const info = from.fs.stat(path, from.actor);
      if (info.type === 'dir') { lines.push(`scp: ${name || '.'}: not a regular file`); failed = true; continue; }
      if (name.endsWith('/')) { lines.push(`scp: ${name}: Not a directory`); failed = true; continue; }
      if (from.fs.huge(path)) { lines.push(`scp: ${name}: Pocketlab does not pretend copying a file that big`); failed = true; continue; }
      const data = from.fs.read(path, from.actor);
      const base = path.slice(path.lastIndexOf('/') + 1);
      text = dest || '.';
      const made = intoDir ? `${target === '/' ? '' : target}/${base}` : target;
      const fresh = !to.fs.exists(made);
      to.fs.write(made, data, to.actor);
      // a new file takes the original's permissions, less what the usual umask removes
      if (fresh || keep) to.fs.chmod(made, keep ? info.mode : info.mode & ~0o022, to.actor);
      if (!quiet) lines.push(`${base}  100%`);
    } catch (e) {
      lines.push(`scp: ${text}: ${why(e)}`);
      failed = true;
    }
  }
  return failed ? no(lines.join('\n')) : ok(lines.join('\n'));
}

function scp(ctx, args) {
  const { flags, rest } = options('scp', args, { p: 'keep', q: 'quiet' });
  const how = { quiet: flags.has('quiet'), keep: flags.has('keep') };
  if (rest.length < 2) return no('usage: scp SOURCE... TARGET (one side as USER@HOST:PATH)');
  const parsed = rest.map(word => ({ word, m: REMOTE.exec(word) }));
  const dest = parsed.pop();
  const there = parsed.filter(p => p.m);
  const bare = !there.length && !dest.m && [dest, ...parsed].find(p => /^[a-z_][a-z0-9_-]*@[A-Za-z0-9.-]+$/.test(p.word));
  if (bare) return no(`scp: put a colon after ${bare.word}, or it is only a file name`);
  if (there.length ? dest.m || there.length !== parsed.length : !dest.m) {
    throw new Unknown('scp unless one side is this computer and the other the server');
  }
  const remotes = dest.m ? [dest] : parsed;
  const who = p => `${p.m[1] ?? ctx.session.user}@${p.m[2].toLowerCase()}`;
  if (remotes.some(p => who(p) !== who(remotes[0]))) throw new Unknown('scp from two places at once');
  return connect(ctx, 'scp', who(remotes[0]), user => (dest.m
    ? transfer(local(ctx), parsed.map(p => p.word), remote(ctx, user), dest.m[3], how)
    : transfer(remote(ctx, user), parsed.map(p => p.m[3]), local(ctx), dest.word, how)));
}

function verify(ctx, lists) {
  const { fs } = ctx.machine;
  const lines = [];
  let wrong = 0;
  let unread = 0;
  for (const list of lists) {
    const rows = fs.read(pathOf(ctx, list), ctx.actor).split('\n')
      .map(row => /^([0-9a-f]{64}) [ *](.+)$/.exec(row)).filter(Boolean);
    if (!rows.length) return no(`sha256sum: ${list}: no properly formatted checksum lines found`);
    for (const [, want, name] of rows) {
      let got;
      try {
        got = sha256(fs.read(pathOf(ctx, name), ctx.actor));
      } catch (e) {
        lines.push(`sha256sum: ${name}: ${why(e)}`, `${name}: FAILED open or read`);
        unread += 1;
        continue;
      }
      if (got !== want) wrong += 1;
      lines.push(`${name}: ${got === want ? 'OK' : 'FAILED'}`);
    }
  }
  if (wrong) lines.push(`sha256sum: WARNING: ${wrong} computed checksum did NOT match`);
  if (unread) lines.push(`sha256sum: WARNING: ${unread} listed file could not be read`);
  return wrong || unread ? no(lines.join('\n')) : ok(lines.join('\n'));
}

function sha256sum(ctx, args) {
  const { flags, rest } = options('sha256sum', args, { c: 'check', check: 'check' });
  if (!rest.length) throw new Unknown('sha256sum without a file name');
  if (flags.has('check')) return verify(ctx, rest);
  let failed = false;
  const lines = rest.map(name => {
    try {
      return `${sha256(ctx.machine.fs.read(pathOf(ctx, name), ctx.actor))}  ${name}`;
    } catch (e) {
      failed = true;
      return `sha256sum: ${name}: ${why(e)}`;
    }
  });
  return failed ? no(lines.join('\n')) : ok(lines.join('\n'));
}

export default { scp, sha256sum };
